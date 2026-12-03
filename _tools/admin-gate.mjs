#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   admin-gate.mjs — 后台口令的生产边界
   ─────────────────────────────────────────────────────────────
   验证：
     production + 无 ADMIN_PASSWORD + 无 admin.json → 启动失败
     production + ADMIN_PASSWORD → 启动成功，health 不暴露口令来源
     production + 合法 admin.json → 启动成功（env 不是唯一来源）
     production + 损坏 admin.json + 无 env → 启动失败（不能回落到默认口令）
     development + 无任何口令 → 启动成功，生成一次性随机口令；固定默认口令不可登录
     development + 登录 → HTML 资源带 ?v=、版本化缓存 immutable、裸 URL no-store
   ═══════════════════════════════════════════════════════════ */
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, detail) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? '  [' + detail + ']' : ''));
  if (!cond) fail.push(name);
}
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'sm-admin-gate-')); }
function envFor(dir, extra) {
  return Object.assign({}, process.env, {
    NODE_ENV: 'production', DATA_DIR: dir, ADMIN_PASSWORD: '',
    PORT: String(8920 + Math.floor(Math.random() * 60)),
  }, extra || {});
}
function runFail(env, dir) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, env, encoding: 'utf8', timeout: 5000,
  });
  return { status: r.status, stderr: String(r.stderr || ''), dir };
}
async function startOk(env, dir) {
  const port = env.PORT;
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, env, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/api/health');
      if (r.ok) return { child, health: await r.json(), stderr: () => stderr };
    } catch (e) { /* not up */ }
    await sleep(120);
  }
  child.kill();
  throw new Error('server 没有起来：' + stderr.slice(0, 300));
}
function cleanup(dir, child) {
  if (child) { try { child.kill(); } catch (e) { /* noop */ } }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
}
function validAdminFile(dir) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync('AdminFilePass-12345', salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  fs.writeFileSync(path.join(dir, 'admin.json'), JSON.stringify({
    algo: 'scrypt', salt, hash, N: 16384, r: 8, p: 1, updatedAt: new Date().toISOString(),
  }));
}

const dir1 = tmp();
const f1 = runFail(envFor(dir1), dir1);
check('production 无 env 无 admin.json：启动失败', f1.status === 1, 'exit=' + f1.status);
check('失败原因明确指向后台口令', /生产模式未配置后台口令/.test(f1.stderr), f1.stderr.split('\n')[0]);
cleanup(dir1);

const dir2 = tmp();
let ctx2 = null;
try {
  const env = envFor(dir2, { ADMIN_PASSWORD: 'ProdEnvPass-12345' });
  ctx2 = await startOk(env, dir2);
  check('production 有 ADMIN_PASSWORD：启动成功', ctx2.health.ok === true);
  check('公网 health 不暴露 auth 字段', !('auth' in ctx2.health), JSON.stringify(ctx2.health.auth || null));
  const login = await fetch('http://127.0.0.1:' + env.PORT + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'ProdEnvPass-12345' }),
  });
  check('production env 口令可登录', login.status === 200, 'status=' + login.status);
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  const a = await fetch('http://127.0.0.1:' + env.PORT + '/api/admin/auth', { headers: { cookie } });
  const aj = await a.json();
  check('登录后 /api/admin/auth 显示 source=env', a.status === 200 && aj.source === 'env', JSON.stringify(aj));
} finally { cleanup(dir2, ctx2 && ctx2.child); }

const dir3 = tmp();
let ctx3 = null;
try {
  validAdminFile(dir3);
  const env = envFor(dir3);
  ctx3 = await startOk(env, dir3);
  check('production 有合法 admin.json：启动成功', ctx3.health.ok === true);
  const login = await fetch('http://127.0.0.1:' + env.PORT + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'AdminFilePass-12345' }),
  });
  check('production admin.json 口令可登录', login.status === 200, 'status=' + login.status);
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  const a = await fetch('http://127.0.0.1:' + env.PORT + '/api/admin/auth', { headers: { cookie } });
  const aj = await a.json();
  check('登录后 /api/admin/auth 显示 source=file / algo=scrypt',
    a.status === 200 && aj.source === 'file' && aj.algo === 'scrypt', JSON.stringify(aj));
} finally { cleanup(dir3, ctx3 && ctx3.child); }

const dir4 = tmp();
try {
  fs.writeFileSync(path.join(dir4, 'admin.json'), '{"algo":"scrypt", broken');
  const f4 = runFail(envFor(dir4), dir4);
  check('production 损坏 admin.json 且无 env：启动失败', f4.status === 1, 'exit=' + f4.status);
  check('损坏文件也不会回落到默认口令', /生产模式未配置后台口令/.test(f4.stderr), f4.stderr.split('\n')[0]);
} finally { cleanup(dir4); }

const dir5 = tmp();
let ctx5 = null;
try {
  const env = envFor(dir5, { NODE_ENV: 'development' });
  ctx5 = await startOk(env, dir5);
  const generated = (/一次性初始后台口令：(\S+)/.exec(ctx5.stderr()) || [])[1] || '';
  check('development 无口令：启动成功并生成一次性口令', ctx5.health.ok === true && !!generated,
    generated ? ('len=' + generated.length) : ctx5.stderr().slice(0, 200));
  check('公网 health 不暴露 auth 字段', !('auth' in ctx5.health), JSON.stringify(ctx5.health.auth || null));
  const bad = await fetch('http://127.0.0.1:' + env.PORT + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'summon2026' }),
  });
  check('development 固定默认口令不再可用（403）', bad.status === 403, 'status=' + bad.status);
  const r = await fetch('http://127.0.0.1:' + env.PORT + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: generated }),
  });
  check('development 一次性口令可登录（200）', r.status === 200 && !!generated, 'status=' + r.status);
  const base = 'http://127.0.0.1:' + env.PORT;
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  const authRes = await fetch(base + '/api/admin/auth', { headers: { cookie } });
  const authJson = await authRes.json();
  check('development 一次性口令已落盘为 scrypt',
    authRes.status === 200 && authJson.source === 'file' && authJson.algo === 'scrypt',
    JSON.stringify(authJson));
  const loginRes = await fetch(base + '/admin/login');
  const loginHtml = await loginRes.text();
  const loginCsp = loginRes.headers.get('content-security-policy') || '';
  const loginCss = (loginHtml.match(/href="([^"]*app\.css[^"]*)"/) || [])[1];
  const loginJs = (loginHtml.match(/src="([^"]*login\.js[^"]*)"/) || [])[1];
  check('登录页 CSP 的 style-src 不含 unsafe-inline',
    /style-src 'self'(?:;|$)/.test(loginCsp) && !/style-src[^;]*unsafe-inline/.test(loginCsp), loginCsp.slice(0, 180));
  check('登录页 HTML 无内联 style 属性', !/\bstyle\s*=/.test(loginHtml), 'chars=' + loginHtml.length);
  check('登录页资源带内容版本',
    !!loginCss && /[?&]v=[a-f0-9]+/.test(loginCss) && !!loginJs && /[?&]v=[a-f0-9]+/.test(loginJs),
    (loginCss || '') + ' | ' + (loginJs || ''));
  if (loginCss) {
    const versionedCss = await fetch(base + loginCss);
    const cache = versionedCss.headers.get('cache-control') || '';
    check('版本化 CSS 可 immutable 缓存', versionedCss.status === 200 && /immutable/.test(cache), cache);
  }
  const rawCss = await fetch(base + '/admin/app.css');
  check('裸 CSS URL 不缓存', /no-store/.test(rawCss.headers.get('cache-control') || ''), rawCss.headers.get('cache-control') || '');
  const pre = await fetch(base + '/admin/app.js');
  check('未登录 /admin/app.js 被拒', pre.status === 401, 'status=' + pre.status);
  const css = await fetch(base + '/admin/app.css');
  check('未登录 /admin/app.css 仍可取',
    css.status === 200 && /text\/css/.test(css.headers.get('content-type') || ''),
    'status=' + css.status + ' type=' + css.headers.get('content-type'));
  const authed = await fetch(base + '/admin/app.js', { headers: { cookie } });
  const js = await authed.text();
  check('登录后 /admin/app.js 可取',
    authed.status === 200 && /javascript/.test(authed.headers.get('content-type') || '') &&
    js.includes("renderTab('dash')") && /assetUrl\('app-dash\.js'/.test(js) &&
    js.includes('import.meta.url') && js.length > 300,
    'status=' + authed.status + ' chars=' + js.length);
  const adminRes = await fetch(base + '/admin', { headers: { cookie } });
  const adminHtml = await adminRes.text();
  const consoleCsp = adminRes.headers.get('content-security-policy') || '';
  check('控制台 CSP 的 style-src 不含 unsafe-inline',
    /style-src 'self'(?:;|$)/.test(consoleCsp) && !/style-src[^;]*unsafe-inline/.test(consoleCsp), consoleCsp.slice(0, 180));
  check('控制台 HTML 带 app-core importmap',
    /type="importmap"/.test(adminHtml) && /\/admin\/app-core\.js\?v=[a-f0-9]+/.test(adminHtml),
    (adminHtml.match(/<script type="importmap"[^>]*>.*?<\/script>/) || [''])[0].slice(0, 160));
  const appUrl = (adminHtml.match(/src="([^"]*app\.js[^"]*)"/) || [])[1];
  check('控制台入口带内容版本', !!appUrl && /[?&]v=[a-f0-9]+/.test(appUrl), appUrl || '');
  if (appUrl) {
    const versionedApp = await fetch(base + appUrl, { headers: { cookie } });
    const cache = versionedApp.headers.get('cache-control') || '';
    check('版本化入口 private immutable 缓存',
      versionedApp.status === 200 && /private/.test(cache) && /immutable/.test(cache), cache);
  }
  const rawApp = await fetch(base + '/admin/app.js', { headers: { cookie } });
  check('裸入口 URL 不缓存', /no-store/.test(rawApp.headers.get('cache-control') || ''), rawApp.headers.get('cache-control') || '');
} finally { cleanup(dir5, ctx5 && ctx5.child); }

if (fail.length) {
  console.error('✗ 后台口令边界失败 ' + fail.length + ' 项');
  process.exitCode = 1;
} else {
  console.log('✅ 后台口令边界通过（production fail-closed / env / file / 损坏 / development 随机初始口令）');
}
