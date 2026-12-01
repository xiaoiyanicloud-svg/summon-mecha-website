#!/usr/bin/env node
/* bench-compare.mjs — 改前 / 改后同一台机器上的对照基准
   ─────────────────────────────────────────────────────────────
   用途：把"这轮加固到底改变了什么"量化成可进投委会底稿的表，而不是形容词。
   做法：对两个代码树（旧 commit 的导出、当前工作树）用同一份数据生成器、
   同一台机器、同样并发，逐项测量：

     · /api/health 单发 p50 / 20 并发 p95
     · 重复提交（去重路径）p50 与每次的磁盘写入量
     · 提交后第一次 /api/health（缓存失效代价）
     · 首条提交（含 fsync）p50
     · 登录 p50 / 8 并发登录期间 health 最大值
     · 冷启动到首个 200、快照恢复 RTO（150k 条）
     · 进程 RSS

   用法：
     node _tools/bench-compare.mjs --before <旧代码根目录> --after <新代码根目录>
   输出：stdout 的 JSON（机器可读）+ 人读摘要。
   注意：两边都写临时数据目录，不碰 server/data。
*/
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const argOf = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const BEFORE = argOf('--before', '');
const AFTER = argOf('--after', '');
if (!BEFORE || !AFTER) {
  console.error('用法：node _tools/bench-compare.mjs --before <旧代码根> --after <新代码根>');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-bench-'));
const pct = (xs, q) => { const s = xs.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const median = (xs) => pct(xs, 0.5);

function lead(i, email) {
  return JSON.stringify({
    id: 'LD-' + i, receivedAt: new Date().toISOString(),
    name: 'N' + i, email: email || ('e' + i + '@x.cn'), company: 'C', message: 'm', kind: 'client', lang: 'zh',
  });
}

function makeData(n) {
  const d = fs.mkdtempSync(path.join(BASE, 'data-'));
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(lead(i));
  fs.writeFileSync(path.join(d, 'leads.jsonl'), lines.join('\n') + '\n');
  return d;
}

function scryptJson(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  return JSON.stringify({ algo: 'scrypt', salt, hash, updatedAt: new Date().toISOString() }, null, 2);
}

async function start(root, dataDir, port, env) {
  const t0 = process.hrtime.bigint();
  const srv = spawn(process.execPath, [path.join(root, 'server', 'index.js')], {
    cwd: root,
    env: Object.assign({}, process.env, {
      PORT: String(port), DATA_DIR: dataDir, ADMIN_PASSWORD: '', CONTACT_RATE_MAX: '100000',
      ADMIN_LOGIN_RATE_MAX: '100000', ADMIN_LOGIN_GLOBAL_MAX: '100000',
      RECOMMEND_RATE_MAX: '100000', CONTACT_GLOBAL_MAX: '100000',
    }, env || {}),
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  srv.stderr.on('data', (d) => { err += d.toString(); });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 200; i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) return { srv, base, bootMs: Number(process.hrtime.bigint() - t0) / 1e6 };
    } catch (e) { /* not up */ }
    await sleep(100);
  }
  srv.kill();
  throw new Error('启动失败 ' + root + '：' + err.slice(0, 300));
}

async function timed(url, init) {
  const t = process.hrtime.bigint();
  const r = await fetch(url, init);
  await r.text();
  return { ms: Number(process.hrtime.bigint() - t) / 1e6, status: r.status };
}

const postContact = (base, email, i) => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'B' + i, email, company: 'C', message: 'm', kind: 'client', lang: 'zh', elapsedMs: 3000 }),
});

async function measureAt(root, n, port) {
  const d = makeData(n);
  const ctx = await start(root, d, port);
  const out = { n, bootMs: ctx.bootMs };
  try {
    /* 预热 */
    for (let i = 0; i < 5; i++) await timed(ctx.base + '/api/health');

    /* health 单发 */
    const hs = [];
    for (let i = 0; i < 30; i++) hs.push((await timed(ctx.base + '/api/health')).ms);
    out.healthP50 = median(hs);
    out.healthP95 = pct(hs, 0.95);
    out.rss = (await (await fetch(ctx.base + '/api/health')).json()).memory;

    /* health 20 并发 */
    const tConc = process.hrtime.bigint();
    const batch = [];
    for (let round = 0; round < 3; round++) {
      batch.push(Promise.all(Array.from({ length: 20 }, () => timed(ctx.base + '/api/health'))));
    }
    const conc = await Promise.all(batch);
    out.health20TotalMs = Number(process.hrtime.bigint() - tConc) / 1e6;
    out.health20P95 = pct(conc.flat().map((x) => x.ms), 0.95);

    /* 首页 TTFB */
    const home = [];
    for (let i = 0; i < 10; i++) home.push((await timed(ctx.base + '/')).ms);
    out.homeP50 = median(home);

    /* 重复提交：同一邮箱打 3 次（第 1 次新建，后 2 次走去重） */
    const file = path.join(d, 'leads.jsonl');
    const sizeBefore = fs.statSync(file).size;
    await timed(ctx.base + '/api/contact', postContact(ctx.base, 'dup@x.cn', 0));
    const dup = [];
    for (let i = 0; i < 3; i++) dup.push((await timed(ctx.base + '/api/contact', postContact(ctx.base, 'dup@x.cn', i))).ms);
    const sizeAfter = fs.statSync(file).size;
    out.duplicateP50 = median(dup);
    out.duplicateMax = Math.max.apply(null, dup);
    out.writeBytesPerDup = n <= 2000 ? (sizeAfter - sizeBefore) : (sizeAfter - sizeBefore);
    out.fileBytes = sizeAfter;

    /* 提交后第一次 health（缓存失效代价） */
    out.healthAfterWriteMs = (await timed(ctx.base + '/api/health')).ms;

    /* 首条提交（新邮箱，含 fsync） */
    const first = [];
    for (let i = 0; i < 10; i++) first.push((await timed(ctx.base + '/api/contact', postContact(ctx.base, 'new' + i + '@x.cn', i))).ms);
    out.firstSubmitP50 = median(first);
  } finally {
    ctx.srv.kill();
    await sleep(150);
    fs.rmSync(d, { recursive: true, force: true });
  }
  return out;
}

async function measureAuth(root, port) {
  const d = makeData(200);
  fs.writeFileSync(path.join(d, 'admin.json'), scryptJson('BenchPass-123'));
  const ctx = await start(root, d, port);
  const out = {};
  try {
    const one = [];
    for (let i = 0; i < 5; i++) one.push((await timed(ctx.base + '/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'BenchPass-123' }),
    })).ms);
    out.loginP50 = median(one);

    const logins = [];
    for (let i = 0; i < 8; i++) {
      logins.push(timed(ctx.base + '/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'BenchPass-123' }),
      }));
    }
    const hs = [];
    for (let i = 0; i < 12; i++) { hs.push((await timed(ctx.base + '/api/health')).ms); await sleep(5); }
    await Promise.all(logins);
    out.healthMaxDuringLogins = Math.max.apply(null, hs);
  } finally {
    ctx.srv.kill();
    await sleep(150);
    fs.rmSync(d, { recursive: true, force: true });
  }
  return out;
}

/* 快照恢复 RTO：150k 条 → 生成快照 → 把快照当数据目录启动 → 首个 200 */
async function measureRto(root, port) {
  const d = makeData(150000);
  const snapDir = path.join(d, 'backup', 'snap-test');
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, ['-e',
    "const s=require('./server/store.js');s.snapshotData();",
  ], { cwd: root, env: Object.assign({}, process.env, { DATA_DIR: d }), stdio: 'pipe' });

  const snaps = fs.readdirSync(path.join(d, 'backup')).filter((x) => x.startsWith('snap-'));
  const restore = fs.mkdtempSync(path.join(BASE, 'restore-'));
  snaps.forEach((name) => {
    fs.cpSync(path.join(d, 'backup', name), restore, { recursive: true });
  });
  const ctx = await start(root, restore, port);
  const rtoMs = ctx.bootMs;
  ctx.srv.kill();
  await sleep(150);
  fs.rmSync(d, { recursive: true, force: true });
  fs.rmSync(restore, { recursive: true, force: true });
  return { rtoMs, snapshotFiles: snaps.length };
}

const result = { before: { root: BEFORE }, after: { root: AFTER } };

try {
  for (const [label, root, port] of [['before', BEFORE, 8850], ['after', AFTER, 8851]]) {
    for (const n of [2000, 20000, 150000]) {
      const r = await measureAt(root, n, port);
      result[label]['n' + n] = r;
      console.log(label + ' N=' + n + ' health p50=' + r.healthP50.toFixed(1) + 'ms dup=' + r.duplicateP50.toFixed(1) + 'ms');
    }
    result[label].auth = await measureAuth(root, port + 10);
    result[label].rto = await measureRto(root, port + 20);
    console.log(label + ' auth p50=' + result[label].auth.loginP50.toFixed(1) + 'ms rto=' + result[label].rto.rtoMs.toFixed(0) + 'ms');
  }
  console.log(JSON.stringify(result, null, 2));
} catch (e) {
  console.error('基准失败：' + e.message);
  process.exitCode = 1;
} finally {
  fs.rmSync(BASE, { recursive: true, force: true });
}
