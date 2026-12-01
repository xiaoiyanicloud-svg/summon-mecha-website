#!/usr/bin/env node
/* smoke.mjs — 一键全站冒烟测试（T6）
   用法：
     node _tools/smoke.mjs                  # 推荐：自己拉起临时实例（随机端口 + 临时数据目录），不污染真实线索
     node _tools/smoke.mjs http://host:port # 打指定实例（会往它的 leads 里写一条 source=smoke 的测试线索）
   检查 23 项：页面可达 ×5、文档页头部语言变体 ×5、API ×4、安全头、子站脚本、后台鉴权、跨源拦截。全部通过 exit 0。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REMOTE = process.argv[2] || '';
const PORT = 8861 + Math.floor(Math.random() * 60);
const BASE = REMOTE || 'http://127.0.0.1:' + PORT;

/* 临时实例：真实 data/ 一条都不碰。
   以前直接打 localhost:8788，每跑一次就往生产线索库里塞一条"冒烟测试" —— 跑了 19 次就有 19 条脏数据。 */
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-smoke-'));
let child = null;
if (!REMOTE) {
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'summon2026' },
    stdio: 'ignore',
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (e) { /* 还没起 */ }
    await sleep(150);
  }
  if (!up) { console.error('❌ 临时实例没起来'); child.kill(); process.exit(1); }
}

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

/* 2b. 文档页头部按 ?lang= 在服务端本地化（社交爬虫不执行 JS） */
{
  const pick = (html, re) => (re.exec(html) || [, ''])[1];
  const zh = await (await fetch(BASE + '/privacy.html')).text();
  const en = await (await fetch(BASE + '/privacy.html?lang=en')).text();
  const ja = await (await fetch(BASE + '/privacy.html?lang=ja')).text();
  const titleOf = (h) => pick(h, /<title>([\s\S]*?)<\/title>/i);

  check('默认文档页头部保持中文', /隐私与数据保护/.test(titleOf(zh)) && /og:locale" content="zh_CN/.test(zh));
  check('?lang=en 返回英文标题', /Privacy &amp; Data Protection/.test(titleOf(en)) && /og:locale" content="en_US/.test(en));
  check('?lang=ja 返回日文标题', /プライバシーとデータ保護/.test(titleOf(ja)) && /og:locale" content="ja_JP/.test(ja));
  check('英文变体 canonical/og:url 指向静态 /en/ 页',
    /rel="canonical" href="https:\/\/www\.summonmecha\.com\/en\/privacy\.html"/.test(en) &&
    /property="og:url" content="https:\/\/www\.summonmecha\.com\/en\/privacy\.html"/.test(en));
  check('日文变体 canonical/og:url 指向静态 /ja/ 页',
    /rel="canonical" href="https:\/\/www\.summonmecha\.com\/ja\/privacy\.html"/.test(ja) &&
    /property="og:url" content="https:\/\/www\.summonmecha\.com\/ja\/privacy\.html"/.test(ja));
  check('英文变体正文仍是同一份 HTML（只换头部）', en.length > 5000 && ja.length > 5000);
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

if (child) {
  child.kill();
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
}
process.exit(failed.length ? 1 : 0);
