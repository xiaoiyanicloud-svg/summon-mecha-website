#!/usr/bin/env node
/* http-gate.mjs — 公共 HTTP 层的结构与行为门禁
   ─────────────────────────────────────────────────────────────
   1. index.js 不得再内联 send/readJson/静态服务；
   2. http.js 的 body 读取要覆盖：合法 JSON / 坏 JSON / 流式超限 / Content-Length 预检；
   3. send() 的 JSON 与 HTML CSP 分流不能回归；
   4. 静态 Range 的 bytes=-N 语义不能退回 “0-N”。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const httpLib = require(path.join(ROOT, 'server', 'http.js'));
const { parseRange } = require(path.join(ROOT, 'server', 'static.js'));

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

function fakeReq(headers) {
  const req = new EventEmitter();
  req.headers = headers || {};
  req.destroyed = false;
  req.destroy = function () { req.destroyed = true; };
  return req;
}
function fakeRes() {
  return {
    headersSent: false,
    status: 0,
    headers: null,
    body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body; },
  };
}

(async function () {
  const req1 = fakeReq();
  const p1 = httpLib.readJsonBody(req1, 64);
  req1.emit('data', Buffer.from('{"ok":true}'));
  req1.emit('end');
  const r1 = await p1;
  check('合法 JSON 解析', r1.ok && r1.value.ok === true);

  const req2 = fakeReq();
  const p2 = httpLib.readJsonBody(req2, 64);
  req2.emit('data', Buffer.from('{bad'));
  req2.emit('end');
  const r2 = await p2;
  check('坏 JSON 返回 BAD_JSON', !r2.ok && r2.error === 'BAD_JSON');

  const req3 = fakeReq();
  const p3 = httpLib.readJsonBody(req3, 5);
  req3.emit('data', Buffer.from('123456'));
  const r3 = await p3;
  check('流式超限返回 PAYLOAD_TOO_LARGE', !r3.ok && r3.error === 'PAYLOAD_TOO_LARGE');
  check('流式超限断开请求', req3.destroyed === true);

  let limitHook = 0;
  const req4 = fakeReq({ 'content-length': '999' });
  const r4 = await httpLib.readJsonBody(req4, 10, { onLimit: function () { limitHook++; } });
  check('Content-Length 预检直接拒绝', !r4.ok && r4.error === 'PAYLOAD_TOO_LARGE');
  check('Content-Length 预检只触发一次 onLimit', limitHook === 1 && req4.destroyed === true, 'hook=' + limitHook);

  const req5 = fakeReq();
  const p5 = httpLib.readJson(req5, 64);
  req5.emit('data', Buffer.from('{bad'));
  req5.emit('end');
  let readErr = '';
  try { await p5; } catch (e) { readErr = e.message; }
  check('readJson 兼容包装仍 reject', readErr === 'BAD_JSON', readErr);

  const jsonRes = fakeRes();
  httpLib.send(jsonRes, 200, { a: 1 });
  check('JSON 响应使用 default-src none', /default-src 'none'/.test(jsonRes.headers['Content-Security-Policy']));
  check('JSON 响应 Content-Type 正确', /application\/json/.test(jsonRes.headers['Content-Type']));

  const htmlRes = fakeRes();
  httpLib.send(htmlRes, 404, '<p>x</p>', { 'Content-Type': 'text/html; charset=utf-8' });
  check('HTML 响应不被套 default-src none', !/default-src 'none'/.test(htmlRes.headers['Content-Security-Policy']));
  check('HTML 响应保留 Content-Type', /text\/html/.test(htmlRes.headers['Content-Type']));

  const nmRes = fakeRes();
  httpLib.notModified(nmRes, { ETag: '"x"' });
  check('304 带 HSTS 且不带 default-src none', /max-age=31536000/.test(nmRes.headers['Strict-Transport-Security']) &&
    !/default-src 'none'/.test(nmRes.headers['Content-Security-Policy']));

  check('Range bytes=-500 是最后 500 字节', JSON.stringify(parseRange('bytes=-500', 1000)) === JSON.stringify({ start: 500, end: 999 }));
  check('Range bytes=-0 不可满足', parseRange('bytes=-0', 1000) === 'unsatisfiable');
  check('Range bytes=1000- 不可满足', parseRange('bytes=1000-', 1000) === 'unsatisfiable');
  check('Range 多段忽略', parseRange('bytes=0-1,3-4', 1000) === null);

  const indexSrc = fs.readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  for (const name of ['send', 'readJson', 'serveStatic', 'sendFile', 'parseRange']) {
    check('index.js 不再内联 ' + name, !new RegExp('^function\\s+' + name + '\\s*\\(', 'm').test(indexSrc));
  }
  check('index.js 行数不超过 340', indexSrc.split(/\r?\n/).length <= 340, indexSrc.split(/\r?\n/).length + ' 行');
  check('admin 公共层使用共享 body 读取', /httpBody\.readJsonBody/.test(fs.readFileSync(path.join(ROOT, 'server', 'admin-shared.js'), 'utf8')));
  check('static.js 不反向依赖 index.js', !/require\(['"]\.\/index['"]\)/.test(fs.readFileSync(path.join(ROOT, 'server', 'static.js'), 'utf8')));

  if (failed) {
    console.error('✗ HTTP 层门禁失败：' + failed + ' 项');
    process.exit(1);
  }
  console.log('✅ HTTP 层门禁通过：公共响应/body/静态 Range 已收敛，index.js ' +
    indexSrc.split(/\r?\n/).length + ' 行');
})();
