/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/observability.js
   运维可观测性：进程内计数 + 商品库健康快照。
   ─────────────────────────────────────────────────────────────
   只做聚合，不落盘、不联网、不认识用户输入：
   - AI 召唤：总量 / 远端命中 / 回退次数 / 回退率 / 延迟 p50·p95 / 各 provider 计数；
   - 图片代理：请求 / 缓存命中 / 上游调用 / 上游失败 / 拒绝 / 出流量；
   - 商品库：模式、版本、数据年龄、可见/隐藏/孤儿/隔离条数、上次同步。
   ★ 延迟只保留最近 100 个样本，样本不够时 p95 就报实际最大值，不假装精确。
   ★ products / catalog-sync / media-proxy 全部延迟 require：它们之间本来就互相依赖，
     顶层 require 会形成循环（products → product-source → media-proxy）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const config = require('./config');

const LAT_KEEP = 100;
const MISS_KEEP = 100;
const MISS_STOP = new Set(['need', 'want', 'with', 'from', 'that', 'this', 'have', 'what', 'for', 'and', 'the', 'robot', 'robots', '需要', '一台', '一个', '我们', '想要', '机器人', 'です', 'ます', 'したい']);

const ai = {
  total: 0, remote: 0, degraded: 0,
  providers: { main: 0, openai: 0, local: 0 },
  lat: [],
  missCount: 0,
  missTerms: Object.create(null),
  lastAt: null,
};

const advisor = new Map();

function recordAdvisor({ market, flow, mode, called }) {
  const day = new Date().toISOString().slice(0, 10);
  if (!advisor.has(day)) {
    const oldest = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    for (const key of advisor.keys()) if (key < oldest) advisor.delete(key);
    advisor.set(day, new Map());
  }
  const group = advisor.get(day);
  const key = market + ':' + flow;
  if (!group.has(key)) group.set(key, { market, flow, turns: 0, calls: 0, fallback: 0 });
  const counts = group.get(key);
  counts.turns++;
  counts.calls += called;
  if (mode === 'degraded') counts.fallback++;
}

function advisorStatus({ from, to, market, flow }) {
  let turns = 0, calls = 0, fallback = 0;
  for (const [day, group] of advisor) {
    if (day < from || day > to) continue;
    for (const row of group.values()) {
      if ((market && row.market !== market) || (flow && row.flow !== flow)) continue;
      turns += row.turns;
      calls += row.calls;
      fallback += row.fallback;
    }
  }
  return { turns, calls, fallback };
}

/* 仅聚合匿名短词频，剥离邮箱/URL/长数字，绝不保存原话或 IP。 */
function recordRecommendMiss(rawNeed) {
  ai.missCount += 1;
  if (typeof rawNeed !== 'string' || !rawNeed.trim()) return;
  const cleaned = rawNeed.toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\S+@\S+\.\S+/g, ' ')
    .replace(/\d{5,}/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!cleaned) return;
  const seen = new Set();
  const tokens = cleaned.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.length < 2 || tok.length > 16 || MISS_STOP.has(tok) || seen.has(tok)) continue;
    seen.add(tok);
    if (Object.prototype.hasOwnProperty.call(ai.missTerms, tok)) {
      ai.missTerms[tok] += 1;
    } else if (Object.keys(ai.missTerms).length < MISS_KEEP) {
      ai.missTerms[tok] = 1;
    }
    if (seen.size >= 5) break;
  }
}

function normProvider(p) {
  if (p === 'main') return 'main';
  if (p === 'openai' || p === 'llm') return 'openai';
  return 'local';
}

/* 每次真实解析（缓存命中不算）调用一次；不带 need、不带 IP、不带 ref。 */
function recordRecommend(info) {
  const p = normProvider(info && info.provider);
  ai.total += 1;
  ai.providers[p] += 1;
  if (p !== 'local') ai.remote += 1;
  if (info && info.degraded) ai.degraded += 1;
  const ms = Number(info && info.latencyMs);
  if (Number.isFinite(ms) && ms >= 0) {
    ai.lat.push(ms);
    if (ai.lat.length > LAT_KEEP) ai.lat.shift();
  }
  ai.lastAt = new Date().toISOString();
}

function percentile(list, q) {
  if (!list.length) return null;
  const s = list.slice().sort(function (a, b) { return a - b; });
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1));
  return s[i];
}

function aiStatus() {
  return {
    total: ai.total,
    remote: ai.remote,
    degraded: ai.degraded,
    /* 0..1，回退率 = 走了兜底（远端全挂 / 规则降级）的请求占比 */
    fallbackRate: ai.total ? Math.round((ai.degraded / ai.total) * 1000) / 1000 : 0,
    p50Ms: percentile(ai.lat, 0.5),
    p95Ms: percentile(ai.lat, 0.95),
    samples: ai.lat.length,
    providers: Object.assign({}, ai.providers),
    missCount: ai.missCount,
    missTerms: Object.keys(ai.missTerms)
      .map(function (k) { return { term: k, count: ai.missTerms[k] }; })
      .sort(function (a, b) { return b.count - a.count; })
      .slice(0, 15),
    lastAt: ai.lastAt,
  };
}

function mediaStatus() {
  try { return require('./media-proxy').stats(); }
  catch (e) { return { enabled: false, error: 'MEDIA_MODULE_UNAVAILABLE' }; }
}

/* 商品库健康：给后台一行看清“主库多久没更、有多少条被隔离/成了孤儿”。 */
function catalogHealth(nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  let products, sync;
  try {
    products = require('./products');
    sync = require('./catalog-sync');
  } catch (e) { return { error: 'MODULE_UNAVAILABLE' }; }

  let data = null;
  let loadError = null;
  try { data = products.load(); } catch (e) { loadError = String(e.message || 'CATALOG_UNREADABLE'); }
  const all = loadError ? [] : products.allIncludingHidden();
  const visible = !loadError && data && Array.isArray(data.products) ? data.products.length : 0;
  const updatedAt = data && data.updatedAt ? String(data.updatedAt) : '';
  const updatedMs = Date.parse(updatedAt);
  let status = {};
  try { status = sync.readStatus(config.DATA_DIR) || {}; } catch (e) { status = {}; }

  return {
    error: loadError,
    mode: products.OVERLAY_ENABLED ? 'overlay' : 'legacy',
    enabled: !!products.OVERLAY_ENABLED,
    version: data ? String(data.version || '') : '',
    updatedAt: updatedAt,
    /* 数据年龄按小时给：主库同步是人工/定时触发的，按天看不出“今天没更” */
    ageHours: Number.isFinite(updatedMs) ? Math.max(0, Math.round((now - updatedMs) / 3600000)) : null,
    count: all.length,
    visible: visible,
    hidden: Math.max(0, all.length - visible),
    orphans: loadError ? 0 : products.orphans().length,
    quarantined: Number.isFinite(status.quarantined) ? status.quarantined : 0,
    /* 占比比条数更能说明严重程度：0.x% 是脏数据，60% 是主库缺三语 */
    quarantineRate: Number.isFinite(status.quarantineRate) ? status.quarantineRate : 0,
    lastSync: {
      lastAttempt: status.lastAttempt || null,
      lastSuccess: status.lastSuccess || null,
      result: status.lastResult || null,
      mode: status.mode || 'off',
      error: status.error || null,
      diff: status.diff || null,
    },
  };
}

function status() {
  return { ai: aiStatus(), media: mediaStatus(), catalog: catalogHealth() };
}

/* 测试用：把进程内计数清零（不影响业务状态） */
function reset() {
  advisor.clear();
  ai.total = 0; ai.remote = 0; ai.degraded = 0;
  ai.providers = { main: 0, openai: 0, local: 0 };
  ai.lat = [];
  ai.missCount = 0;
  ai.missTerms = Object.create(null);
  ai.lastAt = null;
  try { require('./media-proxy').resetStats(); } catch (e) { /* 未加载就没什么可清 */ }
}


function healthReport(store, fatalCount, { trustProxy, trustProxyHops, trustProxyHeader }) {
  let leads = 0;
  try { leads = store.leadCount(); } catch (e) { /* noop */ }
  /* 归档只报「几份、多少字节」。走 1 秒缓存：每请求 readdir+stat 在 20 并发下
     能把 p95 顶高几十毫秒，而归档只在轮换时变。 */
  let archFiles = 0, archBytes = 0;
  try {
    const s = store.archiveSummary();
    archFiles = s.files; archBytes = s.bytes;
  } catch (e) { /* noop */ }
  return {
    ok: true,
    version: '2.0.0',
    uptime: Math.round(process.uptime()),
    leads: leads,
    leadsBytes: (function () { try { return store.leadsBytes(); } catch (e) { return 0; } })(),
    /* 轮换后热文件会从 N 行掉到 1 行，只报 leads 会让人以为数据没了 */
    archives: archFiles,
    archivedBytes: archBytes,
    /* 残缺/截断行数：恒为 0 才正常，非 0 意味着丢过单（以前是静默的） */
    tornLines: (function () { try { return store.tornLineCount(); } catch (e) { return 0; } })(),
    /* 历史累计隔离的半截行数（重启不清零）：>0 说明至少崩过一次 */
    quarantined: (function () { try { return store.quarantineCount(); } catch (e) { return 0; } })(),
    /* off = 有人关了 fsync，掉电会丢最后几行；生产上看到 off 应当报警 */
    fsync: (function () { try { return store.fsyncMode(); } catch (e) { return 'unknown'; } })(),
    fatals: fatalCount,
    trustProxy: trustProxy,
    trustProxyHops: trustProxy ? trustProxyHops : 0,
    trustProxyHeader: trustProxy ? trustProxyHeader : 'none',
    /* 认证细节只给已登录后台（/api/admin/auth）：公网 health 不暴露
       当前用的是 env、file 还是未配置，避免给攻击者做指纹。 */
    memory: Math.round(process.memoryUsage().rss / 1048576) + 'MB',
    ts: new Date().toISOString(),
  };
}

module.exports = {
  healthReport, recordAdvisor, advisorStatus, recordRecommend, recordRecommendMiss, aiStatus, mediaStatus, catalogHealth, status, reset, percentile, normProvider };
