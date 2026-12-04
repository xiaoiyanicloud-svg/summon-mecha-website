#!/usr/bin/env node
/* _tools/products-overlay-runtime-gate.mjs — PRODUCTS_OVERLAY 运行时门禁
   - 开关关：base/overrides 存在也被忽略，导出仍是旧 products.json
   - 开关开：effective catalog = base + overrides；hidden 不出现
   - 开关开但 base 缺失：回落旧 products.json，不报错
   - 开关开且 base 损坏：静态页 200、推荐 500（不静默降级）
   - 同进程改 overrides 后无需重启即生效
   全程不联网、不接触 main。 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'server', 'index.js');
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools', 'products.sample.json'), 'utf8'));
const FIXTURE = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools', 'fixtures', 'main-catalog.valid.json'), 'utf8'));
const results = [];
let seq = 0;

function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}
function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'sm-overlay-rt-')); }
function nextPort() { seq += 1; return 8990 + (process.pid % 80) + (seq % 10); }
function envFor(dir, port, overlay) {
  return Object.assign({}, process.env, {
    DATA_DIR: dir, PORT: String(port), ADMIN_PASSWORD: 'p2rt-gate-pass',
    NODE_ENV: 'development', LLM_API_KEY: '', LEADS_FSYNC: '0', PRODUCTS_OVERLAY: overlay ? '1' : '0',
  });
}

function req(port, method, pathname, body, cookie) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = {};
    if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(data); }
    if (cookie) headers.Cookie = cookie;
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers, timeout: 5000 }, (res) => {
      let out = '';
      res.on('data', (d) => { out += d; });
      res.on('end', () => {
        const setCookie = res.headers['set-cookie'] || [];
        resolve({ status: res.statusCode, body: out, cookie: setCookie.map((c) => c.split(';')[0]).join('; ') });
      });
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message, cookie: '' }));
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, body: 'timeout', cookie: '' }); });
    if (data) r.write(data);
    r.end();
  });
}

function waitHealth(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    (function poll() {
      const r = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 500 }, (res) => {
        let b = ''; res.on('data', (d) => { b += d; });
        res.on('end', () => { if (res.statusCode === 200 && /"ok"\s*:\s*true/.test(b)) return resolve(true); retry(); });
      });
      r.on('error', retry);
      r.on('timeout', () => { r.destroy(); retry(); });
      function retry() { if (Date.now() >= deadline) return resolve(false); setTimeout(poll, 200); }
    })();
  });
}

async function exportProducts(port) {
  const login = await req(port, 'POST', '/api/admin/login', { password: 'p2rt-gate-pass' });
  if (login.status !== 200) return { error: 'login ' + login.status };
  const dump = await req(port, 'GET', '/api/admin/export', null, login.cookie);
  if (dump.status !== 200) return { error: 'export ' + dump.status + ' ' + String(dump.body).slice(0, 160) };
  const body = JSON.parse(dump.body);
  return { products: body.products, base: body.productsBase, overrides: body.productsOverrides };
}

async function withServer(name, overlay, setup, fn) {
  const dir = tempDir();
  const port = nextPort();
  setup(dir);
  const child = spawn(process.execPath, [SERVER], { cwd: ROOT, env: envFor(dir, port, overlay), stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });
  const alive = await waitHealth(port, 10000);
  let out = null;
  try { out = alive ? await fn(port, dir) : { error: 'not alive' }; }
  catch (e) { out = { error: e.message }; }
  check(name, !out.error, out.error ? out.error + ' logs=' + logs.trim().slice(-200) : (out.detail || ''));
  if (child.exitCode === null) child.kill();
  await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); setTimeout(resolve, 1000); });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

/* base 必须是官网 schema（经 product-source 规范化后落盘）：
   契约 fixture 本身没有 id，直接写会触发 base 校验失败——这正是适配层存在的意义。 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { normalizeCatalog } = require(path.join(ROOT, 'server', 'product-source.js'));
const BASE = normalizeCatalog(FIXTURE).catalog;
function baseFile() { return { version: BASE.version, updatedAt: BASE.updatedAt, source: 'main', products: BASE.products }; }
function overridesFile() {
  return { version: 'ov-1', items: { 'sku-reception': { visible: false, name: { zh: '官网改名' } } }, siteOnly: [] };
}

await withServer('开关关：base/overrides 被忽略，仍导出旧 products.json', false, (dir) => {
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(SAMPLE));
  fs.writeFileSync(path.join(dir, 'products.base.json'), JSON.stringify(baseFile()));
  fs.writeFileSync(path.join(dir, 'products.overrides.json'), JSON.stringify(overridesFile()));
}, async (port) => {
  const e = await exportProducts(port);
  if (e.error) return e;
  const ok = e.products && e.products.products.length === 3 && e.products.products[0].id === 'P-reception'
    && e.base && e.base.products.length === 2 && e.overrides && e.overrides.items['sku-reception'];
  return ok ? { detail: 'legacy 3 条；base/overrides 仍随包导出' } : { error: 'products=' + JSON.stringify(e.products).slice(0, 120) };
});

await withServer('开关开：effective = base + overrides，hidden 不出现', true, (dir) => {
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(SAMPLE));
  fs.writeFileSync(path.join(dir, 'products.base.json'), JSON.stringify(baseFile()));
  fs.writeFileSync(path.join(dir, 'products.overrides.json'), JSON.stringify(overridesFile()));
}, async (port) => {
  const e = await exportProducts(port);
  if (e.error) return e;
  const names = e.products.products.map((p) => p.id);
  const ok = e.products.source === 'main' && names.length === 1 && names[0] === 'P-sku-hotel'
    && e.base.products[0].id === 'P-sku-reception';
  const rec = await req(port, 'POST', '/api/recommend', { need: '酒店接待', lang: 'zh' });
  return ok && rec.status === 200 ? { detail: 'visible=' + names.join(',') + ' recommend=' + rec.status } : { error: 'names=' + names.join(',') + ' source=' + e.products.source + ' rec=' + rec.status };
});

await withServer('开关开但 base 缺失：回落旧 products.json', true, (dir) => {
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(SAMPLE));
}, async (port) => {
  const e = await exportProducts(port);
  if (e.error) return e;
  const ok = e.products && e.products.products.length === 3 && e.products.products[0].id === 'P-reception' && e.base === undefined;
  return ok ? { detail: 'legacy 3 条，无 base 字段' } : { error: JSON.stringify(e.products).slice(0, 120) };
});

await withServer('开关开且 base 损坏：推荐 500、静态页 200、不静默降级', true, (dir) => {
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(SAMPLE));
  fs.writeFileSync(path.join(dir, 'products.base.json'), '{"products":[');
}, async (port) => {
  const page = await req(port, 'GET', '/');
  const rec = await req(port, 'POST', '/api/recommend', { need: '商场', lang: 'zh' });
  const ok = page.status === 200 && rec.status === 500;
  return ok ? { detail: 'page=' + page.status + ' recommend=' + rec.status } : { error: 'page=' + page.status + ' rec=' + rec.status };
});

await withServer('开关开：改 overrides 后无需重启即生效', true, (dir) => {
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(SAMPLE));
  fs.writeFileSync(path.join(dir, 'products.base.json'), JSON.stringify(baseFile()));
  fs.writeFileSync(path.join(dir, 'products.overrides.json'), JSON.stringify(overridesFile()));
}, async (port, dir) => {
  const before = await exportProducts(port);
  if (before.error) return before;
  fs.writeFileSync(path.join(dir, 'products.overrides.json'), JSON.stringify({ version: 'ov-2', items: {}, siteOnly: [] }));
  const after = await exportProducts(port);
  if (after.error) return after;
  const ok = before.products.products.length === 1 && after.products.products.length === 2
    && after.products.version.indexOf('ov-2') > 0;
  return ok ? { detail: '1 → 2 条，version 含 ov-2' } : { error: 'before=' + before.products.products.length + ' after=' + after.products.products.length + ' v=' + after.products.version };
});

await withServer('开关开：overrides 损坏时按空覆盖处理并告警', true, (dir) => {
  fs.writeFileSync(path.join(dir, 'products.base.json'), JSON.stringify(baseFile()));
  fs.writeFileSync(path.join(dir, 'products.overrides.json'), '{bad json');
}, async (port) => {
  const e = await exportProducts(port);
  const ok = !e.error && e.products.products.length === 2 && e.overrides === undefined;
  return ok ? { detail: '2 条 base 原样，损坏的 overrides 不随包导出' } : { error: e.error || ('n=' + e.products.products.length) };
});

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 覆盖层运行时门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 覆盖层运行时门禁通过（' + results.length + ' 项）');
