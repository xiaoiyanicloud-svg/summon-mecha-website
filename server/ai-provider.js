/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/ai-provider.js
   AI 召唤的 provider 层：把「谁来回答」从规则引擎里拆出来。

   链路永远是某个前缀 + local 兜底，前台首屏永远有结果：
     RECOMMEND_PROVIDER=auto    main（配了才用）→ openai（配了才用）→ local
     RECOMMEND_PROVIDER=local    只走规则（一键停用所有远端 AI）
     RECOMMEND_PROVIDER=openai   只走 LLM → 规则
     RECOMMEND_PROVIDER=main     只走主库 AI → 规则
   什么都不配时链路就是 ['local']，行为与引入本文件之前完全一致。

   main adapter（契约见 docs/MAIN-CONTRACT.md §2）：
     - 请求 { site, lang, need, catalogVersion }，token 只在服务端；
     - 响应两种都收：契约四段式，或 main 现有的 {success,engine,answer,machines}；
     - 现有格式里的 answer 是模型生成文本，不进四段式；deploy/delivery 只从
       官网 effective catalog 的商品事实里取，机型不在目录里就整体不采用；
     - 超时 / 4xx / 5xx / 坏 JSON / 缺字段 → 抛带 code 的错误，由链路回落；
     - 只输出 robot/scene/deploy/delivery + ref/source，其余字段一律不带。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const config = require('./config');
const aiConfig = require('./ai-config');

const LANGS = ['zh', 'en', 'ja'];
const FIELDS = ['robot', 'scene', 'deploy', 'delivery'];
const MAX_FIELD_CHARS = 2000;
const MAX_BODY_BYTES = 256 * 1024;
const BREAKER_FAILS = 3;
const BREAKER_OPEN_MS = 5 * 60 * 1000;
/* 401/403/404 不是抖动，是配置或部署问题：按现有配置重试没有意义，开得更久。 */
const AUTH_OPEN_MS = 30 * 60 * 1000;
const RATE_OPEN_MS = 60 * 1000;

function fail(code, message) { const e = new Error(message || code); e.code = code; return e; }
function textOf(v) { return typeof v === 'string' ? v.trim() : ''; }
function i18n(v) {
  if (v && typeof v === 'object') {
    const o = {};
    LANGS.forEach(function (lg) { const s = textOf(v[lg]); if (s) o[lg] = s; });
    return o;
  }
  const s = textOf(v);
  return s ? { zh: s } : {};
}

/* 四段式字段：非空字符串或 {zh,en,ja} 里至少一种语言；每种 ≤2000 字符。 */
function field(v) {
  if (typeof v === 'string') {
    const s = v.trim();
    return s && s.length <= MAX_FIELD_CHARS ? s : null;
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = {};
    LANGS.forEach(function (lg) {
      const s = textOf(v[lg]);
      if (s && s.length <= MAX_FIELD_CHARS) o[lg] = s;
    });
    return Object.keys(o).length ? o : null;
  }
  return null;
}

/* ── 纯函数：main 响应 → 四段式（不含 ref/source） ──
   opt: { lang, catalogVersion, catalog() }
   任何不满足契约的情况都抛带 code 的错误，绝不“尽量拼一个”。 */
function mapMainBody(d, opt) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw fail('MAIN_BAD_JSON');
  if (d.success === false) throw fail('MAIN_UNSUCCESSFUL');
  const want = opt.catalogVersion || '';
  if (textOf(d.catalogVersion) && want && d.catalogVersion !== want) throw fail('CATALOG_MISMATCH');
  let out;
  const contractShape = FIELDS.some(function (k) { return d[k] !== undefined; });
  out = contractShape ? {
    robot: field(d.robot), scene: field(d.scene), deploy: field(d.deploy), delivery: field(d.delivery),
  } : mapLegacyBody(d, opt);
  for (let i = 0; i < FIELDS.length; i++) {
    if (!out[FIELDS[i]]) throw fail('MAIN_MISSING_FIELD', '缺 ' + FIELDS[i]);
  }
  return out;
}

/* main 现有格式：{ success, engine, answer, machines:[{name,scene,price,...}], skills, accessories }
   - 没有语言信息，内容是中文：只在 zh 页面采用；
   - robot / scene 取 machines（机型名 + 机型自带场景，是商品数据不是模型文本）；
   - deploy / delivery 取目录里该机型的事实字段；机型不在 effective catalog → 不采用。 */
function mapLegacyBody(d, opt) {
  if (opt.lang !== 'zh') throw fail('MAIN_LANG_UNSUPPORTED');
  if (!Array.isArray(d.machines) || !d.machines.length) throw fail('MAIN_NO_MACHINES');
  const catalog = (opt.catalog && opt.catalog()) || [];
  const names = [];
  const scenes = [];
  let first = null;
  d.machines.forEach(function (m) {
    const name = textOf(m && m.name);
    if (!name) throw fail('MAIN_BAD_MACHINE');
    const p = catalog.filter(function (x) {
      if (!x || typeof x !== 'object') return false;
      if (x.sku === name || x.sourceSkuId === name) return true;
      const n = i18n(x.name);
      return LANGS.some(function (lg) { return n[lg] === name; });
    })[0];
    if (!p) throw fail('MACHINE_NOT_IN_CATALOG');
    if (names.indexOf(name) < 0) names.push(name);
    const sc = textOf(m.scene);
    if (sc && scenes.indexOf(sc) < 0) scenes.push(sc);
    if (!first) first = p;
  });
  return {
    robot: names.join(' + '),
    scene: scenes.length ? scenes.join('；') : field(first.scene),
    deploy: field(first.deploy),
    delivery: field(first.delivery),
  };
}

function create(ctx) {
  function cfg() { return aiConfig.effective(); }

  const breakers = { main: { fails: 0, openUntil: 0 }, openai: { fails: 0, openUntil: 0 } };
  const stats = {
    main: { ok: 0, fail: 0, lastError: '', lastErrorAt: null, lastLatencyMs: 0 },
    openai: { ok: 0, fail: 0, lastError: '', lastErrorAt: null, lastLatencyMs: 0 },
    local: { count: 0 },
  };

  function chain() {
    const c = cfg();
    if (c.provider === 'local') return ['local'];
    if (c.provider === 'openai') return c.llmApiKey ? ['openai', 'local'] : ['local'];
    if (c.provider === 'main') return c.mainUrl ? ['main', 'local'] : ['local'];
    const out = [];
    if (c.mainUrl) out.push('main');
    if (c.llmApiKey) out.push('openai');
    out.push('local');
    return out;
  }

  function resetBreakers() {
    breakers.main.fails = 0;
    breakers.main.openUntil = 0;
    breakers.openai.fails = 0;
    breakers.openai.openUntil = 0;
  }

  function breakerOpen(p) { return Date.now() < breakers[p].openUntil; }
  function breakerSuccess(p) { breakers[p].fails = 0; breakers[p].openUntil = 0; }
  function breakerFail(p, e) {
    const b = breakers[p];
    b.fails++;
    let ms = 0;
    if (e.code === 'MAIN_AUTH' || e.code === 'MAIN_NOT_DEPLOYED') ms = AUTH_OPEN_MS;
    else if (e.code === 'MAIN_RATE_LIMIT') ms = e.retryMs || RATE_OPEN_MS;
    else if (b.fails >= BREAKER_FAILS) ms = BREAKER_OPEN_MS;
    if (ms) b.openUntil = Math.max(b.openUntil, Date.now() + ms);
  }
  function recordFail(p, e, started) {
    const s = stats[p];
    s.fail++;
    s.lastError = e.code || 'ERROR';
    s.lastErrorAt = new Date().toISOString();
    s.lastLatencyMs = Date.now() - started;
  }

  /* 带总超时的 POST：整个调用（含一次 5xx 重试和读 body）共用一个计时器。 */
  async function post(url, init, timeoutMs, retry5xx) {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
    const started = Date.now();
    async function once() {
      const r = await fetch(url, Object.assign({}, init, { signal: ctrl.signal }));
      if (retry5xx && r.status >= 500 && Date.now() - started < timeoutMs / 2) {
        return fetch(url, Object.assign({}, init, { signal: ctrl.signal }));
      }
      return r;
    }
    try {
      const r = await once();
      const body = await r.text();
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) throw fail('RESPONSE_TOO_LARGE');
      return { status: r.status, headers: r.headers, text: body };
    } catch (e) {
      /* fetch 的网络错误没有字符串 code；AbortException 的 code 是数字，两者都要改写成带 code 的错误。 */
      if (typeof e.code === 'string') throw e;
      throw fail(ctrl.signal.aborted ? 'TIMEOUT' : 'NETWORK', e.name === 'AbortError' ? 'timeout' : (e.message || 'network error'));
    } finally {
      clearTimeout(timer);
    }
  }

  function parseJson(text, code) {
    try { return JSON.parse(text); }
    catch (e) { throw fail(code); }
  }

  /* ── main ── */
  async function mainSolution(need, lang) {
    const c = cfg();
    if (!c.mainUrl) throw fail('MAIN_NOT_CONFIGURED', '未配置主库 AI 地址');
    const version = ctx.catalogVersion() || '';
    const payload = JSON.stringify({
      site: 'summon-mecha-website', lang: lang, need: String(need).slice(0, 500), catalogVersion: version,
    });
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (c.mainToken) headers.Authorization = 'Bearer ' + c.mainToken;
    const r = await post(c.mainUrl, { method: 'POST', headers: headers, body: payload }, c.mainTimeoutMs, true);
    if (r.status === 401 || r.status === 403) throw fail('MAIN_AUTH');
    if (r.status === 404) throw fail('MAIN_NOT_DEPLOYED');
    if (r.status === 429) {
      const ra = Number(r.headers.get('retry-after'));
      const e = fail('MAIN_RATE_LIMIT');
      if (Number.isFinite(ra) && ra > 0) e.retryMs = Math.min(ra, 600) * 1000;
      throw e;
    }
    if (r.status < 200 || r.status >= 300) throw fail('MAIN_HTTP_' + r.status);
    const d = parseJson(r.text, 'MAIN_BAD_JSON');
    const out = mapMainBody(d, { lang: lang, catalogVersion: version, catalog: ctx.catalog });
    return Object.assign(out, { ref: ctx.makeRef(), source: 'main' });
  }

  /* ── openai（OpenAI 兼容 /chat/completions） ── */
  async function openaiSolution(need, lang) {
    const c = cfg();
    if (!c.llmApiKey) throw fail('LLM_NOT_CONFIGURED', '未配置 LLM API Key');
    const body = JSON.stringify({
      model: c.llmModel,
      messages: [
        { role: 'system', content: buildSystemPrompt(lang, ctx.knowledgeFor(need), c.systemPrompt) },
        { role: 'user', content: String(need).slice(0, 500) },
      ],
      temperature: 0.4, max_tokens: 400,
    });
    const r = await post(c.llmBaseUrl + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.llmApiKey },
      body: body,
    }, c.llmTimeoutMs, false);
    if (r.status < 200 || r.status >= 300) throw fail('LLM_HTTP_' + r.status);
    const d = parseJson(r.text, 'LLM_BAD_JSON');
    const txt = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content || '';
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) throw fail('LLM_NO_JSON');
    const o = parseJson(m[0], 'LLM_BAD_JSON');
    const out = {};
    FIELDS.forEach(function (k) {
      const v = field(o[k]);
      if (!v || typeof v !== 'string') throw fail('LLM_MISSING_FIELD', '缺 ' + k);
      out[k] = v;                     // LLM 按 lang 单语返回（纯字符串，前端 readSlot 通吃）
    });
    return Object.assign(out, { ref: ctx.makeRef(), source: 'llm' });
  }

  /* 纯函数（可单测）：组装 system 提示词。有商品知识时注入并加防编造约束。 */
  function buildSystemPrompt(lang, knowledge, customPrompt) {
    const base = [
      'You are the deployment advisor of SUMMON MECHA, a global commercial robotics service operator (not a manufacturer, not a marketplace).',
      'Given a customer need, return STRICT JSON only: {"robot":string,"scene":string,"deploy":string,"delivery":string}.',
      'Each string must be one concise sentence, written in this language: ' + (lang === 'en' ? 'English' : lang === 'ja' ? 'Japanese' : 'Simplified Chinese') + '.',
      'robot = which robots and how many; scene = where they are deployed; deploy = timeline/plan; delivery = what is included in service.',
    ];
    if (customPrompt) {
      base.push('Additional operator guidance: ' + String(customPrompt).trim().slice(0, 2000));
    }
    if (knowledge) {
      base.push('以下是公司当前真实可选的商品数据（唯一可信的机型与服务事实）。只允许基于这些数据推荐，缺失的信息用通用表述，严禁编造数据中不存在的机型、价格或承诺：');
      base.push(knowledge);
    }
    return base.join(' ');
  }

  /* ── 链路执行 ── */
  async function resolveChain(need, lang, list) {
    const started = Date.now();
    const tried = [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p === 'local') {
        const r = await ctx.localSolution(need);
        stats.local.count++;
        /* 远端试过但失败、或规则 worker 降级：结果只短缓存，别把一次故障钉 10 分钟。 */
        return { out: r.out, provider: 'local', degraded: !!r.degraded || tried.length > 0, tried: tried, latencyMs: Date.now() - started };
      }
      if (breakerOpen(p)) { tried.push(p + ':open'); continue; }
      const t0 = Date.now();
      try {
        const out = p === 'main' ? await mainSolution(need, lang) : await openaiSolution(need, lang);
        breakerSuccess(p);
        stats[p].ok++;
        stats[p].lastLatencyMs = Date.now() - t0;
        return { out: out, provider: p, degraded: false, tried: tried, latencyMs: Date.now() - started };
      } catch (e) {
        breakerFail(p, e);
        recordFail(p, e, t0);
        tried.push(p + ':' + (e.code || 'ERROR'));
        /* 日志只记 code 与耗时，不记用户原文。 */
        console.error('[recommend] ' + p + ' 回落：' + (e.code || 'ERROR') + '（' + (Date.now() - t0) + 'ms）| 熔断：'
          + (breakerOpen(p) ? '开启' : '未开'));
      }
    }
    /* 理论上到不了：链路一定以 local 结尾。 */
    const r = await ctx.localSolution(need);
    return { out: r.out, provider: 'local', degraded: true, tried: tried, latencyMs: Date.now() - started };
  }

  function resolve(need, lang) { return resolveChain(need, lang, chain()); }
  function resolveLocal(need, lang) { return resolveChain(need, lang, ['local']); }

  async function testLive(need, lang, target) {
    const c = cfg();
    const t0 = Date.now();
    const useLang = LANGS.indexOf(lang) >= 0 ? lang : 'zh';
    const mode = ['auto', 'openai', 'main', 'local'].indexOf(target) >= 0 ? target : 'auto';
    let chosen = mode;
    if (mode === 'auto') {
      const list = chain();
      chosen = list[0] || 'local';
    }
    if (chosen === 'local') {
      const r = await ctx.localSolution(need);
      return { ok: true, provider: 'local', latencyMs: Date.now() - t0, result: r.out, degraded: !!r.degraded };
    }
    if (chosen === 'openai' && !c.llmApiKey) {
      return { ok: false, provider: 'openai', code: 'NOT_CONFIGURED', error: '未配置 LLM API Key，请先填写并保存', latencyMs: Date.now() - t0 };
    }
    if (chosen === 'main' && !c.mainUrl) {
      return { ok: false, provider: 'main', code: 'NOT_CONFIGURED', error: '未配置主库 AI URL，请先填写并保存', latencyMs: Date.now() - t0 };
    }
    try {
      const out = chosen === 'main' ? await mainSolution(need, useLang) : await openaiSolution(need, useLang);
      return { ok: true, provider: chosen, latencyMs: Date.now() - t0, result: out };
    } catch (e) {
      return { ok: false, provider: chosen, code: e.code || 'ERROR', error: e.message || e.code || '调用失败', latencyMs: Date.now() - t0 };
    }
  }

  function status() {
    const c = cfg();
    const list = chain();
    const warnings = [];
    if (c.provider === 'main' && !c.mainUrl) warnings.push('RECOMMEND_PROVIDER=main 但未配置 MAIN_AI_URL，当前只走规则');
    if (c.provider === 'openai' && !c.llmApiKey) warnings.push('RECOMMEND_PROVIDER=openai 但未配置 LLM_API_KEY，当前只走规则');
    function one(p) {
      const b = breakers[p], s = stats[p];
      return { ok: s.ok, fail: s.fail, lastError: s.lastError, lastErrorAt: s.lastErrorAt, lastLatencyMs: s.lastLatencyMs, openMs: Math.max(0, b.openUntil - Date.now()) };
    }
    return {
      mode: c.provider, chain: list,
      mainConfigured: !!c.mainUrl, mainTimeoutMs: c.mainTimeoutMs,
      llmConfigured: !!c.llmApiKey, llmModel: c.llmModel,
      main: one('main'), openai: one('openai'),
      localCount: stats.local.count,
      warnings: warnings,
    };
  }

  return { resolve, resolveLocal, chain, status, resetBreakers, testLive, key: function () { return chain().join('>') + '|' + aiConfig.version(); } };
}

module.exports = { create, mapMainBody, field };
