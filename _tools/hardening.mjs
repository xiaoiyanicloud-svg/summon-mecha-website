#!/usr/bin/env node
/* hardening.mjs — 服务端"打不崩"回归测试
   ─────────────────────────────────────────────────────────────
   用法：node _tools/hardening.mjs
   自己拉起一个独立实例（随机端口 + 临时 DATA_DIR，不污染真实线索），
   把已知能打挂进程的输入全部打一遍，再确认进程还活着。

   覆盖的回归点：
     1. /%00 空字节路径        → fs.stat 同步抛 TypeError（曾整进程退出）
     2. 畸形 Cookie sm_admin=%  → decodeURIComponent 抛 URIError（曾整进程退出）
     3. HTML 404 页的 CSP      → 曾用 default-src 'none'，页内 <style> 被拦成裸文本
     4. gzip 回退              → 曾在压缩失败时带着 gzip 头发明文
     5. 流错误                 → 读盘失败时 stream 'error' 无人接 → 进程退出
     6. HEAD / Range / 301 / 敏感文件拦截
   全部通过 exit 0。
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8891 + Math.floor(Math.random() * 60);
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-hardening-'));

/* 预置 1 万条线索（≈4MB）：
   一箭双雕 —— 既测 O(n) 读放大有没有回退，也让计数/去重缓存有真实规模可测。 */
const SEED = 10000;
{
  const lines = [];
  for (let i = 0; i < SEED; i++) {
    lines.push(JSON.stringify({
      id: 'LD-seed-' + i, receivedAt: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
      name: 'seed' + i, email: 'seed' + i + '@example.com', company: 'c', message: 'm',
      kind: 'client', lang: 'zh', status: 'new', spam: false, source: 'seed',
    }));
  }
  fs.writeFileSync(path.join(DATA_DIR, 'leads.jsonl'), lines.join('\n') + '\n');
}

/* 归档样本：后台列表/搜索必须能看见历史记录（修复前只读热文件，搜索永远命不中） */
{
  const arch = path.join(DATA_DIR, 'archive');
  fs.mkdirSync(arch, { recursive: true });
  const mk = (i, day) => JSON.stringify({
    id: 'LD-arch-' + i, receivedAt: '2026-01-0' + day + 'T00:00:00.000Z',
    name: 'ARCHIVED-甲-' + i, email: 'arch' + i + '@example.com', company: 'c',
    message: 'old', kind: 'client', lang: 'zh', status: 'new', spam: false,
  });
  fs.writeFileSync(path.join(arch, 'leads-2026-01-01T00-00-00.jsonl'), mk(1, 1) + '\n' + mk(2, 1) + '\n');
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}

const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: 'hardening-test-pw', TRUST_PROXY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
child.stdout.on('data', (d) => { serverLog += d; });
child.stderr.on('data', (d) => { serverLog += d; });
let exited = null;
child.on('exit', (code, sig) => { exited = { code, sig }; });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.ok) return true;
    } catch (e) { /* 还没起来 */ }
    await sleep(150);
  }
  return false;
}

function alive() { return exited === null; }

/* 用裸 socket 发畸形 URL —— fetch/undici 会自己把 %00 规范化掉，测不出真实行为 */
import net from 'node:net';
function rawRequest(rawPath, extraHeaders) {
  return new Promise((resolve) => {
    const sock = net.connect(PORT, '127.0.0.1', () => {
      sock.write('GET ' + rawPath + ' HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n'
        + (extraHeaders || '') + '\r\n');
    });
    let buf = '';
    sock.setTimeout(4000, () => { sock.destroy(); resolve(buf); });
    sock.on('data', (d) => { buf += d.toString('utf8'); });
    sock.on('close', () => resolve(buf));
    sock.on('error', () => resolve(buf));
  });
}

function statusOf(raw) {
  const m = /^HTTP\/1\.[01] (\d{3})/.exec(raw);
  return m ? parseInt(m[1], 10) : 0;
}

console.log('HARDENING → ' + BASE + '  (DATA_DIR=' + DATA_DIR + ')');

if (!(await waitUp())) {
  console.log('  ❌ 服务没起来，后面全部跳过\n' + serverLog);
  child.kill();
  process.exit(1);
}

/* 1. 空字节路径 */
{
  const r = await rawRequest('/%00');
  check('空字节路径不崩且被拒', statusOf(r) >= 400 && statusOf(r) < 500 && alive(), 'HTTP ' + statusOf(r));
}
/* 1b. 变体：编码过的 ..、超长路径、裸控制字符 */
{
  const cases = ['/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/assets/%00.png', '/' + 'a'.repeat(3000)];
  for (const c of cases) {
    const r = await rawRequest(c);
    check('异常路径存活：' + c.slice(0, 28) + (c.length > 28 ? '…' : ''), alive(), 'HTTP ' + statusOf(r));
  }
}

/* 2. 畸形 Cookie */
{
  const r = await rawRequest('/admin', 'Cookie: sm_admin=%\r\n');
  check('畸形 Cookie 不崩', statusOf(r) > 0 && alive(), 'HTTP ' + statusOf(r));
  const r2 = await rawRequest('/admin', 'Cookie: sm_admin=%E0%A4%A; other=%zz\r\n');
  check('多段畸形 Cookie 不崩', statusOf(r2) > 0 && alive(), 'HTTP ' + statusOf(r2));
}

/* 3. HTML 404 的 CSP 必须允许页内样式 */
{
  const r = await fetch(BASE + '/no-such-page-xyz', { headers: { Accept: 'text/html' } });
  const csp = r.headers.get('content-security-policy') || '';
  const body = await r.text();
  check('HTML 404 状态', r.status === 404, 'HTTP ' + r.status);
  check('HTML 404 的 CSP 不是 default-src none', !/default-src 'none'/.test(csp), csp.slice(0, 60));
  check('HTML 404 的 CSP 不含 unsafe-inline', !/style-src[^;]*'unsafe-inline'/.test(csp), csp.slice(0, 120));
  check('HTML 404 链接公共样式', /\/assets\/css\/site\.css\?v=[a-f0-9]{12}/.test(body) && body.includes('class="error-404"'));
  check('HTML 404 返回了完整页面', body.includes('<!DOCTYPE html>') && body.includes('返回首页'));

  const api = await fetch(BASE + '/api/nope');
  const apiCsp = api.headers.get('content-security-policy') || '';
  check('JSON 404 仍是收紧的 CSP', /default-src 'none'/.test(apiCsp));
}

/* 4. gzip 两种内容都要能正确解码 */
{
  const html = await fetch(BASE + '/', { headers: { 'Accept-Encoding': 'gzip' } });
  const text = await html.text();
  check('HTML gzip 解码正常', html.status === 200 && text.includes('<html') && text.length > 5000,
    'encoding=' + (html.headers.get('content-encoding') || 'none') + ' bytes=' + text.length);

  const css = await fetch(BASE + '/assets/css/base.css', { headers: { 'Accept-Encoding': 'gzip' } });
  const cssText = await css.text();
  check('CSS gzip 解码正常', css.status === 200 && cssText.includes('--wrap') && cssText.length > 1000,
    'encoding=' + (css.headers.get('content-encoding') || 'none'));

  const plain = await fetch(BASE + '/', { headers: { 'Accept-Encoding': 'identity' } });
  const plainText = await plain.text();
  check('无 gzip 客户端也正常', plain.status === 200 && plainText.includes('<html'));
}

/* 5. HEAD / Range */
{
  const h = await fetch(BASE + '/', { method: 'HEAD' });
  const hb = await h.text();
  check('HEAD / 返回 200 且无 body', h.status === 200 && hb.length === 0, 'body=' + hb.length);

  const r = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=0-99' } });
  const rb = Buffer.from(await r.arrayBuffer());
  check('视频 Range 返回 206 且长度正确', r.status === 206 && rb.length === 100,
    'HTTP ' + r.status + ' len=' + rb.length);

  const bad = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=999999999-' } });
  check('越界 Range 返回 416', bad.status === 416, 'HTTP ' + bad.status);

  /* 后缀 Range：bytes=-N 是"最后 N 字节"，不是"前 N 字节"（修复前的语义错误） */
  const hero = fs.readFileSync(path.join(ROOT, 'assets/video/hero.mp4'));
  const size = hero.length;
  const suf = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=-500' } });
  const sufBuf = Buffer.from(await suf.arrayBuffer());
  check('后缀 Range bytes=-500 返回最后 500 字节',
    suf.status === 206 && sufBuf.length === 500 &&
    suf.headers.get('content-range') === 'bytes ' + (size - 500) + '-' + (size - 1) + '/' + size &&
    sufBuf.equals(hero.subarray(size - 500)),
    'HTTP ' + suf.status + ' range=' + suf.headers.get('content-range') + ' len=' + sufBuf.length);

  const zero = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=-0' } });
  check('bytes=-0 返回 416（没有字节可给）', zero.status === 416, 'HTTP ' + zero.status);

  const rev = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=100-50' } });
  check('首尾倒置 Range 返回 416', rev.status === 416, 'HTTP ' + rev.status);

  const one = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=0-0' } });
  const oneBuf = Buffer.from(await one.arrayBuffer());
  check('bytes=0-0 只返回 1 字节', one.status === 206 && oneBuf.length === 1, 'len=' + oneBuf.length);

  const multi = await fetch(BASE + '/assets/video/hero.mp4', { headers: { Range: 'bytes=0-1,3-4' } });
  check('多段 Range 明确退回 200（不假装 206）', multi.status === 200, 'HTTP ' + multi.status);
}

/* 6. 敏感文件一律不可读；同时验证 allowlist 没有误伤公开文件 */
{
  const denied = [
    '/README.md', '/server/index.js', '/server/data/leads.jsonl', '/docker-compose.yml',
    '/.env.example', '/_tools/check.mjs', '/package.json', '/.github/workflows/ci.yml',
    '/启动本地预览.cmd', '/Dockerfile', '/BENCH-2026-12-01.md', '/assets/video/README.md',
  ];
  for (const p of denied) {
    const r = await fetch(BASE + p);
    check('拦截 ' + p, r.status === 404, 'HTTP ' + r.status);
  }
  const publicPaths = [
    '/', '/en/', '/ja/', '/trust.html', '/assets/css/site.css',
    '/assets/img/logo-mark.png', '/robots.txt', '/sitemap.xml', '/llms.txt', '/favicon.ico',
  ];
  for (const p of publicPaths) {
    const r = await fetch(BASE + p);
    check('公开可达 ' + p, r.status === 200, 'HTTP ' + r.status);
  }
  const traversal = await rawRequest('/assets/%2e%2e/server/index.js');
  check('拦截编码路径穿越（..）', statusOf(traversal) === 404, 'HTTP ' + statusOf(traversal));
  const backslash = await rawRequest('/assets/%5c..%5cserver%5cindex.js');
  check('拦截反斜杠路径穿越（\\）', statusOf(backslash) === 404, 'HTTP ' + statusOf(backslash));
}

/* 7. 301 带安全头 */
{
  const r = await fetch(BASE + '/en', { redirect: 'manual' });
  check('/en 301 到 /en/', r.status === 301 && r.headers.get('location') === '/en/' && !!r.headers.get('content-security-policy'),
    'HTTP ' + r.status + ' CSP=' + (r.headers.get('content-security-policy') ? 'yes' : 'no'));
}

/* 8. HTML 缓存必须按语言分开：同一 URL 换 Accept-Language，data-geo 要跟着变 */
{
  const want = { 'zh-CN,zh;q=0.9': 'zh', 'ja-JP,ja;q=0.9': 'ja', 'en-US,en;q=0.9': 'en' };
  for (const [al, lang] of Object.entries(want)) {
    const r = await fetch(BASE + '/', { headers: { 'Accept-Language': al } });
    const t = await r.text();
    check('语言变体缓存不串用：' + lang, r.status === 200 && t.includes('data-geo="' + lang + '"'),
      'data-geo 匹配=' + t.includes('data-geo="' + lang + '"'));
  }
}

/* 8b. 文档页头部语言变体：ETag 必须按语言区分，304 不能跨语言串 */
{
  /* 三次请求的 Accept-Language 必须完全一致：ETag 里还含 data-geo（地域变体），
     头不同则 ETag 本来就该不同，那样测的就不是"语言串用"了 */
  const H = { 'Accept-Language': 'zh-CN,zh;q=0.9' };
  const zh = await fetch(BASE + '/privacy.html', { headers: H });
  const zhText = await zh.text();
  const en = await fetch(BASE + '/privacy.html?lang=en', { headers: H });
  const enText = await en.text();
  const zhEtag = zh.headers.get('etag');
  const enEtag = en.headers.get('etag');

  check('文档页中文变体仍是中文', /<title>隐私与数据保护/.test(zhText), 'HTTP ' + zh.status);
  check('文档页 ?lang=en 忽略 Accept-Language 返回英文', /<title>Privacy &amp; Data Protection/.test(enText), 'HTTP ' + en.status);
  check('文档页中英变体 ETag 不同', !!zhEtag && !!enEtag && zhEtag !== enEtag, zhEtag + ' vs ' + enEtag);

  /* 拿着中文的 ETag 去要英文：必须 200 重新下发，不能 304（否则浏览器继续显示中文头） */
  const cross = await fetch(BASE + '/privacy.html?lang=en', { headers: Object.assign({ 'If-None-Match': zhEtag }, H) });
  check('跨语言 If-None-Match 不得命中 304', cross.status === 200, 'HTTP ' + cross.status);

  /* 同语言 ETag 必须正常命中 304 */
  const same = await fetch(BASE + '/privacy.html?lang=en', { headers: Object.assign({ 'If-None-Match': enEtag }, H) });
  check('同语言 If-None-Match 命中 304', same.status === 304, 'HTTP ' + same.status);
}

/* 9. 性能：1 万条线索下 /api/health 必须仍是 O(1)（曾 95ms/次，实测上限 20ms） */
{
  const t = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    await (await fetch(BASE + '/api/health')).arrayBuffer();
    t.push(performance.now() - t0);
  }
  t.sort((a, b) => a - b);
  const p50 = t[10];
  check('/api/health 在 ' + SEED + ' 条线索下 p50 < 20ms', p50 < 20, 'p50=' + p50.toFixed(2) + 'ms max=' + t[19].toFixed(2) + 'ms');

  const t0 = performance.now();
  await Promise.all(Array.from({ length: 20 }, () => fetch(BASE + '/api/health').then((r) => r.arrayBuffer())));
  const burst = performance.now() - t0;
  check('20 并发 /api/health < 300ms', burst < 300, burst.toFixed(0) + 'ms');
}

/* 10. 首页缓存后仍然正确且够快。
    不能用绝对毫秒做门槛：本机 fetch 打 loopback 有 ~15ms 固定底座（Windows 计时粒度），
    空文件也要 15ms。改成和"静态小文件"这个纯底座基线比，才有判别力。 */
{
  async function p50(url, opt, n) {
    const t = [];
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      const r = await fetch(url, opt);
      await r.arrayBuffer();
      t.push(performance.now() - t0);
    }
    t.sort((a, b) => a - b);
    return t[Math.floor(n / 2)];
  }
  const floor = await p50(BASE + '/assets/img/logo-mark.png', undefined, 20);
  const home = await p50(BASE + '/', { headers: { 'Accept-Encoding': 'gzip' } }, 20);
  const limit = floor * 1.5 + 5;
  check('首页不比静态资源慢（缓存 + 预压缩生效）', home < limit,
    '首页 p50=' + home.toFixed(2) + 'ms / 基线=' + floor.toFixed(2) + 'ms / 阈值=' + limit.toFixed(2) + 'ms');
}

/* 10b. 首页内容仍然正确（缓存不能把语言注入弄丢） */
{
  const r = await fetch(BASE + '/', { headers: { 'Accept-Encoding': 'gzip' } });
  const t = await r.text();
  check('首页缓存后 body 完整', t.length > 5000 && t.includes('<html') && /data-geo="(zh|en|ja)"/.test(t),
    'bytes=' + t.length);
}

/* 11. 计数缓存要能被写操作失效：提交一条线索后 /api/health 必须 +1 */
{
  const before = (await (await fetch(BASE + '/api/health')).json()).leads;
  const c = await fetch(BASE + '/api/contact', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '缓存失效测试', email: 'cache-' + Date.now() + '@test.cn', elapsedMs: 9000 }),
  });
  const after = (await (await fetch(BASE + '/api/health')).json()).leads;
  check('线索计数随写入更新（缓存失效正确）', c.status === 202 && after === before + 1, before + ' → ' + after);
}

/* 12. 健康检查要能观测容量与异常计数 */
{
  const h = await (await fetch(BASE + '/api/health')).json();
  check('health 暴露 leadsBytes/fatals/trustProxy',
    typeof h.leadsBytes === 'number' && h.leadsBytes > 0 && h.fatals === 0 && h.trustProxy === false,
    'bytes=' + h.leadsBytes + ' fatals=' + h.fatals + ' trustProxy=' + h.trustProxy);
}

/* 13. 看板"今日"与列表"今天"必须同一口径。
    注意断言要判类型：两个 undefined 相等也会通过，那是最典型的假通过。 */
{
  const login = await fetch(BASE + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'hardening-test-pw' }),
  });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  const sumRes = await fetch(BASE + '/api/admin/summary', { headers: { cookie } });
  const sum = await sumRes.json();
  const list = await (await fetch(BASE + '/api/admin/leads?range=today', { headers: { cookie } })).json();
  const okShape = typeof sum.today === 'number' && typeof list.total === 'number';
  check('看板 today == 列表 range=today', okShape && sum.today === list.total,
    'login=' + login.status + ' summary=' + sumRes.status + ' today=' + sum.today + ' list=' + list.total);

  /* 归档可见性：列表/搜索必须覆盖 archive/，且归档记录只读 */
  const archQ = await (await fetch(BASE + '/api/admin/leads?q=' + encodeURIComponent('ARCHIVED-甲'), { headers: { cookie } })).json();
  check('后台按姓名能搜到归档记录', archQ.total === 2 && archQ.leads.every(function (l) { return l.archived === true; }),
    'total=' + archQ.total + ' 首位=' + JSON.stringify((archQ.leads[0] || {}).archived));
  check('列表显式声明归档已并入', archQ.archivedIncluded === true && archQ.archivedBytes > 0,
    'included=' + archQ.archivedIncluded + ' bytes=' + archQ.archivedBytes);

  /* 导出也必须覆盖归档，否则"归档后被看见"这条只兑现了一半 */
  const csv = await (await fetch(BASE + '/api/admin/leads/export', { headers: { cookie } })).text();
  check('CSV 导出包含归档记录', csv.indexOf('ARCHIVED-甲-1') >= 0 && csv.indexOf('ARCHIVED-甲-2') >= 0,
    'csv=' + csv.length + 'B 命中=' + (csv.indexOf('ARCHIVED-甲') >= 0));
  const dump = await (await fetch(BASE + '/api/admin/export', { headers: { cookie } })).json();
  check('JSON 导出 leadsMeta 分清 hot/archived', dump.leadsMeta && dump.leadsMeta.archived === 2 && dump.leadsMeta.total === dump.leads.length,
    'total=' + (dump.leadsMeta || {}).total + ' hot=' + (dump.leadsMeta || {}).hot + ' archived=' + (dump.leadsMeta || {}).archived);

  const upd = await fetch(BASE + '/api/admin/leads/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ id: 'LD-arch-1', status: 'won' }),
  });
  check('归档记录改状态返回 409（只读）', upd.status === 409, 'HTTP ' + upd.status);

  const del = await fetch(BASE + '/api/admin/leads/delete', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ id: 'LD-arch-2' }),
  });
  check('归档记录删除返回 409（只读）', del.status === 409, 'HTTP ' + del.status);
}

/* 13b. 后台改状态：只追加合并补丁，不整库重写（15 万条时整库重写约 300ms/21MB） */
{
  const login2 = await fetch(BASE + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'hardening-test-pw' }),
  });
  const ck = (login2.headers.get('set-cookie') || '').split(';')[0];
  const file = path.join(DATA_DIR, 'leads.jsonl');
  const beforeSize = fs.statSync(file).size;
  const countLines = function () { return fs.readFileSync(file, 'utf8').split('\n').filter(function (l) { return l.trim(); }).length; };
  const beforeLines = countLines();
  const all = await (await fetch(BASE + '/api/admin/leads', { headers: { cookie: ck } })).json();
  const target = all.leads.filter(function (l) { return !l.archived; })[0];

  const r1 = await fetch(BASE + '/api/admin/leads/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck },
    body: JSON.stringify({ id: target.id, status: 'contacted', note: '第一次跟进' }),
  });
  const b1 = await r1.json();
  const delta = fs.statSync(file).size - beforeSize;
  const afterLines = countLines();
  check('改状态返回 200 且补丁已生效',
    r1.status === 200 && b1.lead && b1.lead.status === 'contacted' && b1.lead.note === '第一次跟进' && b1.archived === false,
    'HTTP ' + r1.status + ' status=' + (b1.lead || {}).status);

  check('改状态只追加一行（行数 +1，不整库重写）',
    afterLines === beforeLines + 1 && delta > 0 && delta < 1024,
    '行 ' + beforeLines + '→' + afterLines + ' delta=' + delta + 'B');

  const r2 = await fetch(BASE + '/api/admin/leads/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck },
    body: JSON.stringify({ id: target.id, status: 'won' }),
  });
  const list2 = await (await fetch(BASE + '/api/admin/leads', { headers: { cookie: ck } })).json();
  const rec = list2.leads.find(function (l) { return l.id === target.id; });
  check('两次改状态叠加（note 保留、history 两条）',
    r2.status === 200 && rec && rec.status === 'won' && rec.note === '第一次跟进' &&
      Array.isArray(rec.history) && rec.history.length === 2,
    'status=' + (rec || {}).status + ' note=' + (rec || {}).note + ' history=' + ((rec || {}).history || []).length);

  const r3 = await fetch(BASE + '/api/admin/leads/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck },
    body: JSON.stringify({ id: 'LD-does-not-exist', status: 'won' }),
  });
  check('改不存在的 id 返回 404', r3.status === 404, 'HTTP ' + r3.status);
}

/* 13c. 后台删除：追加墓碑，不整库重写（15 万条时删除曾要重写 21MB） */
{
  const login3 = await fetch(BASE + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'hardening-test-pw' }),
  });
  const ck = (login3.headers.get('set-cookie') || '').split(';')[0];
  const file = path.join(DATA_DIR, 'leads.jsonl');
  const beforeLines = fs.readFileSync(file, 'utf8').split('\n').filter(function (l) { return l.trim(); }).length;
  const beforeSize = fs.statSync(file).size;
  const all = await (await fetch(BASE + '/api/admin/leads', { headers: { cookie: ck } })).json();
  const target = all.leads.filter(function (l) { return !l.archived; })[0];

  const r1 = await fetch(BASE + '/api/admin/leads/delete', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck },
    body: JSON.stringify({ id: target.id }),
  });
  const delta = fs.statSync(file).size - beforeSize;
  const afterLines = fs.readFileSync(file, 'utf8').split('\n').filter(function (l) { return l.trim(); }).length;
  check('删除返回 200 且只追加一行墓碑', r1.status === 200 && afterLines === beforeLines + 1 && delta > 0 && delta < 1024,
    'HTTP ' + r1.status + ' 行 ' + beforeLines + '→' + afterLines + ' delta=' + delta + 'B');

  const list2 = await (await fetch(BASE + '/api/admin/leads', { headers: { cookie: ck } })).json();
  const gone = !list2.leads.some(function (l) { return l.id === target.id; });
  check('删除后列表不再出现该线索', gone && list2.total === all.total - 1, 'total ' + all.total + '→' + list2.total);

  const r2 = await fetch(BASE + '/api/admin/leads/delete', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie: ck },
    body: JSON.stringify({ id: target.id }),
  });
  check('重复删除同一条返回 404', r2.status === 404, 'HTTP ' + r2.status);
}

/* 14. 超过体积上限自动归档（独立实例 + 极小上限，避免造假数据） */
{
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-rotate-'));
  fs.writeFileSync(path.join(dir2, 'leads.jsonl'), '{"junk":1}\n'.repeat(400));  // > 4KB
  const port2 = PORT + 1;
  const c2 = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port2), DATA_DIR: dir2, LEADS_MAX_BYTES: '4096', ADMIN_PASSWORD: 'x', ADMIN_ARCHIVE_INLINE_MAX: '1' },
    stdio: 'ignore',
  });
  const base2 = 'http://127.0.0.1:' + port2;
  let up2 = false;
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base2 + '/api/health')).ok) { up2 = true; break; } } catch (e) {} await sleep(150); }
  if (up2) {
    const r = await fetch(base2 + '/api/contact', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '归档测试', email: 'rotate@test.cn', elapsedMs: 9000 }),
    });
    const h = await (await fetch(base2 + '/api/health')).json();
    const archived = fs.existsSync(path.join(dir2, 'archive'))
      && fs.readdirSync(path.join(dir2, 'archive')).some((f) => /^leads-.+\.jsonl$/.test(f));
    check('超过 LEADS_MAX_BYTES 触发归档', r.status === 202 && archived && h.leads === 1,
      'HTTP ' + r.status + ' 归档=' + archived + ' 归档后条数=' + h.leads);

    /* 归档超过合并阈值：列表必须降级，且明确告诉调用方"还有多少没列" */
    const lg = await fetch(base2 + '/api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'x' }),
    });
    const ck = (lg.headers.get('set-cookie') || '').split(';')[0];
    const l2 = await (await fetch(base2 + '/api/admin/leads', { headers: { cookie: ck } })).json();
    check('归档超阈值时列表降级并显式告知',
      l2.archivedIncluded === false && l2.archived > 0 && l2.archivedBytes > 0 && l2.leads.every(function (x) { return !x.archived; }),
      'included=' + l2.archivedIncluded + ' archived=' + l2.archived + ' bytes=' + l2.archivedBytes);
  } else {
    check('超过 LEADS_MAX_BYTES 触发归档', false, '第二实例未启动');
  }
  c2.kill();
  try { fs.rmSync(dir2, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
}

/* 15. 口令哈希：改密必须落成 scrypt，旧口令立即失效。
   这条守着一次真实的坑：旧实现是 sha256(密码+盐)，GPU 上几秒就能爆破 8 位口令。 */
{
  const l1 = await fetch(BASE + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'hardening-test-pw' }),
  });
  const cookie = (l1.headers.get('set-cookie') || '').split(';')[0];
  const ch = await fetch(BASE + '/api/admin/password', {
    method: 'POST', headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPassword: 'hardening-test-pw', newPassword: 'hardening-test-pw-2' }),
  });
  let stored = {};
  try { stored = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'admin.json'), 'utf8')); } catch (e) { /* 读不到 */ }
  const l2 = await fetch(BASE + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'hardening-test-pw' }),
  });
  const l3 = await fetch(BASE + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'hardening-test-pw-2' }),
  });
  check('改密落盘为 scrypt 且旧口令失效', ch.status === 200 && stored.algo === 'scrypt' && l2.status === 403 && l3.status === 200,
    '改密=' + ch.status + ' algo=' + stored.algo + ' 旧口令=' + l2.status + ' 新口令=' + l3.status);
}

/* 16. 打完之后服务依然健康 */
{
  const h = await fetch(BASE + '/api/health');
  const j = await h.json();
  check('全部攻击后进程存活', alive() && j.ok === true, 'uptime=' + j.uptime + 's');
  if (!alive()) console.log('\n--- 服务端最后输出 ---\n' + serverLog);
}

child.kill();

const failed = results.filter((r) => !r.ok);
console.log('—'.repeat(44));
console.log(failed.length === 0
  ? '✅ 加固回归全部 ' + results.length + ' 项通过'
  : '❌ ' + failed.length + '/' + results.length + ' 项失败：' + failed.map((f) => f.name).join(' / '));
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
process.exit(failed.length ? 1 : 0);
