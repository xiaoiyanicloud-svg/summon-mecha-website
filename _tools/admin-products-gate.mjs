#!/usr/bin/env node
/* _tools/admin-products-gate.mjs — 后台商品库域路由回归
   在临时 DATA_DIR 上真登录、真写：鉴权 / dry-run 不落盘 / apply 落盘 /
   overrides 白名单 / fixture 名白名单 / 回滚 / 导出随包 / apply 闸门 / 审计。
   不联网、不接触 main。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(dataDir, port, extraEnv) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port), DATA_DIR: dataDir, ADMIN_PASSWORD: 'apg-pass-1', NODE_ENV: 'development',
      LLM_API_KEY: '', LEADS_FSYNC: '0', PRODUCTS_OVERLAY: '1',
    }, extraEnv || {}),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch('http://127.0.0.1:' + port + '/api/health'); if (r.ok) return { child, log: () => log }; }
    catch (e) { /* 还没起 */ }
    await sleep(100);
  }
  return { child, log: () => log, dead: true };
}
function stop(s) {
  if (s && s.child && s.child.exitCode === null) s.child.kill();
}
async function req(base, p, method, body, cookie) {
  const r = await fetch(base + p, {
    method: method || 'GET',
    headers: Object.assign({ 'Content-Type': 'application/json' }, cookie ? { cookie } : {}),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch (e) { /* noop */ }
  return { status: r.status, body: data, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-apg-1-'));
const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-apg-2-'));
const port1 = 9020 + (process.pid % 60);
const port2 = port1 + 1;
const B1 = 'http://127.0.0.1:' + port1;
const B2 = 'http://127.0.0.1:' + port2;
let s1 = null; let s2 = null;
try {
  /* ── 实例 1：开启 apply 闸门 ── */
  s1 = await startServer(dir1, port1, { PRODUCTS_SYNC_ALLOW_APPLY: '1' });
  check('实例 1 启动', !s1.dead, s1.dead ? s1.log().slice(-160) : '');

  let r = await req(B1, '/api/admin/products');
  check('未登录 GET products → 401', r.status === 401, 'HTTP ' + r.status);
  const login = await req(B1, '/api/admin/login', 'POST', { password: 'apg-pass-1' });
  const ck = login.cookie;
  check('登录', login.status === 200 && !!ck, 'HTTP ' + login.status);

  r = await req(B1, '/api/admin/products', 'GET', undefined, ck);
  check('初始：overlay 模式、无 base、不报错', r.status === 200 && r.body.mode === 'overlay' && r.body.base === null && r.body.loadError === null,
    'HTTP ' + r.status + ' ' + JSON.stringify(r.body && { mode: r.body.mode, base: r.body.base }));

  r = await req(B1, '/api/admin/products/status', 'GET', undefined, ck);
  check('status：allowApply=true、httpConfigured=false、3 个 fixture', r.status === 200 && r.body.allowApply === true
    && r.body.httpConfigured === false && r.body.fixtures.length === 3, JSON.stringify(r.body && r.body.fixtures));

  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: true, fixture: 'valid' }, ck);
  check('dry-run：200、written=false、base 不落盘', r.status === 200 && r.body.ok && r.body.written === false
    && !fs.existsSync(path.join(dir1, 'products.base.json')), 'HTTP ' + r.status + ' ' + JSON.stringify(r.body && { ok: r.body.ok, written: r.body.written, count: r.body.count }));

  r = await req(B1, '/api/admin/products/sync', 'POST', { fixture: 'valid' }, ck);
  check('body 省略 dryRun 时默认 dry-run', r.status === 200 && r.body.dryRun === true && !fs.existsSync(path.join(dir1, 'products.base.json')),
    'HTTP ' + r.status + ' dryRun=' + (r.body && r.body.dryRun));

  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: false, fixture: 'valid' }, ck);
  check('apply：200、written=true、base 2 条', r.status === 200 && r.body.written === true
    && JSON.parse(fs.readFileSync(path.join(dir1, 'products.base.json'), 'utf8')).products.length === 2,
    'HTTP ' + r.status + ' ' + JSON.stringify(r.body && { version: r.body.version, diff: r.body.diff }));

  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: false, fixture: 'partial' }, ck);
  check('partial：合法 1 条写入、2 条隔离、diff 报移除', r.status === 200 && r.body.count === 1 && r.body.quarantined === 2 && r.body.diff.removed === 1,
    JSON.stringify(r.body && { count: r.body.count, quarantined: r.body.quarantined, diff: r.body.diff }));
  check('partial：返回隔离占比与隔离 SKU 清单', r.body.quarantineRate === 66.7
    && Array.isArray(r.body.quarantineSkus) && r.body.quarantineSkus.length === 2,
    'rate=' + (r.body && r.body.quarantineRate) + ' skus=' + JSON.stringify(r.body && r.body.quarantineSkus));

  r = await req(B1, '/api/admin/products/status', 'GET', undefined, ck);
  check('status：隔离与占比进 health.catalog（后台据此亮警）', r.status === 200
    && r.body.status.quarantined === 2 && r.body.status.quarantineRate === 66.7
    && r.body.health.catalog.quarantined === 2 && r.body.health.catalog.quarantineRate === 66.7,
    'status=' + JSON.stringify(r.body && r.body.status && { q: r.body.status.quarantined, rate: r.body.status.quarantineRate })
    + ' health=' + JSON.stringify(r.body && r.body.health && r.body.health.catalog && { q: r.body.health.catalog.quarantined, rate: r.body.health.catalog.quarantineRate }));

  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: false, fixture: 'empty' }, ck);
  check('空源：422 EMPTY_SOURCE、base 不变', r.status === 422 && r.body.code === 'EMPTY_SOURCE'
    && JSON.parse(fs.readFileSync(path.join(dir1, 'products.base.json'), 'utf8')).products.length === 1,
    'HTTP ' + r.status + ' ' + (r.body && r.body.code));

  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: false, fixture: '../etc/passwd' }, ck);
  check('fixture 名越界 → 400', r.status === 400, 'HTTP ' + r.status);
  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: false, source: 'http' }, ck);
  check('未配置 MAIN_CATALOG_URL 时 http 源 → 400', r.status === 400, 'HTTP ' + r.status);

  r = await req(B1, '/api/admin/products', 'GET', undefined, ck);
  check('GET products：base 1 条、无覆盖', r.status === 200 && r.body.base.count === 1 && r.body.products.length === 1 && r.body.products[0].overridden === false,
    JSON.stringify(r.body && r.body.base));

  r = await req(B1, '/api/admin/products/sync', 'POST', { dryRun: false, fixture: 'valid' }, ck);
  check('回到 valid：产生 1 份历史', r.status === 200 && !!r.body.history, 'history=' + (r.body && r.body.history));

  r = await req(B1, '/api/admin/products/overrides', 'PUT', { overrides: { items: { 'sku-reception': { visible: false, name: { zh: '官网改名' } } }, siteOnly: [] } }, ck);
  check('PUT overrides：200、items=1', r.status === 200 && r.body.ok === true && r.body.items === 1, 'HTTP ' + r.status + ' ' + JSON.stringify(r.body));

  r = await req(B1, '/api/admin/products', 'GET', undefined, ck);
  check('GET products：被覆盖标记 + visible=false', r.status === 200 && r.body.products[0].overridden === true && r.body.products[0].visible === false,
    JSON.stringify(r.body && r.body.products[0] && { overridden: r.body.products[0].overridden, visible: r.body.products[0].visible }));

  r = await req(B1, '/api/admin/products/overrides', 'PUT', { overrides: { items: { 'sku-reception': { internalCost: 1 } } } }, ck);
  check('overrides 非白名单字段 → 400', r.status === 400 && /internalCost/.test(String(r.body && r.body.error)), 'HTTP ' + r.status);
  r = await req(B1, '/api/admin/products/overrides', 'PUT', { overrides: { items: [] } }, ck);
  check('overrides items 非对象 → 400', r.status === 400, 'HTTP ' + r.status);
  r = await req(B1, '/api/admin/products/overrides', 'PUT', { overrides: { items: { 'ghost-sku': { qty: '×1' } } } }, ck);
  check('孤儿覆盖：200 且报告 orphan', r.status === 200 && r.body.orphans.includes('ghost-sku'), JSON.stringify(r.body && r.body.orphans));

  /* 导出随包 */
  const dump = await req(B1, '/api/admin/export', 'GET', undefined, ck);
  check('导出包含 productsBase/productsOverrides', dump.status === 200 && dump.body.productsBase && dump.body.productsBase.products.length === 2
    && dump.body.productsOverrides && dump.body.productsOverrides.items['ghost-sku'], 'HTTP ' + dump.status);

  /* 回滚 */
  r = await req(B1, '/api/admin/products/status', 'GET', undefined, ck);
  const hist = (r.body && r.body.history) || [];
  check('status.history 至少 1 份', hist.length >= 1, 'n=' + hist.length);
  r = await req(B1, '/api/admin/products/rollback', 'POST', { name: '../x.json' }, ck);
  check('rollback 非法名 → 400', r.status === 400, 'HTTP ' + r.status);
  r = await req(B1, '/api/admin/products/rollback', 'POST', { name: 'base-does-not-exist.json' }, ck);
  check('rollback 不存在 → 400', r.status === 400, 'HTTP ' + r.status);
  if (hist.length) {
    const before = fs.readFileSync(path.join(dir1, 'products.base.json'), 'utf8');
    r = await req(B1, '/api/admin/products/rollback', 'POST', { name: hist[0].name }, ck);
    const after = fs.readFileSync(path.join(dir1, 'products.base.json'), 'utf8');
    check('rollback 成功且 base 内容变化', r.status === 200 && r.body.ok && before !== after, 'HTTP ' + r.status + ' ' + JSON.stringify(r.body));
  }

  /* 导入往返：overrides/base 可被导入覆盖 */
  const imported = await req(B1, '/api/admin/import', 'POST', {
    productsBase: { version: 'imported', products: dump.body.productsBase.products },
    productsOverrides: { version: 'imp-ov', items: {}, siteOnly: [] },
  }, ck);
  check('导入 productsBase/productsOverrides → 200', imported.status === 200 && imported.body.counts.productsBase === 2 && imported.body.counts.productsOverrides === 0,
    'HTTP ' + imported.status + ' ' + JSON.stringify(imported.body && imported.body.counts));
  r = await req(B1, '/api/admin/products', 'GET', undefined, ck);
  check('导入后 base 版本=imported、覆盖清空', r.status === 200 && r.body.base.version === 'imported' && r.body.overrides.count === 0,
    JSON.stringify(r.body && r.body.base));

  const log = fs.existsSync(path.join(dir1, 'admin-log.jsonl')) ? fs.readFileSync(path.join(dir1, 'admin-log.jsonl'), 'utf8') : '';
  check('审计日志记录 products.* 写操作', /products\.sync\.apply/.test(log) && /products\.overrides\.save/.test(log) && /products\.rollback/.test(log));

  /* ── 实例 2：闸门关闭 ── */
  s2 = await startServer(dir2, port2, {});
  const l2 = await req(B2, '/api/admin/login', 'POST', { password: 'apg-pass-1' });
  r = await req(B2, '/api/admin/products/sync', 'POST', { dryRun: false, fixture: 'valid' }, l2.cookie);
  check('闸门关：apply → 403、不落盘', r.status === 403 && !fs.existsSync(path.join(dir2, 'products.base.json')), 'HTTP ' + r.status);
  r = await req(B2, '/api/admin/products/sync', 'POST', { dryRun: true, fixture: 'valid' }, l2.cookie);
  check('闸门关：dry-run 仍可用', r.status === 200 && r.body.ok, 'HTTP ' + r.status);
  r = await req(B2, '/api/admin/products/rollback', 'POST', { name: 'base-x.json' }, l2.cookie);
  check('闸门关：rollback → 403', r.status === 403, 'HTTP ' + r.status);
  r = await req(B2, '/api/admin/products', 'GET', undefined, l2.cookie);
  check('闸门关：GET products 正常（无 base）', r.status === 200 && r.body.base === null, 'HTTP ' + r.status);
} catch (e) {
  check('门禁执行未抛异常', false, e.message);
} finally {
  stop(s1); stop(s2);
  await sleep(300);
  try { fs.rmSync(dir1, { recursive: true, force: true }); } catch (e) { /* noop */ }
  try { fs.rmSync(dir2, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

const failed = results.filter((x) => !x.ok);
if (failed.length) {
  console.error('✗ 后台商品库路由门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 后台商品库路由门禁通过（' + results.length + ' 项）');
