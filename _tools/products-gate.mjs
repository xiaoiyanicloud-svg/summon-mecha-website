#!/usr/bin/env node
/* _tools/products-gate.mjs — 手工 products.json 的启动门禁
   - 缺失 / null / {products:[]}：允许启动，视为无商品库
   - JSON 损坏 / schema 不符：拒绝启动，不能静默降级
   - 完整样例：启动并实际请求 /api/recommend，证明商品库被加载 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = path.join(ROOT, 'server', 'index.js');
const SAMPLE = fs.readFileSync(path.join(ROOT, '_tools', 'products.sample.json'), 'utf8');
const results = [];
let seq = 0;

function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sm-products-gate-'));
}

function envFor(dir, port) {
  return Object.assign({}, process.env, {
    DATA_DIR: dir,
    PORT: String(port),
    ADMIN_PASSWORD: 'p21-gate-pass',
    NODE_ENV: 'development',
    LLM_API_KEY: '',
    LEADS_FSYNC: '0',
  });
}

function nextPort() {
  seq += 1;
  return 8970 + (process.pid % 100) + (seq % 20);
}

function runCacheRegression() {
  const dir = tempDir();
  const script = `
const fs = require('fs');
const path = require('path');
const p = require(process.env.PRODUCTS_MODULE);
const file = path.join(process.env.DATA_DIR, 'products.json');
const sample = JSON.parse(fs.readFileSync(process.env.SAMPLE_FILE, 'utf8'));
fs.writeFileSync(file, JSON.stringify(sample));
fs.utimesSync(file, 1700000000, 1700000000);
const first = p.load().products[0].name.zh;
const v1 = p.version();
const st = fs.statSync(file);
const changed = JSON.parse(JSON.stringify(sample));
changed.products[0].name.zh = changed.products[0].name.zh.replace('迎', '欢');
fs.writeFileSync(file, JSON.stringify(changed));
fs.utimesSync(file, 1700000000, 1700000000);
setTimeout(function () {
  const second = p.load().products[0].name.zh;
  const v2 = p.version();
  const after = fs.statSync(file);
  console.log(JSON.stringify({ first: first, second: second, expected: changed.products[0].name.zh, v1: v1, v2: v2,
    mtimeSame: after.mtimeMs === st.mtimeMs, sizeSame: after.size === st.size }));
}, 30);
`;
  const r = spawnSync(process.execPath, ['-e', script], {
    cwd: ROOT,
    env: Object.assign(envFor(dir, nextPort()), {
      PRODUCTS_MODULE: path.join(ROOT, 'server', 'products.js'),
      SAMPLE_FILE: path.join(ROOT, '_tools', 'products.sample.json'),
    }),
    encoding: 'utf8',
    timeout: 5000,
  });
  let parsed = null;
  try { parsed = JSON.parse(String(r.stdout || '').trim().split(/\r?\n/).pop()); } catch (e) { /* noop */ }
  check('同 mtime / 同 size 替换仍能刷新缓存',
    r.status === 0 && parsed && parsed.mtimeSame && parsed.sizeSame && parsed.first !== parsed.second &&
      parsed.second === parsed.expected && parsed.v1 !== parsed.v2,
    'status=' + r.status + ' parsed=' + JSON.stringify(parsed) + ' stderr=' + String(r.stderr || '').trim().slice(-120));
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

function runInvalid(name, content, pattern) {
  return (async () => {
    const dir = tempDir();
    const port = nextPort();
    fs.writeFileSync(path.join(dir, 'products.json'), content);
    const child = spawn(process.execPath, [SERVER], { cwd: ROOT, env: envFor(dir, port), stdio: ['ignore', 'pipe', 'pipe'] });
    let logs = '';
    child.stdout.on('data', (d) => { logs += d; });
    child.stderr.on('data', (d) => { logs += d; });
    const alive = await waitHealth(port, 10000);
    const page = alive ? await getPage(port, '/') : { status: 0, body: '' };
    const rec = alive ? await postRecommend(port) : { status: 0, body: '' };
    check(name, alive && page.status === 200 && rec.status === 500 && pattern.test(logs) && /商品库无效/.test(logs),
      'alive=' + alive + ' page=' + page.status + ' recommend=' + rec.status + ' logs=' + logs.trim().slice(-180));
    if (child.exitCode === null) child.kill();
    await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); setTimeout(resolve, 1000); });
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
  })();
}

function getPage(port, pathname) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname, timeout: 5000 }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: body }));
    });
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}

function waitHealth(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    (function poll() {
      const req = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 500 }, (res) => {
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => {
          if (res.statusCode === 200 && /"ok"\s*:\s*true/.test(body)) return resolve(true);
          retry();
        });
      });
      req.on('error', retry);
      req.on('timeout', () => { req.destroy(); retry(); });
      function retry() {
        if (Date.now() >= deadline) return resolve(false);
        setTimeout(poll, 200);
      }
    })();
  });
}

function postRecommend(port) {
  return new Promise((resolve) => {
    const body = JSON.stringify({ need: '商场开业', lang: 'zh' });
    const req = http.request({
      host: '127.0.0.1', port, path: '/api/recommend', method: 'POST', timeout: 5000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      let out = '';
      res.on('data', (d) => { out += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: out }));
    });
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
    req.end(body);
  });
}

async function runValid(name, setup, checkRecommend) {
  const dir = tempDir();
  const port = nextPort();
  if (setup) setup(dir);
  const child = spawn(process.execPath, [SERVER], { cwd: ROOT, env: envFor(dir, port), stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });
  const alive = await waitHealth(port, 10000);
  let rec = null;
  if (alive && checkRecommend) rec = await postRecommend(port);
  const ok = alive && (!checkRecommend || (rec.status === 200 && /"robot"/.test(rec.body) && /"ref"/.test(rec.body)));
  check(name, ok, 'alive=' + alive + (rec ? ' recommend=' + rec.status : '') + ' logs=' + logs.trim().slice(-160));
  if (child.exitCode === null) child.kill();
  await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); setTimeout(resolve, 1000); });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

async function runRuntimeInvalid(name) {
  const dir = tempDir();
  const port = nextPort();
  fs.writeFileSync(path.join(dir, 'products.json'), SAMPLE);
  const child = spawn(process.execPath, [SERVER], { cwd: ROOT, env: envFor(dir, port), stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });
  const alive = await waitHealth(port, 10000);
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ products: [{ id: 'P-bad', name: { zh: '坏', en: '', ja: '悪' } }] }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  const rec = alive ? await postRecommend(port) : { status: 0, body: '' };
  check(name, alive && rec.status === 500 && /products\.json/.test(logs),
    'alive=' + alive + ' recommend=' + rec.status + ' logs=' + logs.trim().slice(-180));
  if (child.exitCode === null) child.kill();
  await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); setTimeout(resolve, 1000); });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

runCacheRegression();
await runInvalid('JSON 损坏：静态页 200、推荐 500', '{"products":[', /products\.json JSON 损坏/);
await runInvalid('字段不完整：静态页 200、推荐 500', JSON.stringify({ products: [{ id: 'P-bad', name: { zh: '坏', en: '', ja: '悪' } }] }), /products\.json 字段无效.*name\.en/);
await runInvalid('文件超过 4MB：静态页 200、推荐 500', 'x'.repeat(4 * 1024 * 1024 + 1), /products\.json 超过 4MB/);
await runValid('null 允许启动', (dir) => fs.writeFileSync(path.join(dir, 'products.json'), 'null'));
await runValid('空数组允许启动', (dir) => fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ products: [] })));
await runValid('文件缺失允许启动', null);
await runRuntimeInvalid('运行中变坏返回 500 而不是静默丢库');
await runValid('完整样例启动并可推荐', (dir) => fs.writeFileSync(path.join(dir, 'products.json'), SAMPLE), true);

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 商品库启动门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 商品库启动门禁通过（' + results.length + ' 项）');
