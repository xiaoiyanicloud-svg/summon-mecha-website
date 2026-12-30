/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/recommend.js
   POST /api/recommend   首屏「AI 召唤」需求匹配

   前端契约（assets/js/main.js）：
     POST JSON  { need: "用户原话", lang: "zh" | "en" | "ja" }
     → 200 JSON { robot, scene, deploy, delivery, ref? }
   四个字段为 { zh, en, ja } 对象（语言切换时前端按新语言重绘）。

   旧页面只接收本地待评估提示。原始规则和模型响应仅供隔离诊断。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const store = require('./store');
const products = require('./products');
const config = require('./config');
const aiConfig = require('./ai-config');
const observability = require('./observability');

/* 管理后台可下发规则覆盖（data/rules.json），带文件签名缓存。
   签名必须含 ctime + size：只比 mtime 时，手工替换把 mtime 改回去会一直用旧规则。
   读取/解析失败不再静默当“没有自定义规则”，而是记录 rulesError 并回落内置规则；
   这样后台能看见配置坏了，线上首屏仍有结果。 */
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const RULE_LIMITS = require('./rule-limits');
const ruleSchema = require('./rule-schema');
let rulesCache = { sig: '', rules: null, error: null };
function activeRules() {
  const file = path.join(store.DATA_DIR, 'rules.json');
  let st;
  try {
    st = fs.statSync(file);
  } catch (e) {
    if (e.code === 'ENOENT') {
      rulesCache = { sig: '', rules: null, error: null };
      return null;
    }
    const msg = 'rules.json 读取失败：' + e.message;
    if (rulesCache.error !== msg) console.error('[recommend] ' + msg + '，使用内置规则');
    rulesCache = { sig: '', rules: null, error: msg };
    return null;
  }
  const sig = st.mtimeMs + ':' + st.ctimeMs + ':' + st.size;
  if (sig === rulesCache.sig) return rulesCache.rules;
  if (st.size > RULE_LIMITS.MAX_RULES_BYTES) {
    const msg = 'rules.json 超过 ' + Math.round(RULE_LIMITS.MAX_RULES_BYTES / 1024) + 'KB';
    console.error('[recommend] ' + msg + '，使用内置规则');
    rulesCache = { sig: sig, rules: null, error: msg };
    return null;
  }
  try {
    const custom = JSON.parse(fs.readFileSync(file, 'utf8'));
    let rules = null;
    if (custom !== null) {
      if (!Array.isArray(custom)) throw new Error('必须是数组或 null');
      if (custom.length > RULE_LIMITS.MAX_RULES) {
        throw new Error('规则条数超过 ' + RULE_LIMITS.MAX_RULES);
      }
      if (custom.length) {
        rules = custom.map(function (r, i) {
          if (!r || typeof r.test !== 'string' || !r.test.trim() || !r.result) {
            throw new Error('第 ' + (i + 1) + ' 条规则 test 为空或缺少 result');
          }
          if (r.test.length > RULE_LIMITS.MAX_TEST_CHARS) {
            throw new Error('第 ' + (i + 1) + ' 条 test 超过 ' + RULE_LIMITS.MAX_TEST_CHARS + ' 字符');
          }
          const resultErr = ruleSchema.resultError(r.result);
          if (resultErr) throw new Error('第 ' + (i + 1) + ' 条 ' + resultErr);
          /* 这里只保留 test 源串，不在主线程 new RegExp()；
             编译和执行都交给 rule-worker，避免后台规则重载时把事件循环卡住。 */
          return { test: r.test, result: r.result };
        });
      }
    }
    rulesCache = { sig: sig, rules: rules, error: null };
    return rules;
  } catch (e) {
    const msg = 'rules.json 无效：' + e.message;
    console.error('[recommend] ' + msg + '，使用内置规则');
    rulesCache = { sig: sig, rules: null, error: msg };
    return null;
  }
}

/* ── 自定义规则的正则隔离 ──
   规则由后台/备份导入，正则复杂度不可控。同步执行一条 `^(a+)+$` 就能
   把 Node 的事件循环锁死；这里把编译/匹配放进常驻 worker，主线程只等
   一个硬超时。超时直接 terminate worker，回落到内置 4 条规则。
   代价：有自定义规则时首次请求多一次 worker 冷启动；后续是一次消息往返。 */
const RULE_TIMEOUT_MS = 500;
let ruleWorker = null;
let ruleSeq = 0;
const rulePending = new Map();

function rejectRulePending(err) {
  rulePending.forEach(function (p) {
    clearTimeout(p.timer);
    p.resolve({ ok: false, error: err.message });
  });
  rulePending.clear();
}

function dropRuleWorker(w, err) {
  if (ruleWorker !== w) return;
  ruleWorker = null;
  try { w.terminate(); } catch (e) { /* already gone */ }
  rejectRulePending(err);
}

/* worker 报告正则编译失败：把缓存改成显式错误，下一次 status/activeRules
   能看到 rulesError，而不是继续把一份无法编译的规则当“自定义规则已生效”。 */
function markRuleCompileError(sig, message) {
  if (!sig || rulesCache.sig !== sig || !rulesCache.rules) return;
  const msg = 'rules.json 无效：' + (message || '正则编译失败');
  console.error('[recommend] ' + msg + '，使用内置规则');
  rulesCache = { sig: sig, rules: null, error: msg };
}

function getRuleWorker() {
  if (ruleWorker) return ruleWorker;
  const w = new Worker(path.join(__dirname, 'rule-worker.js'));
  w.unref();
  w.on('message', function (msg) {
    const p = rulePending.get(msg.id);
    if (!p) return;
    rulePending.delete(msg.id);
    clearTimeout(p.timer);
    if (!msg.ok && msg.compile) markRuleCompileError(p.sig, msg.error);
    p.resolve(msg);
  });
  w.on('error', function (e) { dropRuleWorker(w, e); });
  w.on('exit', function (code) {
    if (ruleWorker !== w) return;
    ruleWorker = null;
    rejectRulePending(new Error('rule worker exit ' + code));
  });
  ruleWorker = w;
  return w;
}

function runRulesInWorker(need, rules, sig) {
  return new Promise(function (resolve) {
    let w;
    try { w = getRuleWorker(); } catch (e) { resolve({ ok: false, error: e.message }); return; }
    const id = ++ruleSeq;
    const timer = setTimeout(function () {
      if (!rulePending.has(id)) return;
      rulePending.delete(id);
      if (ruleWorker === w) ruleWorker = null;
      try { w.terminate(); } catch (e) { /* already gone */ }
      rejectRulePending(new Error('rule worker timeout'));
      resolve({ ok: false, timeout: true, error: '规则匹配超过 ' + RULE_TIMEOUT_MS + 'ms' });
    }, RULE_TIMEOUT_MS);
    rulePending.set(id, { resolve: resolve, timer: timer, sig: sig });
    try {
      w.postMessage({
        id: id,
        need: String(need || ''),
        sig: sig || '',
        rules: rules.map(function (r) { return { test: r.test, result: r.result }; }),
      });
    } catch (e) {
      clearTimeout(timer);
      rulePending.delete(id);
      if (ruleWorker === w) ruleWorker = null;
      try { w.terminate(); } catch (e2) { /* already gone */ }
      resolve({ ok: false, error: e.message });
    }
  });
}

function rulesVersion() {
  activeRules();
  return rulesCache.sig || (rulesCache.error ? 'error' : '0');
}

/* 后台保存/导入的规则语法校验：用一次性 worker 编译，主线程不 new RegExp。
   返回 {ok:true,valid:true} 或 {ok:false,index?,timeout?,error}。 */
function compileRulesInWorker(rules) {
  return new Promise(function (resolve) {
    let w;
    try {
      w = new Worker(path.join(__dirname, 'rule-worker.js'));
    } catch (e) {
      resolve({ ok: false, error: e.message });
      return;
    }
    let done = false;
    let timer = null;
    function finish(r) {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      try { w.terminate(); } catch (e) { /* already gone */ }
      resolve(r);
    }
    timer = setTimeout(function () {
      finish({ ok: false, timeout: true, error: '规则编译超过 ' + RULE_TIMEOUT_MS + 'ms' });
    }, RULE_TIMEOUT_MS);
    w.once('message', finish);
    w.once('error', function (e) { finish({ ok: false, error: e.message }); });
    w.once('exit', function (code) {
      finish({ ok: false, error: 'rule worker exit ' + code });
    });
    try {
      w.postMessage({
        id: ++ruleSeq,
        op: 'validate',
        rules: rules.map(function (r) { return { test: r.test }; }),
      });
    } catch (e) {
      finish({ ok: false, error: e.message });
    }
  });
}

const LLM_API_KEY = config.LLM_API_KEY;

/* ── 规则引擎：三语关键词 → 方案集。字段为 {zh,en,ja} ── */
const RULES = [
  {
    test: /商场|购物|开业|零售|门店|mall|shopping|retail|store|モール|商業施設|小売/i,
    result: {
      robot: { zh: '迎宾服务机器人 ×2', en: 'Reception service robots ×2', ja: '受付サービスロボット ×2' },
      scene: { zh: '购物中心中庭主动线', en: 'Shopping mall central atrium', ja: 'モール中央アトリウム' },
      deploy: { zh: '开业前 3 天进场调试，活动日全天值守', en: 'On-site 3 days before opening, full-day support', ja: '開業3日前に搬入・調整、当日は終日運用' },
      delivery: { zh: '含操作员 2 名 + 7×24 远程运维', en: '2 operators included + 24/7 remote ops', ja: 'オペレーター2名＋24時間遠隔監視込み' },
    },
  },
  {
    test: /酒店|客房|接待|礼宾|hotel|hospitality|concierge|lobby|ホテル|接客/i,
    result: {
      robot: { zh: '酒店服务机器人 ×3', en: 'Hospitality service robots ×3', ja: 'ホテル業務ロボット ×3' },
      scene: { zh: '五星酒店大堂 + 客房服务动线', en: 'Hotel lobby & in-room service routes', ja: 'ホテルロビー＋客室サービス動線' },
      deploy: { zh: '两周试点：1 周部署 + 1 周联合运营', en: '2-week pilot: 1 week deploy + 1 week joint ops', ja: '2週間パイロット：構築1週＋共同運用1週' },
      delivery: { zh: '含 PMS 对接与员工培训', en: 'PMS integration & staff training included', ja: 'PMS連携・スタッフ研修込み' },
    },
  },
  {
    test: /展会|展台|展览|发布|导览|expo|exhibition|booth|trade\s?show|guide|展示会|イベント/i,
    result: {
      robot: { zh: 'AI 互动机器人 ×2 + 定制展台皮肤', en: 'AI interactive robots ×2 + custom booth skin', ja: 'AI対話ロボット ×2＋ブース用スキン' },
      scene: { zh: '科技展会展台主入口', en: 'Trade-show booth main entrance', ja: '展示ブース正面入口' },
      deploy: { zh: '布展日进场，展期全程驻场', en: 'Setup day arrival, on-site for full show', ja: '搬入日より駐在、展示期間中対応' },
      delivery: { zh: '含讲词脚本定制与多语导览', en: 'Script customization & multilingual guiding', ja: 'トーク台本・多言語案内込み' },
    },
  },
  {
    test: /工厂|产线|搬运|质检|工业|仓储|factory|industrial|warehouse|logistics|工場|倉庫/i,
    result: {
      robot: { zh: '工业协作机械臂 + AMR 搬运车', en: 'Industrial cobots + AMR transport', ja: '産業用コボット＋AMR搬送' },
      scene: { zh: '产线上下料 / 仓储分拣工位', en: 'Production line tending / warehouse sorting', ja: '生産ライン・倉庫ピッキング' },
      deploy: { zh: '产线勘测后 4 周交付，不停线改造', en: '4-week delivery after site survey, no line stoppage', ja: '現地調査後4週で導入、停止なし改造' },
      delivery: { zh: '含安全评估与年度保养', en: 'Safety assessment & annual maintenance included', ja: '安全評価・年次保守込み' },
    },
  },
];

const FALLBACK = {
  robot: { zh: '定制机器人（按需配置）', en: 'Custom robot (configured on demand)', ja: 'カスタムロボット（用途別設定）' },
  scene: { zh: '按你的场景需求定制部署', en: 'Deployment tailored to your venue', ja: '現場に合わせた導入プラン' },
  deploy: { zh: '顾问 1 个工作日内联系并给出排期', en: 'Consultant responds within 1 business day with a schedule', ja: '1営業日以内に担当者より日程をご連絡' },
  delivery: { zh: '含部署、培训与远程运维', en: 'Deployment, training & remote ops included', ja: '導入・研修・遠隔監視込み' },
};

function makeRef() {
  return 'REF SM-' + (1000 + crypto.randomInt(9000));
}

function matchIndex(rules, need) {
  const s = String(need || '');
  for (let i = 0; i < rules.length; i++) {
    try { if (rules[i].test.test(s)) return i; }
    catch (e) { /* 单条规则坏了不影响其它 */ }
  }
  return -1;
}

function solutionFrom(rules, hit) {
  const base = hit >= 0 ? rules[hit].result : FALLBACK;
  return Object.assign({}, base, { ref: makeRef(), source: 'rules' });
}

function builtInSolution(need) {
  const hit = matchIndex(RULES, need);
  if (hit < 0) observability.recordRecommendMiss(need);
  return solutionFrom(RULES, hit);
}

async function isolatedRulesSolution(need) {
  const rules = activeRules();
  if (!rules) return { out: builtInSolution(need), degraded: false };
  const r = await runRulesInWorker(need, rules, rulesCache.sig);
  if (r.ok) {
    if (r.hit < 0) observability.recordRecommendMiss(need);
    return { out: solutionFrom(rules, r.hit), degraded: false };
  }
  console.error('[recommend] 自定义规则匹配失败，回落内置规则：' + (r.error || 'unknown'));
  return { out: builtInSolution(need), degraded: true };
}

/* ── provider 层：main / LLM / 本地规则的链路、超时、熔断都在 ai-provider.js。
   这里只负责：构造链路上下文 + 提供 local 兜底。 */
const aiProvider = require('./ai-provider');
const provider = aiProvider.create({
  makeRef: makeRef,
  catalogVersion: function () { const d = products.load(); return (d && String(d.version || '')) || ''; },
  catalog: function () { return products.all(); },
  knowledgeFor: function (need) { return products.contextFor(need); },
  localSolution: isolatedRulesSolution,
});

/* 公开咨询不能用请求字段切换上游。带模型的诊断结果不复用到公开缓存。 */
module.exports = async function handleRecommend(body) {
  if (body && ['session_ref', 'turn_ref', 'area_ref', 'model_consent'].some(k => Object.hasOwn(body, k))) throw new Error('BAD_JSON');
  const r = await recommend(body, provider.resolveLocal, 'public');
  // 旧接口没有可核验的任务、适用条件或设备证据。冷缓存、热缓存均只投影受控字段。
  return {
    robot: { zh: '待确认设备需求', en: 'Equipment needs to be confirmed', ja: '機材の要否を確認します' },
    scene: { zh: '待确认任务与场地', en: 'Task and venue to be confirmed', ja: '用途と会場を確認します' },
    deploy: { zh: '待评估实施条件', en: 'Deployment requires review', ja: '導入条件は要確認です' },
    delivery: { zh: '费用与日期由顾问确认', en: 'An advisor will confirm costs and dates', ja: '料金と日程は担当者が確認します' },
    ref: r.ref, source: 'rules', mode: 'assessment', reasonCode: 'NEEDS_CHECK',
  };
};
module.exports.preview = function (body) {
  return recommend(body, provider.resolve, 'preview|' + provider.key());
};

async function recommend(body, resolve, scope) {
  if (typeof body !== 'object' || body === null) throw new Error('BAD_JSON');
  const need = typeof body.need === 'string' ? body.need.trim().slice(0, 500) : '';
  const lang = ['zh', 'en', 'ja'].indexOf(body.lang) >= 0 ? body.lang : 'zh';
  if (!need) return Object.assign({}, FALLBACK, { ref: makeRef(), source: 'rules' });

  /* 结果缓存：相同 need+lang 10 分钟内复用（ref 仍每次重造，前端体验不变）。
     LLM 调用贵且慢，重复提问不必重复付费。key 含 provider 链，链路变了缓存自然失效。 */
  const key = JSON.stringify([scope, lang, need.toLowerCase(), products.version(), rulesVersion()]);
  const cached = cacheGet(key);
  if (cached) return Object.assign({}, cached, { ref: makeRef() });

  const r = await resolve(need, lang);
  /* 只聚合计数；日志只写 provider/耗时/回退原因，绝不写 need 原文或 IP。 */
  observability.recordRecommend({ provider: r.provider, degraded: r.degraded, latencyMs: r.latencyMs });
  if (r.provider !== 'local' || r.degraded || (r.tried && r.tried.length)) {
    console.log('[recommend] provider=' + r.provider + (r.degraded ? ' degraded=1' : '')
      + ' ' + r.latencyMs + 'ms' + (r.tried && r.tried.length ? ' tried=' + r.tried.join(',') : ''));
  }
  cachePut(key, r.out, r.degraded ? DEGRADED_CACHE_TTL : CACHE_TTL);
  return Object.assign({}, r.out, { ref: makeRef() });
};

const CACHE_TTL = 10 * 60 * 1000;
/* 超时/worker 异常时的降级结果只保留 30 秒：既避免每个请求都重新烧
   500ms，又不会把一次冷启动超时钉死 10 分钟。规则文件签名变化仍会换 key。 */
const DEGRADED_CACHE_TTL = 30 * 1000;
const resultCache = new Map();
function cacheGet(key) {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.exp) { resultCache.delete(key); return null; }
  return hit.val;
}
function cachePut(key, val, ttl) {
  if (resultCache.size > 500) resultCache.clear();   // 简单防膨胀
  resultCache.set(key, { val, exp: Date.now() + (ttl || CACHE_TTL) });
}

/* ── 管理后台辅助：测试台（与线上同引擎干跑）+ 引擎状态 + 内置默认规则 ── */
module.exports.testNeed = async function (need) {
  const s = String(need || '');
  const rules = activeRules();
  let hit, total, out, timeout = false;
  if (rules) {
    const r = await runRulesInWorker(s, rules, rulesCache.sig);
    if (r.ok) {
      hit = r.hit; total = r.total; out = solutionFrom(rules, hit);
    } else {
      timeout = !!r.timeout;
      hit = matchIndex(RULES, s); total = RULES.length; out = solutionFrom(RULES, hit);
    }
  } else {
    hit = matchIndex(RULES, s); total = RULES.length; out = solutionFrom(RULES, hit);
  }
  return {
    hit: hit, total: total, custom: !!rules && !rulesCache.error, llm: !!aiConfig.effective().llmApiKey,
    result: out, timeout: timeout, rulesError: rulesCache.error || null,
    provider: provider.status(),
  };
};
/* 后台规则页用：provider 链路、熔断与计数，便于看清“现在到底是谁在回答”。 */
module.exports.status = function () {
  return {
    llm: !!aiConfig.effective().llmApiKey, custom: !!activeRules(), rulesError: rulesCache.error || null,
    provider: provider.status(),
    /* 线上真实流量：回退率、延迟分位、各 provider 命中数（进程内，重启清零） */
    traffic: observability.aiStatus(),
  };
};
module.exports.resetAiState = function () {
  resultCache.clear();
  provider.resetBreakers();
};
module.exports.testAi = function (need, lang, target) {
  return provider.testLive(need, lang, target);
};
module.exports.compileRules = compileRulesInWorker;
module.exports.shutdown = function () {
  const w = ruleWorker;
  ruleWorker = null;
  rejectRulePending(new Error('shutdown'));
  return w ? w.terminate() : Promise.resolve();
};
module.exports.DEFAULT_RULES = RULES;
