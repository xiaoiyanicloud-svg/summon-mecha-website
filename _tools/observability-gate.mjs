#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   _tools/observability-gate.mjs — 可观测性门禁
   ─────────────────────────────────────────────────────────────
   1. 纯聚合：回退率、p50/p95、provider 归一、空样本不假装有数；
   2. 商品库健康：库龄（小时）、隔离数、孤儿数、上次同步（真实读盘，临时 DATA_DIR）；
   3. 真实服务：远端 AI 全挂 → 前台仍 200 四段式，后台 health 回退率 100%，
      且**日志里不出现用户原文**（放一个 marker 进 need，扫子进程输出）；
   4. 图片代理计数：请求/上游/缓存命中/出流量进 health.media；
   5. 仓库里不出现真实 token 形态（sk-/pat_）。
   全程不联网：上游是本进程起的假服务。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startProviderHarness, preview } from './ai-provider-harness.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ── 假上游：推荐必挂，图片正常 ── */
const ups = { recommend: 0, image: 0 };
const UP = http.createServer((req, res) => {
  if (req.url.indexOf('/storage/') === 0) {
    ups.image += 1;
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': String(PNG.length) });
    return res.end(PNG);
  }
  ups.recommend += 1;
  res.writeHead(500, { 'Content-Type': 'application/json' });
  res.end('{"error":"down"}');
});
await new Promise((r) => { UP.listen(0, '127.0.0.1', r); });
const UP_BASE = 'http://127.0.0.1:' + UP.address().port;

/* ── 1. 聚合纯函数（先设 DATA_DIR 再 require，config 是加载时快照） ── */
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-observability-'));
process.env.DATA_DIR = DATA;
process.env.PRODUCTS_OVERLAY = '1';
delete process.env.MAIN_MEDIA_BASE;

const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools/fixtures/main-catalog.valid.json'), 'utf8'));
const { normalizeCatalog } = require(path.join(ROOT, 'server/product-source.js'));
const base = normalizeCatalog(fixture).catalog;
base.version = 'v-age';
base.updatedAt = new Date(Date.now() - 100 * 3600 * 1000).toISOString();
fs.writeFileSync(path.join(DATA, 'products.base.json'), JSON.stringify(base));
fs.writeFileSync(path.join(DATA, 'products.overrides.json'), JSON.stringify({
  version: 'ov-age', items: { 'sku-gone': { name: { zh: '孤儿机型', en: 'Orphan', ja: 'オーファン' } } }, siteOnly: [],
}));
fs.writeFileSync(path.join(DATA, 'products-sync-status.json'), JSON.stringify({
  lastAttempt: '2026-12-04T02:00:00.000Z', lastSuccess: '2026-12-04T02:00:00.000Z',
  lastResult: 'ok', version: 'v-age', count: 2, quarantined: 3, orphans: 1, mode: 'apply', error: null,
  diff: { added: 1, updated: 0, removed: 0, addedIds: ['x'], removedIds: [] },
}));

const obs = require(path.join(ROOT, 'server/observability.js'));
obs.reset();
check('空样本 p95 返回 null（不假装有数）', obs.aiStatus().p95Ms === null && obs.aiStatus().fallbackRate === 0);
check('percentile 边界', obs.percentile([], 0.5) === null && obs.percentile([10], 0.95) === 10);

obs.recordRecommend({ provider: 'main', degraded: false, latencyMs: 100 });
obs.recordRecommend({ provider: 'openai', degraded: false, latencyMs: 300 });
obs.recordRecommend({ provider: 'local', degraded: true, latencyMs: 200 });
obs.recordRecommend({ provider: 'llm', degraded: false, latencyMs: 400 });
const a = obs.aiStatus();
check('provider 归一：llm → openai', obs.normProvider('llm') === 'openai' && obs.normProvider('随便') === 'local');
check('总量/远端/回退计数', a.total === 4 && a.remote === 3 && a.degraded === 1);
check('回退率 = 1/4 = 0.25', a.fallbackRate === 0.25, String(a.fallbackRate));
check('provider 明细', a.providers.main === 1 && a.providers.openai === 2 && a.providers.local === 1, JSON.stringify(a.providers));
check('p50/p95 落在样本内', a.p50Ms === 200 && a.p95Ms === 400, a.p50Ms + '/' + a.p95Ms);
check('样本数受上限保护（≤100）', a.samples === 4 && a.samples <= 100);

const cat = obs.catalogHealth();
check('商品库健康：模式/版本', cat.mode === 'overlay' && cat.enabled === true && cat.version.indexOf('v-age') === 0, cat.mode + ' ' + cat.version);
check('库龄按小时（100h±2）', cat.ageHours >= 98 && cat.ageHours <= 102, String(cat.ageHours));
check('隔离数来自上次同步状态', cat.quarantined === 3, String(cat.quarantined));
check('孤儿差异计数', cat.orphans === 1, String(cat.orphans));
check('lastSync 带差异摘要', cat.lastSync.mode === 'apply' && cat.lastSync.diff && cat.lastSync.diff.added === 1);
check('总数与可见数一致（本 fixture 无隐藏）', cat.count === cat.visible && cat.hidden === 0, cat.count + '/' + cat.visible);

/* ── 2. 真实服务：远端全挂也要有结果，且日志不带用户原文 ── */
const MARKER = 'NEEDMARKER9f3a';
const PASSWORD = 'observability-gate-pass';
const port = 9160 + (process.pid % 30);
const srvDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-observability-srv-'));
/* 子进程也开覆盖层并给一份刚更新的 base：验证 health.catalog 在真实服务里读得出库龄 */
const srvBase = JSON.parse(JSON.stringify(base));
srvBase.updatedAt = new Date().toISOString();
fs.writeFileSync(path.join(srvDir, 'products.base.json'), JSON.stringify(srvBase));
const child = startProviderHarness(ROOT, Object.assign({}, process.env, {
    DATA_DIR: srvDir, PORT: String(port), ADMIN_PASSWORD: PASSWORD, IP_SALT: 'obs-salt',
    NODE_ENV: 'development', LEADS_FSYNC: '0', PRODUCTS_OVERLAY: '1',
    RECOMMEND_PROVIDER: 'auto', MAIN_AI_URL: UP_BASE + '/api/platform/website/recommend', MAIN_AI_TOKEN: 'tok-should-never-log',
    MAIN_AI_TIMEOUT_MS: '800', LLM_API_KEY: '', RECOMMEND_RATE_MAX: '1000', RECOMMEND_GLOBAL_MAX: '100000',
    MAIN_MEDIA_BASE: UP_BASE + '/storage/', MAIN_MEDIA_TIMEOUT_MS: '800',
  }), 'pipe');
let out = '';
child.stdout.on('data', (d) => { out += d.toString(); });
child.stderr.on('data', (d) => { out += d.toString(); });
const srvsBase = 'http://127.0.0.1:' + port;
let alive = false;
for (let i = 0; i < 80 && !alive; i++) {
  try { alive = (await fetch(srvsBase + '/api/health')).ok; } catch (e) { /* retry */ }
  if (!alive) await sleep(120);
}
check('服务起来了', alive, alive ? '' : out.slice(-300));

if (alive) {
  const rec = await preview(child, MARKER + ' 商场中庭要迎宾机器人');
  const body = rec.body;
  check('隔离适配器远端全挂：仍返回完整本地四段式',
    rec.status === 200 && ['robot', 'scene', 'deploy', 'delivery'].every((k) => body[k] !== undefined),
    rec.status + ' ' + Object.keys(body).join(','));
  check('失败会真的打到上游（说明不是没配）', ups.recommend >= 1, String(ups.recommend));

  const login = await fetch(srvsBase + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }),
  });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  const st = await fetch(srvsBase + '/api/admin/products/status', { headers: { cookie } });
  const j = await st.json();
  const h = j.health || {};
  check('后台 status 带 health 三块', !!(h.ai && h.media && h.catalog), Object.keys(h).join(','));
  check('AI 计数落到 health.ai', h.ai && h.ai.total === 1 && h.ai.degraded === 1 && h.ai.providers.local === 1,
    JSON.stringify(h.ai && { total: h.ai.total, degraded: h.ai.degraded, providers: h.ai.providers }));
  check('回退率 100%', h.ai && h.ai.fallbackRate === 1, String(h.ai && h.ai.fallbackRate));
  check('延迟已记录（非 null）', h.ai && typeof h.ai.p50Ms === 'number', String(h.ai && h.ai.p50Ms));
  check('health.catalog 有库龄字段（刚同步 → 0 小时）',
    h.catalog && h.catalog.mode === 'overlay' && h.catalog.ageHours === 0 && h.catalog.count > 0,
    JSON.stringify(h.catalog && { mode: h.catalog.mode, ageHours: h.catalog.ageHours, count: h.catalog.count }));

  const before = ups.recommend;
  const pub = await fetch(srvsBase + '/api/recommend', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ need: MARKER + ' 商场中庭要迎宾机器人', lang: 'zh' }),
  });
  const publicBody = await pub.json();
  check('公开 HTTP 独立于调试缓存，仍 200 且四段式完整，零外发',
    pub.status === 200 && ['robot', 'scene', 'deploy', 'delivery'].every(k => publicBody[k]) && ups.recommend === before);
  /* 图片代理计数：一次真实请求 + 一次缓存命中 */
  const img1 = await fetch(srvsBase + '/media/main/storage/ok.png?obs=1');
  const img2 = await fetch(srvsBase + '/media/main/storage/ok.png?obs=1');
  check('代理两次请求都 200', img1.status === 200 && img2.status === 200, img1.status + '/' + img2.status);
  const h2 = await (await fetch(srvsBase + '/api/admin/products/status', { headers: { cookie } })).json();
  const m = (h2.health || {}).media || {};
  check('公开本地计数独立，未误报降级', h2.health.ai.total === 2 && h2.health.ai.degraded === 1 && h2.health.ai.providers.local === 2);
  check('media 计数：requests≥2 / upstream=1 / cacheHits≥1 / bytes>0',
    m.requests >= 2 && m.upstream === 1 && m.cacheHits >= 1 && m.bytes > 0,
    JSON.stringify({ r: m.requests, u: m.upstream, c: m.cacheHits, b: m.bytes }));

  check('日志含 provider/degraded/耗时，但没有用户原文',
    out.indexOf('[recommend] provider=local') >= 0 && out.indexOf('degraded=1') >= 0 && out.indexOf(MARKER) < 0,
    out.indexOf(MARKER) >= 0 ? '日志里出现了 need 原文' : '');
  check('日志不含主库 token', out.indexOf('tok-should-never-log') < 0);
}

/* ── 3. 仓库里不该出现真实 token 形态 ── */
check('仓库无 sk-/pat_ 形态的真实 token', (function () {
  const bad = [];
  const skip = new Set(['node_modules', '.git', 'data', '_scaffold-backup', '.shots', 'dist']);
  function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      if (skip.has(name)) continue;
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) { if (name.charAt(0) !== '.') walk(p); continue; }
      if (st.size > 512 * 1024) continue;
      if (!/\.(js|mjs|json|md|yml|yaml|example|txt)$/.test(name)) continue;
      const text = fs.readFileSync(p, 'utf8');
      if (/(^|[^A-Za-z0-9])sk-[A-Za-z0-9]{20,}/.test(text) || /(^|[^A-Za-z0-9])pat_[A-Za-z0-9]{20,}/.test(text)) bad.push(path.relative(ROOT, p));
    }
  }
  walk(ROOT);
  return bad.length === 0;
})());

try { child.kill(); } catch (e) { /* ignore */ }
UP.close();
await sleep(120);

const bad = results.filter((r) => !r.ok);
console.log('\n' + (bad.length ? '✗ ' + bad.length + '/' + results.length + ' 项未通过' : '✓ observability-gate 全部 ' + results.length + ' 项通过'));
process.exit(bad.length ? 1 : 0);
