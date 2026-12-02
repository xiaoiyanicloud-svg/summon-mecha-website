/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/recommend.js
   POST /api/recommend   首屏「AI 召唤」需求匹配

   前端契约（assets/js/main.js）：
     POST JSON  { need: "用户原话", lang: "zh" | "en" | "ja" }
     → 200 JSON { robot, scene, deploy, delivery, ref? }
   四个字段为 { zh, en, ja } 对象（语言切换时前端按新语言重绘）。

   策略：配置了 LLM_API_KEY 则先试 LLM（6s 超时），任何失败
   回落到本地规则引擎 —— 首屏永远有结果，不出错误态。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const store = require('./store');
const products = require('./products');
const config = require('./config');

/* 管理后台可下发规则覆盖（data/rules.json），带文件签名缓存。
   签名必须含 ctime + size：只比 mtime 时，手工替换把 mtime 改回去会一直用旧规则。
   读取/解析失败不再静默当“没有自定义规则”，而是记录 rulesError 并回落内置规则；
   这样后台能看见配置坏了，线上首屏仍有结果。 */
const fs = require('fs');
const path = require('path');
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
  try {
    const custom = JSON.parse(fs.readFileSync(file, 'utf8'));
    let rules = null;
    if (custom !== null) {
      if (!Array.isArray(custom)) throw new Error('必须是数组或 null');
      if (custom.length) {
        rules = custom.map(function (r, i) {
          if (!r || typeof r.test !== 'string' || !r.test.trim() || !r.result) {
            throw new Error('第 ' + (i + 1) + ' 条规则 test 为空或缺少 result');
          }
          return { test: new RegExp(r.test, 'i'), result: r.result };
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

const LLM_API_KEY = config.LLM_API_KEY;
const LLM_BASE_URL = config.LLM_BASE_URL;
const LLM_MODEL = config.LLM_MODEL;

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

/* ── T4: LLM 熔断器 ── 连续 3 次失败 → 短路 5 分钟，期间直接走规则引擎。
   防止上游故障时每个请求都白等 6s 超时（既慢又无谓重试下游）。 */
const breaker = { fails: 0, openUntil: 0 };
function breakerOpen() { return Date.now() < breaker.openUntil; }
function breakerFail() {
  if (++breaker.fails >= 3) breaker.openUntil = Date.now() + 5 * 60 * 1000;
}
function breakerSuccess() { breaker.fails = 0; breaker.openUntil = 0; }

function makeRef() {
  return 'REF SM-' + (1000 + crypto.randomInt(9000));
}

function rulesSolution(need) {
  const s = String(need || '');
  const rules = activeRules() || RULES;
  for (let i = 0; i < rules.length; i++) {
    try { if (rules[i].test.test(s)) return Object.assign({}, rules[i].result, { ref: makeRef(), source: 'rules' }); }
    catch (e) { /* 单条规则坏了不影响其它 */ }
  }
  return Object.assign({}, FALLBACK, { ref: makeRef(), source: 'rules' });
}

/* ── 可选 LLM：OpenAI 兼容 /chat/completions，失败即回落 ── */
/* 纯函数（可单测）：组装 system 提示词。有商品知识时注入并加防编造约束。 */
function buildSystemPrompt(lang, knowledge) {
  const base = [
    'You are the deployment advisor of SUMMON MECHA, a global commercial robotics service operator (not a manufacturer, not a marketplace).',
    'Given a customer need, return STRICT JSON only: {"robot":string,"scene":string,"deploy":string,"delivery":string}.',
    'Each string must be one concise sentence, written in this language: ' + (lang === 'en' ? 'English' : lang === 'ja' ? 'Japanese' : 'Simplified Chinese') + '.',
    'robot = which robots and how many; scene = where they are deployed; deploy = timeline/plan; delivery = what is included in service.',
  ];
  if (knowledge) {
    base.push('以下是公司当前真实可选的商品数据（唯一可信的机型与服务事实）。只允许基于这些数据推荐，缺失的信息用通用表述，严禁编造数据中不存在的机型、价格或承诺：');
    base.push(knowledge);
  }
  return base.join(' ');
}

function llmSolution(need, lang) {
  const sys = buildSystemPrompt(lang, products.contextFor(need));
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 10000);
  return fetch(LLM_BASE_URL + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + LLM_API_KEY },
    body: JSON.stringify({
      model: LLM_MODEL,
      messages: [{ role: 'system', content: sys }, { role: 'user', content: String(need).slice(0, 500) }],
      temperature: 0.4, max_tokens: 400,
    }),
    signal: ctrl.signal,
  }).then(function (r) {
    if (!r.ok) throw new Error('LLM HTTP ' + r.status);
    return r.json();
  }).then(function (d) {
    const txt = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content || '';
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('LLM no JSON');
    const o = JSON.parse(m[0]);
    const out = {};
    ['robot', 'scene', 'deploy', 'delivery'].forEach(function (k) {
      const v = typeof o[k] === 'string' ? o[k].trim() : '';
      if (!v) throw new Error('LLM missing ' + k);
      out[k] = v;                       // LLM 按 lang 单语返回（纯字符串，前端 readSlot 通吃）
    });
    return Object.assign(out, { ref: makeRef(), source: 'llm' });
  }).finally(function () { clearTimeout(timer); });
}

module.exports = async function handleRecommend(body) {
  if (typeof body !== 'object' || body === null) throw new Error('BAD_JSON');
  const need = typeof body.need === 'string' ? body.need.trim().slice(0, 500) : '';
  const lang = ['zh', 'en', 'ja'].indexOf(body.lang) >= 0 ? body.lang : 'zh';
  if (!need) return Object.assign({}, FALLBACK, { ref: makeRef(), source: 'rules' });

  /* 结果缓存：相同 need+lang 10 分钟内复用（ref 仍每次重造，前端体验不变）。
     LLM 调用贵且慢，重复提问不必重复付费。 */
  const key = lang + '|' + need.toLowerCase() + '|' + products.version();
  const cached = cacheGet(key);
  if (cached) return Object.assign({}, cached, { ref: makeRef() });

  let out;
  if (LLM_API_KEY && !breakerOpen()) {
    try { out = await llmSolution(need, lang); breakerSuccess(); }
    catch (e) { breakerFail(); console.error('[recommend] llm fallback:', e.message, '| 熔断:', breakerOpen() ? '开启5分钟' : '计数中'); }
  }
  if (!out) out = rulesSolution(need);
  cachePut(key, out);
  return Object.assign({}, out, { ref: makeRef() });
};

const CACHE_TTL = 10 * 60 * 1000;
const resultCache = new Map();
function cacheGet(key) {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.exp) { resultCache.delete(key); return null; }
  return hit.val;
}
function cachePut(key, val) {
  if (resultCache.size > 500) resultCache.clear();   // 简单防膨胀
  resultCache.set(key, { val, exp: Date.now() + CACHE_TTL });
}

/* ── 管理后台辅助：测试台（与线上同引擎干跑）+ 引擎状态 + 内置默认规则 ── */
module.exports.testNeed = function (need) {
  const out = rulesSolution(need);
  const rules = activeRules() || RULES;
  let hit = -1;
  for (let i = 0; i < rules.length; i++) {
    try { if (rules[i].test.test(String(need || ''))) { hit = i; break; } } catch (e) { /* noop */ }
  }
  return { hit: hit, total: rules.length, custom: !!activeRules(), llm: !!LLM_API_KEY, result: out };
};
module.exports.status = function () { return { llm: !!LLM_API_KEY, custom: !!activeRules(), rulesError: rulesCache.error || null }; };
module.exports.DEFAULT_RULES = RULES;
