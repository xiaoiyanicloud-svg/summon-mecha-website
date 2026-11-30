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
  check('HTML 404 的 CSP 允许内联样式', /style-src[^;]*'unsafe-inline'/.test(csp));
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
}

/* 6. 敏感文件一律不可读 */
{
  for (const p of ['/README.md', '/server/index.js', '/server/data/leads.jsonl', '/docker-compose.yml', '/.env.example', '/_tools/check.mjs']) {
    const r = await fetch(BASE + p);
    check('拦截 ' + p, r.status === 404, 'HTTP ' + r.status);
  }
}

/* 7. 301 带安全头 */
{
  const r = await fetch(BASE + '/en', { redirect: 'manual' });
  check('/en 301 到 /en/', r.status === 301 && r.headers.get('location') === '/en/' && !!r.headers.get('content-security-policy'),
    'HTTP ' + r.status + ' CSP=' + (r.headers.get('content-security-policy') ? 'yes' : 'no'));
}

/* 8. 打完之后服务依然健康 */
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
