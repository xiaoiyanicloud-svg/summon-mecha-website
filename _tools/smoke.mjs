#!/usr/bin/env node
/* smoke.mjs — 一键全站冒烟测试（T6）
   用法：先 node server/index.js 起服务（默认 8788），然后 node _tools/smoke.mjs [baseUrl]
   检查 12 项：页面可达 ×5、API ×4、安全头、子站脚本、后台鉴权。全部通过 exit 0。 */
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:8788';
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail: detail || '' });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}

async function j(path, opt) {
  const r = await fetch(BASE + path, opt);
  let body = null;
  try { body = await r.json(); } catch (e) { /* html */ }
  return { status: r.status, body, headers: r.headers };
}

console.log('SMOKE → ' + BASE);

/* 1. 页面可达 */
for (const p of ['/', '/en/', '/ja/', '/trust.html', '/privacy.html']) {
  const r = await fetch(BASE + p);
  check('页面 ' + p, r.status === 200 && (await r.text()).length > 5000, 'HTTP ' + r.status);
}

/* 2. 安全头与缓存版本 */
{
  const r = await fetch(BASE + '/');
  const h = await r.text();
  check('HSTS 头', r.headers.get('strict-transport-security') !== null);
  check('CSP 头', (r.headers.get('content-security-policy') || '').includes("script-src 'self'"));
  check('版本参数齐全', !/\?v=undefined|\?v=$/.test(h));
  check('无 localhost 硬编码', !h.includes('localhost:8788/assets'));
}

/* 3. API：健康 / 公开配置 / 方案 */
{
  const h = await j('/api/health');
  check('/api/health', h.status === 200 && h.body.ok === true);
  const st = await j('/api/settings');
  check('/api/settings', st.status === 200 && typeof st.body.settings === 'object');
  const sol = await j('/api/content/solutions');
  check('/api/content/solutions', sol.status === 200 && sol.body.solutions.length >= 1, sol.body.solutions.length + ' 张卡');
  const rec = await j('/api/recommend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ need: '商场开业', lang: 'zh' }) });
  check('/api/recommend', rec.status === 200 && rec.body.robot && rec.body.ref, rec.body.source);
}

/* 4. 线索提交 → 后台可见 */
{
  const email = 'smoke-' + Date.now() + '@test.cn';
  const c = await j('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '冒烟测试', email, message: 'smoke', elapsedMs: 9000, source: 'smoke' }) });
  check('/api/contact 提交', c.status === 202, c.body.id);
  const login = await j('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: process.env.ADMIN_PASSWORD || 'summon2026' }) });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  check('后台登录', login.status === 200 && cookie);
  const leads = await j('/api/admin/leads?range=today', { headers: { cookie } });
  check('线索入库', leads.body.leads.some((l) => l.email === email), 'total=' + leads.body.total);
  check('未登录被拒', (await j('/api/admin/summary')).status === 401);
  const bad = await j('/api/admin/settings', { method: 'PUT', headers: { cookie, 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body: JSON.stringify({ settings: { x: 1 } }) });
  check('跨源写被拒(403)', bad.status === 403);
}

/* 结果 */
const failed = results.filter((r) => !r.ok);
console.log('—'.repeat(40));
console.log(failed.length === 0 ? '✅ 全部 ' + results.length + ' 项通过' : '❌ ' + failed.length + '/' + results.length + ' 项失败');
process.exit(failed.length ? 1 : 0);
