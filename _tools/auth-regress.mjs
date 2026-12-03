#!/usr/bin/env node
/* auth-regress.mjs — 认证与限流的回归（HTTP 层，临时实例，不碰真实数据）
   ─────────────────────────────────────────────────────────────
   覆盖：
   1. 存量 sha256 口令：登录成功就地升级为 scrypt；失败不写盘
   2. 旧档 scrypt（无参数、N=16384）：按旧参数验，成功后升到 N=32768
   3. admin.json 被写坏：env 口令能登进来，并就地自愈
   4. XFF 取值语义：只认"我们代理追加的最右段"，伪造最左段不再换 IP
   5. IPv6 /64 聚合：同段换地址不产生新桶
   6. 双桶限流：每 IP 桶 + 全局桶；全局打满时回环地址仍可登录（恢复通道）
   7. 联系表单双桶：换 IP 刷表单会在全局桶被截断
   8. scrypt 异步：并发登录期间事件循环不被占死（health 仍快）
   9. reset-admin.mjs：离线重置后新口令可登录、旧口令失效

   用法：node _tools/auth-regress.mjs
   退出码非 0 = 有断言失败（CI 门禁）。
*/
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-auth-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? '  [' + detail + ']' : ''));
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');

async function start({ setup, env }) {
  const data = fs.mkdtempSync(path.join(BASE, 'inst-'));
  if (setup) setup(data);
  const port = 8810 + Math.floor(Math.random() * 80);
  const srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port), DATA_DIR: data, ADMIN_PASSWORD: '',
    }, env || {}),
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  srv.stderr.on('data', (d) => { stderr += d.toString(); });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base + '/api/health')).ok) return { base, data, srv, stderr: () => stderr }; } catch (e) { /* not up */ }
    await sleep(120);
  }
  srv.kill();
  throw new Error('server 没有起来：' + stderr.slice(0, 300));
}

async function stop(ctx) {
  ctx.srv.kill();
  await sleep(120);
  try { fs.rmSync(ctx.data, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

function login(base, password, headers) {
  return fetch(base + '/api/admin/login', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify({ password }),
  }).then(async (r) => ({
    status: r.status,
    body: await r.text(),
    cookie: (r.headers.get('set-cookie') || '').split(';')[0],
  }));
}

/* 认证现状只对已登录后台开放；/api/health 不再暴露 auth。 */
async function adminAuth(base, loginResult) {
  const r = await fetch(base + '/api/admin/auth', {
    headers: { cookie: (loginResult && loginResult.cookie) || '' },
  });
  return r.json();
}

function contact(base, headers, i) {
  return fetch(base + '/api/contact', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify({ name: 'N' + i, email: 'u' + i + '@x.cn', company: 'C', message: 'm', kind: 'client', lang: 'zh', elapsedMs: 3000 }),
  }).then((r) => r.status);
}

const adminFile = (data) => path.join(data, 'admin.json');
const readAdmin = (data) => JSON.parse(fs.readFileSync(adminFile(data), 'utf8'));

/* ── 1. 存量 sha256 → scrypt 就地升级 ── */
async function testLegacyUpgrade() {
  console.log('1) 存量 sha256 登录即升级');
  const pw = 'LegacyPass-123';
  const salt = 'deadbeefdeadbeef';
  const ctx = await start({
    setup(d) {
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'admin.json'), JSON.stringify({ salt, passwordHash: sha256(pw + salt) }, null, 2));
    },
  });
  try {
    const before = readAdmin(ctx.data);
    const bad = await login(ctx.base, 'wrong-pass');
    check('错误口令被拒（403）', bad.status === 403, 'status=' + bad.status);
    check('失败不会写盘（仍是旧格式）', !readAdmin(ctx.data).algo, 'algo=' + readAdmin(ctx.data).algo);

    const good = await login(ctx.base, pw);
    check('旧格式口令可以登录（200）', good.status === 200, 'status=' + good.status);
    const after = readAdmin(ctx.data);
    check('登录成功后自动升级为 scrypt', after.algo === 'scrypt' && !!after.hash, 'algo=' + after.algo);
    check('旧哈希字段已消失', !after.passwordHash);
    check('升级前后盐不同（确实换了随机盐）', after.salt !== before.salt);

    const again = await login(ctx.base, pw);
    check('升级后同一口令仍可登录（scrypt 校验）', again.status === 200, 'status=' + again.status);
    const h = await adminAuth(ctx.base, again);
    check('登录后 /api/admin/auth 的 algo=scrypt', h.algo === 'scrypt', JSON.stringify(h));
  } finally { await stop(ctx); }
}

/* ── 1b. 旧档 scrypt（只有 salt/hash，没有 N/r/p）→ 登录即升到 N=32768 ── */
async function testScryptParamUpgrade() {
  console.log('1b) 旧档 scrypt 参数升级');
  const pw = 'OldScrypt-123';
  const salt = crypto.randomBytes(16).toString('hex');
  /* 旧实现固定 N=16384、且 admin.json 不存参数 */
  const legacyHash = crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  const ctx = await start({
    setup(d) {
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'admin.json'), JSON.stringify({ algo: 'scrypt', salt, hash: legacyHash }, null, 2));
    },
  });
  try {
    const bad = await login(ctx.base, 'wrong-pass');
    check('旧档 scrypt：错误口令被拒', bad.status === 403, 'status=' + bad.status);

    const t0 = Date.now();
    const good = await login(ctx.base, pw);
    const ms = Date.now() - t0;
    check('旧档 scrypt：正确口令可登录（按旧 N 验，不按新 N）', good.status === 200, 'status=' + good.status + ' ' + ms + 'ms');

    const after = readAdmin(ctx.data);
    check('登录后就地升级到 N=32768', after.algo === 'scrypt' && after.N === 32768 && after.r === 8 && after.p === 1,
      'N=' + after.N + ' r=' + after.r + ' p=' + after.p);
    check('升级换新盐（不是复用旧哈希）', after.salt !== salt && after.hash !== legacyHash);

    const again = await login(ctx.base, pw);
    check('升级后同一口令仍可登录（新参数校验）', again.status === 200, 'status=' + again.status);
    const h = await adminAuth(ctx.base, again);
    check('/api/admin/auth 暴露当前 scrypt N', h.algo === 'scrypt' && h.n === 32768, JSON.stringify(h));
  } finally { await stop(ctx); }
}

/* ── 2. admin.json 损坏 → env 登录并自愈 ── */
async function testCorruptHeal() {
  console.log('2) admin.json 损坏时用 env 口令自愈');
  const ctx = await start({
    setup(d) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'admin.json'), '{"algo":"scrypt", broken'); },
    env: { ADMIN_PASSWORD: 'EnvPass-12345' },
  });
  try {
    const r = await login(ctx.base, 'EnvPass-12345');
    check('损坏文件存在时 env 口令仍可登录（200）', r.status === 200, 'status=' + r.status);
    const j = readAdmin(ctx.data);
    check('登录后 admin.json 被重写为 scrypt', j.algo === 'scrypt' && !!j.hash, 'algo=' + j.algo);
    const r2 = await login(ctx.base, 'EnvPass-12345');
    check('重写后同口令仍可登录（不再依赖 env 修复路径）', r2.status === 200, 'status=' + r2.status);
    const bad = await login(ctx.base, 'nope-nope-nope');
    check('错误口令仍被拒', bad.status === 403, 'status=' + bad.status);
  } finally { await stop(ctx); }
}

/* ── 3. XFF 只认最右段 ── */
async function testXff() {
  console.log('3) X-Forwarded-For 取值语义');
  const ctx = await start({
    env: { TRUST_PROXY: '1', ADMIN_PASSWORD: 'XffPass-12345', ADMIN_LOGIN_RATE_MAX: '3', ADMIN_LOGIN_GLOBAL_MAX: '1000' },
  });
  try {
    let blocked = 0;
    for (let i = 0; i < 3; i++) {
      const r = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '1.1.1.' + i + ', 9.9.9.9' });
      if (r.status === 403) blocked++;
    }
    check('前 3 次（同一最右段）被当成同一 IP 计', blocked === 3, blocked + '/3');
    const fourth = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '2.2.2.2, 9.9.9.9' });
    check('换最左段不换 IP：第 4 次即 429', fourth.status === 429, 'status=' + fourth.status);

    const statuses = [];
    for (let i = 0; i < 3; i++) {
      const r = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '1.1.1.1, 8.8.8.' + (i + 1) });
      statuses.push(r.status);
    }
    check('换最右段 = 换 IP：3 次都进到口令校验（403）', statuses.every((s) => s === 403), statuses.join(','));
  } finally { await stop(ctx); }
}

/* ── 3b. IPv6 /64 聚合：一个 /64 里换地址不能换出新桶 ── */
async function testIpv6Prefix() {
  console.log('3b) IPv6 /64 聚合');
  const ctx = await start({
    env: { TRUST_PROXY: '1', ADMIN_LOGIN_RATE_MAX: '3', ADMIN_LOGIN_GLOBAL_MAX: '1000' },
  });
  try {
    const codes = [];
    for (let i = 0; i < 3; i++) {
      codes.push((await login(ctx.base, 'wrong', { 'X-Forwarded-For': '2001:db8:aa:bb::' + (i + 1) })).status);
    }
    check('同 /64 前 3 次都进到校验（403）', codes.every((s) => s === 403), codes.join(','));

    const fourth = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '2001:db8:aa:bb::9' });
    check('同 /64 换地址第 4 次被桶拦截（429）', fourth.status === 429, 'status=' + fourth.status);

    const other = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '2001:db8:aa:cc::1' });
    check('不同 /64 仍是独立新桶（403）', other.status === 403, 'status=' + other.status);

    const mapped = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '::ffff:9.9.9.9' });
    check('IPv4-mapped 地址按 IPv4 计桶（403）', mapped.status === 403, 'status=' + mapped.status);
  } finally { await stop(ctx); }
}

/* ── 4. 全局桶 + 回环恢复通道 ── */
async function testGlobalLogin() {
  console.log('4) 登录全局桶与回环恢复');
  const ctx = await start({
    env: { TRUST_PROXY: '1', ADMIN_PASSWORD: 'GlobalPass-123', ADMIN_LOGIN_RATE_MAX: '100', ADMIN_LOGIN_GLOBAL_MAX: '5' },
  });
  try {
    const codes = [];
    for (let i = 0; i < 5; i++) {
      const r = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '7.7.7.' + (i + 1) });
      codes.push(r.status);
    }
    check('5 个不同 IP 的前 5 次都进到校验（403）', codes.every((s) => s === 403), codes.join(','));
    const sixth = await login(ctx.base, 'wrong', { 'X-Forwarded-For': '7.7.7.6' });
    check('第 6 个新 IP 被全局桶拦截（429）', sixth.status === 429, 'status=' + sixth.status);

    const local = await login(ctx.base, 'GlobalPass-123');   // 不带 XFF，socket=回环
    check('全局打满后，回环地址仍能用正确口令登录（恢复通道）', local.status === 200, 'status=' + local.status);
  } finally { await stop(ctx); }
}

/* ── 5. 联系表单双桶 ── */
async function testContactBuckets() {
  console.log('5) 联系表单：每 IP + 全局');
  const ctx = await start({
    env: { TRUST_PROXY: '1', CONTACT_RATE_MAX: '3', CONTACT_GLOBAL_MAX: '6', RECOMMEND_RATE_MAX: '999' },
  });
  try {
    const a = [];
    for (let i = 0; i < 3; i++) a.push(await contact(ctx.base, { 'X-Forwarded-For': '3.3.3.3' }, i));
    check('IP A 前 3 次受理（202）', a.every((s) => s === 202), a.join(','));
    const a4 = await contact(ctx.base, { 'X-Forwarded-For': '3.3.3.3' }, 9);
    check('IP A 第 4 次被每 IP 桶拦截（429）', a4 === 429, 'status=' + a4);

    const b = [];
    for (let i = 0; i < 3; i++) b.push(await contact(ctx.base, { 'X-Forwarded-For': '4.4.4.4' }, 10 + i));
    check('换 IP 仍可提交，直到全局桶到顶', b.every((s) => s === 202), b.join(','));
    const c = await contact(ctx.base, { 'X-Forwarded-For': '5.5.5.5' }, 20);
    check('全新 IP 也被全局桶拦截（429）—— 换 IP 刷表单失效', c === 429, 'status=' + c);
  } finally { await stop(ctx); }
}

/* ── 6. scrypt 异步：并发登录不占死事件循环 ── */
async function testNonBlocking() {
  console.log('6) scrypt 异步（并发登录期间 health 仍快）');
  const pw = 'AsyncPass-12345';
  const ctx = await start({
    setup(d) {
      const salt = 'aabbccdd';
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'admin.json'), JSON.stringify({ salt, passwordHash: sha256(pw + salt) }));
    },
    env: { ADMIN_LOGIN_RATE_MAX: '100', ADMIN_LOGIN_GLOBAL_MAX: '1000' },
  });
  try {
    await login(ctx.base, pw);   // 先升级成 scrypt，后面测的才是 scrypt 路径
    const t0 = Date.now();
    const logins = [];
    for (let i = 0; i < 8; i++) logins.push(login(ctx.base, 'wrong-' + i));
    const healths = [];
    for (let i = 0; i < 10; i++) {
      const t = process.hrtime.bigint();
      const r = await fetch(ctx.base + '/api/health');
      await r.text();
      healths.push(Number(process.hrtime.bigint() - t) / 1e6);
      await sleep(10);
    }
    await Promise.all(logins);
    const wall = Date.now() - t0;
    const maxHealth = Math.max.apply(null, healths);
    console.log('   8 个并发登录总耗时 ' + wall + 'ms；期间 health 最大 ' + maxHealth.toFixed(1) + 'ms');
    check('并发登录期间 health 不被阻塞（max < 400ms）', maxHealth < 400, maxHealth.toFixed(1) + 'ms');
  } finally { await stop(ctx); }
}

/* ── 8. Cloudflare 模式：只认 CF-Connecting-IP，XFF 里的伪造段无效 ── */
async function testCfHeader() {
  console.log('7) TRUST_PROXY_HEADER=cf（Cloudflare 场景）');
  const ctx = await start({
    env: {
      TRUST_PROXY: '1', TRUST_PROXY_HEADER: 'cf', ADMIN_PASSWORD: 'CfPass-12345',
      ADMIN_LOGIN_RATE_MAX: '3', ADMIN_LOGIN_GLOBAL_MAX: '1000',
    },
  });
  try {
    const codes = [];
    for (let i = 0; i < 3; i++) {
      const r = await login(ctx.base, 'wrong', { 'CF-Connecting-IP': '9.9.9.9', 'X-Forwarded-For': '1.1.1.' + i + ', 2.2.2.2' });
      codes.push(r.status);
    }
    check('CF 头固定时，XFF 怎么变都算同一个 IP', codes.every((s) => s === 403), codes.join(','));
    const fourth = await login(ctx.base, 'wrong', { 'CF-Connecting-IP': '9.9.9.9', 'X-Forwarded-For': '8.8.8.8' });
    check('第 4 次被每 IP 桶拦截（429）', fourth.status === 429, 'status=' + fourth.status);
    const fresh = await login(ctx.base, 'wrong', { 'CF-Connecting-IP': '9.9.9.10', 'X-Forwarded-For': '1.1.1.1' });
    check('换 CF 头 = 换 IP（进到口令校验 403）', fresh.status === 403, 'status=' + fresh.status);
  } finally { await stop(ctx); }
}

/* ── 7. reset-admin 离线重置 ── */
async function testResetTool() {
  console.log('8) reset-admin.mjs 离线重置');
  const { execFileSync } = await import('node:child_process');
  const data = fs.mkdtempSync(path.join(BASE, 'reset-'));
  execFileSync(process.execPath, [path.join(ROOT, '_tools', 'reset-admin.mjs'), '--password', 'ResetPass-123'], {
    env: Object.assign({}, process.env, { DATA_DIR: data }), stdio: 'pipe',
  });
  const j = JSON.parse(fs.readFileSync(path.join(data, 'admin.json'), 'utf8'));
  check('工具写出 scrypt 格式', j.algo === 'scrypt' && !!j.hash, 'algo=' + j.algo);
  check('工具写入的参数与 auth 当前档一致（N=32768）', j.N === 32768 && j.r === 8 && j.p === 1, 'N=' + j.N + ' r=' + j.r + ' p=' + j.p);

  const ctx = await start({ setup(d) { fs.copyFileSync(path.join(data, 'admin.json'), path.join(d, 'admin.json')); } });
  try {
    const ok = await login(ctx.base, 'ResetPass-123');
    check('重置后的新口令可登录（200）', ok.status === 200, 'status=' + ok.status);
    const old = await login(ctx.base, 'summon2026');
    check('默认口令不再可用（403）', old.status === 403, 'status=' + old.status);
  } finally { await stop(ctx); fs.rmSync(data, { recursive: true, force: true }); }
}

try {
  await testLegacyUpgrade();
  await testScryptParamUpgrade();
  await testCorruptHeal();
  await testXff();
  await testIpv6Prefix();
  await testGlobalLogin();
  await testContactBuckets();
  await testNonBlocking();
  await testCfHeader();
  await testResetTool();
} catch (e) {
  console.error('❌ 用例执行失败：' + e.message);
  results.push({ name: 'run', pass: false, detail: e.message });
}

const failed = results.filter((r) => !r.pass);
console.log('—'.repeat(52));
console.log((failed.length ? '❌ ' : '✅ ') + (results.length - failed.length) + '/' + results.length + ' 条断言通过');
fs.rmSync(BASE, { recursive: true, force: true });
process.exit(failed.length ? 1 : 0);
