#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   contact-failure-browser.mjs — 联系表单失败路径真实浏览器回归
   ─────────────────────────────────────────────────────────────
   用一个只发静态文件、/api/contact 固定 500 的服务器加载首页，
   在真实 Chrome 里填表提交，断言：
     · 弹窗不关闭、输入内容不丢
     · #formErr 显示“提交失败”并给出邮箱兜底
     · toast 不再出现成功文案
   本机没有 Chrome 时跳过（CI 可能没有），失败不会伪装成通过。
   ═══════════════════════════════════════════════════════════ */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.env.SITE_ROOT || path.dirname(fileURLToPath(import.meta.url)), process.env.SITE_ROOT ? '.' : '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = [];
function check(name, cond, detail) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? '  [' + detail + ']' : ''));
  if (!cond) fail.push(name);
}

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener('open', () => resolve(send));
    ws.addEventListener('error', reject);
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    });
    function send(method, params = {}) {
      return new Promise((res) => {
        const i = ++id;
        pending.set(i, res);
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    }
  });
}

function evalJs(send, expression) {
  return send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    .then((m) => {
      if (m.result && m.result.exceptionDetails) {
        throw new Error(m.result.exceptionDetails.text || 'browser eval failed');
      }
      return m.result && m.result.result ? m.result.result.value : undefined;
    });
}

function mime(file) {
  if (file.endsWith('.html')) return 'text/html; charset=utf-8';
  if (file.endsWith('.css')) return 'text/css; charset=utf-8';
  if (file.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (file.endsWith('.json')) return 'application/json; charset=utf-8';
  if (file.endsWith('.svg')) return 'image/svg+xml';
  if (file.endsWith('.png')) return 'image/png';
  if (file.endsWith('.jpg') || file.endsWith('.jpeg')) return 'image/jpeg';
  if (file.endsWith('.webp')) return 'image/webp';
  if (file.endsWith('.mp4')) return 'video/mp4';
  return 'application/octet-stream';
}

const chromeBin = chromePath();
if (!chromeBin) {
  console.log('SKIP 联系表单失败路径：本机没有找到 Chrome（可用 CHROME_PATH 指定）');
  process.exit(0);
}

let staticServer = null;
let chrome = null;
let profile = '';
let attempt = 0;
let lastRetryBody = null;
try {
  staticServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/contact') {
      attempt++;
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        if (attempt === 1) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          return res.end('{"error":"simulated backend failure"}');
        }
        try { lastRetryBody = JSON.parse(raw || '{}'); } catch (e) { lastRetryBody = null; }
        res.writeHead(202, { 'Content-Type': 'application/json' });
        return res.end('{"ok":true,"id":"retry-ok"}');
      });
      return;
    }
    const rel = u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname);
    const file = path.resolve(ROOT, '.' + rel);
    if (!file.startsWith(ROOT + path.sep) && file !== path.join(ROOT, 'index.html')) {
      res.writeHead(403); return res.end('forbidden');
    }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': mime(file), 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  await new Promise((resolve, reject) => {
    staticServer.once('error', reject);
    staticServer.listen(0, '127.0.0.1', resolve);
  });
  const sitePort = staticServer.address().port;
  const cdpPort = 9400 + Math.floor(Math.random() * 80);
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-contact-browser-'));
  chrome = spawn(chromeBin, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions',
    '--remote-debugging-port=' + cdpPort,
    '--user-data-dir=' + profile,
    'http://127.0.0.1:' + sitePort + '/',
  ], { stdio: 'ignore' });

  let targets = null;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + cdpPort + '/json/list');
      if (r.ok) { targets = await r.json(); break; }
    } catch (e) { /* not up */ }
    await sleep(120);
  }
  if (!targets) throw new Error('Chrome 没有起来');
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('没有 page target');
  const send = await connect(page.webSocketDebuggerUrl);
  await send('Page.enable');
  await send('Runtime.enable');
  for (let i = 0; i < 40; i++) {
    const ready = await evalJs(send, "document.readyState === 'complete' && !!document.querySelector('[data-open-contact]')");
    if (ready) break;
    await sleep(120);
  }

  console.log('1) 提交到 500 的表单');
  const out = await evalJs(send, `(async function () {
    document.querySelector('[data-open-contact]').click();
    var f = document.querySelector('#contactForm');
    f.querySelector('[name=name]').value = 'Failure Path';
    f.querySelector('[name=email]').value = 'failure@example.com';
    f.querySelector('[name=message]').value = 'KEEP-THIS-DRAFT';
    f.dispatchEvent(new Event('input', { bubbles: true }));
    f.querySelector('button[type=submit]').click();
    await new Promise(function (r) { setTimeout(r, 900); });
    var errEl = document.querySelector('#formErr');
    return {
      errHidden: errEl ? errEl.hidden : null,
      errText: errEl ? errEl.textContent : '',
      modalHidden: document.querySelector('#modal').hidden,
      toast: document.querySelector('#toast').textContent,
      name: f.querySelector('[name=name]').value,
      message: f.querySelector('[name=message]').value
    };
  })()`);

  check('失败后弹窗保持打开（输入不丢）', out.modalHidden === false, 'modalHidden=' + out.modalHidden);
  check('失败后显示表单级错误', out.errHidden === false, 'errHidden=' + out.errHidden);
  check('错误文案明确写失败', /提交失败|Submission failed|送信に失敗/.test(out.errText || ''), out.errText);
  check('错误文案给出邮箱兜底', /[^\s@]+@[^\s@]+\.[^\s@]+/.test(out.errText || ''), out.errText);
  check('toast 不再显示成功文案',
    /提交失败|Submission failed|送信に失敗/.test(out.toast || '') &&
    !/已收到你的需求|Received\.|受け付けました/.test(out.toast || ''), out.toast);
  check('输入内容仍保留在表单', out.name === 'Failure Path' && out.message === 'KEEP-THIS-DRAFT', out.name + ' / ' + out.message);

  console.log('2) 后端恢复 202 后直接重试提交');
  const retry = await evalJs(send, `(async function () {
    var f = document.querySelector('#contactForm');
    f.querySelector('button[type=submit]').click();
    await new Promise(function (r) { setTimeout(r, 900); });
    return {
      modalHidden: document.querySelector('#modal').hidden,
      toast: document.querySelector('#toast').textContent
    };
  })()`);
  check('500 后重试成功并关闭弹窗', retry.modalHidden === true && /已收到你的需求|Received\.|受け付けました/.test(retry.toast || ''), JSON.stringify(retry));
  check('重试请求仍携带原草稿内容', attempt === 2 && lastRetryBody && lastRetryBody.name === 'Failure Path' && lastRetryBody.message === 'KEEP-THIS-DRAFT', JSON.stringify(lastRetryBody));
} finally {
  if (chrome) { try { chrome.kill(); } catch (e) { /* noop */ } }
  if (staticServer) { try { staticServer.close(); } catch (e) { /* noop */ } }
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* noop */ } }
}

if (fail.length) {
  console.error('✗ 联系表单失败路径失败 ' + fail.length + ' 项');
  process.exit(1);
}
console.log('✅ 联系表单失败路径通过（真实 Chrome / 500 响应 / 不伪装成功）');
