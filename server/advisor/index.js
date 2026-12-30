/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/index.js
   小召多轮咨询总编排层：POST /api/advisor/turn
   特点：
     - 16 KiB 上限、独立限频、同源请求、6.5s 总预算；
     - 无状态请求，每轮服务端重算，绝不写入销售线索；
     - 响应绝不包含密钥、providerContact、internalNote 或成本。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const limits = require('../limits');
const { clientIp } = require('../net');
const { send, readJsonBody } = require('../http');
const products = require('../products');
const observability = require('../observability');
const metrics = require('../advisor-metrics');
const aiConfig = require('../ai-config');
const { extractLocal } = require('./extract-local');
const { extractWithLlm } = require('./extract-llm');
const { reduceState } = require('./state');
const { validateTurn, validateFacts } = require('./facts');
const { selectQuestions } = require('./questions');
const knowledge = require('./knowledge');
const { planSolution } = require('./planner');

const MAX_BODY_BYTES = 16 * 1024;
const TURN_BUDGET_MS = 6500;
const CONSENT_VERSION = 'advisor-extraction-v1';
const VALID_FLOWS = new Set([
  'rent', 'buy', 'skills', 'develop', 'parts', 'support', 'events', 'enterprise',
  'education', 'cleaning', 'retail', 'warehouse', 'hospitality', 'restaurant',
  'automation', 'healthcare', 'other',
]);

async function runTurn(body, opt) {
  const started = Date.now();
  const options = opt || {};
  const diagnostic = options.adminSimulation === true;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    const e = new Error('BAD_JSON'); e.status = 400; throw e;
  }
  if (['session_ref', 'turn_ref', 'area_ref', 'model_consent'].some(k => Object.hasOwn(body, k))) {
    const e = new Error('BAD_JSON'); e.status = 400; throw e;
  }
  validateTurn(body);
  if ((body.v !== undefined && body.v !== 1) ||
      (body.lang !== undefined && !['zh', 'en', 'ja'].includes(body.lang)) ||
      (body.market !== undefined && !['US', 'global'].includes(body.market)) ||
      (body.flow !== undefined && !VALID_FLOWS.has(body.flow)) ||
      (body.revision !== undefined && (!Number.isSafeInteger(body.revision) || body.revision < 0 || body.revision > 1000)) ||
      (body.turnCount !== undefined && (!Number.isSafeInteger(body.turnCount) || body.turnCount < 1 || body.turnCount > 1001))) {
    const error = new Error('Invalid consultation envelope');
    error.status = 400;
    throw error;
  }
  const lang = ['zh', 'en', 'ja'].indexOf(body.lang) >= 0 ? body.lang : 'zh';
  const market = body.market === 'US' ? 'US' : 'global';
  const revision = Number.isInteger(body.revision) && body.revision >= 0 ? body.revision : 0;
  const turnCount = Number.isInteger(body.turnCount) && body.turnCount >= 1 ? body.turnCount : (revision + 1);
  const original = typeof body.original === 'string' ? body.original.trim() : '';
  const utterance = typeof body.utterance === 'string' ? body.utterance.trim() : (body.answer ? '' : original);
  const catalog = options.catalog || (function () { try { return products.all(); } catch (e) { return []; } })();
  const kb = options.knowledge || knowledge.publishedActive();

  /* 1. 本地确定性提取 */
  const local = extractLocal(utterance, { lang, market, prevFacts: body.facts, catalog });
  const flow = VALID_FLOWS.has(body.flow) ? body.flow : (local.flowHint || 'other');

  /* 2. 可选远端证据提取（仅限授权后台模拟，公开请求与旧客户端均不能开启） */
  let mode = 'local';
  let llmExtract = null;
  const cfg = aiConfig.effective();
  const preQ = selectQuestions({ flow, lang, confirmed: { ...body.facts, ...local.facts }, skipped: body.skipped || [], turnCount });
  const consent = body.remoteAllowed === true && body.consentVersion === CONSENT_VERSION;
  const wanted = diagnostic ? body.remoteAllowed === true : cfg.advisorPublic && consent;
  const eligible = wanted && cfg.advisorReady && !options.forceLocal && !body.answer && !local.intents.handoffRequested
    && !!utterance && preQ.missing.length > 0;
  const quota = eligible && !diagnostic && limits.pair('adv-extract', options.client || 'unknown', 8, 3600000, 150);
  const wantRemote = eligible && !quota;
  if (wantRemote) {
    const remaining = Math.max(0, TURN_BUDGET_MS - (Date.now() - started) - 500);
    if (remaining >= 500) llmExtract = await extractWithLlm({
      text: utterance,
      lang, market, flow,
      missingFields: preQ.missing,
      timeoutMs: Math.min(remaining, 5000),
      signal: options.signal,
    });
    if (llmExtract && llmExtract.ok) mode = 'assisted';
    else mode = 'degraded';
  }

  /* 3. 状态机合并与依赖失效 */
  const st = reduceState({
    prevFacts: body.facts || {},
    localExtract: local,
    llmExtract,
    answer: body.answer,
    skipped: body.skipped,
    market,
  });

  validateFacts(st.confirmed);
  /* 4. 分支问题决策 */
  const q = selectQuestions({
    flow, lang,
    confirmed: st.confirmed,
    skipped: st.skipped,
    turnCount,
    handoffRequested: !!local.intents.handoffRequested,
  });

  /* 5. 确定性核验规划 */
  const plan = planSolution({
    flow, lang, market,
    confirmed: st.confirmed,
    catalog,
    knowledge: kb,
    now: options.now,
    invalidated: st.invalidated,
    splitProjectHint: !!local.intents.splitProjectHint,
    guaranteeAsk: !!local.intents.guaranteeAsk,
  });

  const response = {
    v: 1,
    revision,
    market,
    lang,
    flow,
    mode,
    stage: q.stage,
    confirmed: st.confirmed,
    proposed: st.proposed,
    conflicts: st.conflicts,
    invalidated: st.invalidated,
    skipped: st.skipped,
    missing: q.missing,
    nextQuestions: q.nextQuestions,
    draft: plan.draft,
    verification: plan.verification,
    reasonCode: plan.reasonCode,
    catalogVersion: (function () { try { return products.version(); } catch (e) { return '0'; } })(),
    knowledgeVersion: kb.version || 'empty',
    latencyMs: Date.now() - started,
  };
  if (diagnostic) response.modelDiagnostics = {
    calls: llmExtract?.called || 0, code: llmExtract?.code || (llmExtract?.ok ? 'OK' : 'LOCAL'),
    latencyMs: llmExtract?.latencyMs || 0,
    environment: llmExtract?.called ? (cfg.advisorBaseUrl.startsWith('http://127.0.0.1:') ? 'loopback' : 'provider') : 'local',
    providerReady: cfg.advisorReady,
  };
  if (diagnostic) {
    response.trace = st.trace.concat(plan.trace);
  } else {
    // 目录命中只说明有此记录，不能用作设备可交付的证明。
    response.draft.options = plan.draft.options.map(({ id, label, kind, reason }) => ({ id, label, kind, reason }));
  }
  if (options.observe) observability.recordAdvisor({ market, flow, mode, called: llmExtract?.called || 0 });
  return response;
}

function mount(req, res, pathname) {
  if (pathname === '/api/advisor/events') { metrics.handle(req, res); return true; }
  if (pathname !== '/api/advisor/turn') return false;
  const origin = req.headers.origin;
  let matchingOrigin = !origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const scheme = req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http');
      matchingOrigin = parsed.origin === origin && parsed.host === req.headers.host &&
        parsed.protocol === scheme + ':' && /^(http|https)$/.test(scheme);
    } catch { /* 明确提供的 Origin 必须与本站一致 */ }
  }
  if (!matchingOrigin || req.headers['sec-fetch-site'] === 'cross-site') {
    send(res, 403, { error: 'cross-origin blocked' });
    return true;
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    send(res, 405, { error: 'method not allowed' });
    return true;
  }
  const why = limits.pair('adv', clientIp(req), 40, 60000, 1200);
  if (why) {
    send(res, 429, { error: why === 'global' ? 'too many requests (global)' : 'too many requests' });
    return true;
  }
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  readJsonBody(req, MAX_BODY_BYTES, {
    // 公共读取器在超限时会立即断开，必须在同步钩子里先发 413。
    onLimit: function () { send(res, 413, { error: 'payload too large' }, { Connection: 'close' }); },
  })
    .then(async function (parsed) {
      if (!parsed.ok) {
        if (parsed.error !== 'PAYLOAD_TOO_LARGE') send(res, 400, { error: 'bad request' });
        return;
      }
      const out = await runTurn(parsed.value, { client: clientIp(req), signal: controller.signal, observe: true });
      send(res, 200, out);
    })
    .catch(function (e) {
      if (e.message === 'BAD_JSON' || e.status === 400) return send(res, 400, { error: 'bad request', field: e.field });
      console.error('[advisor]', e.message);
      send(res, 500, { error: 'internal error' });
    });
  return true;
}

function publicModelCapability() {
  return aiConfig.effective().advisorPublic ? { consentVersion: CONSENT_VERSION } : null;
}

module.exports = { runTurn, mount, publicModelCapability };
