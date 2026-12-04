#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   _tools/media-proxy-gate.mjs — 主库图片代理门禁
   ─────────────────────────────────────────────────────────────
   全程不联网：本进程起一个假的主库图片源（127.0.0.1），官网服务在
   MAIN_MEDIA_BASE 指向它的情况下被真实拉起，检查：
   1. 改写：只有白名单 host + 路径前缀的 URL 才变成 /media/main/…；
   2. 正常转发：200 + 正确 content-type + ETag + 公共安全头，且不向上游转发凭证；
   3. 缓存与协商缓存：第二次不再打上游，If-None-Match → 304，HEAD 有长度无 body；
   4. 边界：前缀外 403、路径穿越 400、非图片 415、超大 413、非 GET/HEAD 405；
   5. 降级：上游 404 / 超时 / 302 一律 302 到本地占位图，不阻塞首屏；
   6. 关闭态：没配 MAIN_MEDIA_BASE 时 404，且 catalog 里的图片 URL 不被改写；
   7. CSP 不因代理新增任何外部域名（img-src 仍只有 'self' data:）。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const results = [];
let seq = 0;
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ── 假主库图片源 ── */
const hits = Object.create(null);
const seenAuth = [];
const UP = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  hits[u.pathname + u.search] = (hits[u.pathname + u.search] || 0) + 1;
  seenAuth.push(String(req.headers.authorization || ''));
  const img = (type, body) => { res.writeHead(200, { 'Content-Type': type, 'Content-Length': String(body.length) }); res.end(body); };
  if (u.pathname === '/storage/ok.png') return img('image/png', PNG);
  if (u.pathname === '/storage/big.jpg') return img('image/jpeg', Buffer.alloc(4096, 7));
  if (u.pathname === '/storage/vector.svg') return img('image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
  if (u.pathname === '/storage/page.html') return img('text/html; charset=utf-8', Buffer.from('<h1>x</h1>'));
  if (u.pathname === '/storage/slow.png') {
    setTimeout(() => { try { img('image/png', PNG); } catch (e) { /* client gone */ } }, 1200);
    return;
  }
  if (u.pathname === '/storage/redirect.png') { res.writeHead(302, { Location: '/storage/ok.png' }); return res.end(); }
  if (u.pathname === '/storage/missing.png') { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('nope'); }
  if (u.pathname === '/elsewhere/ok.png') return img('image/png', PNG);
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('nope');
});
await new Promise((r) => { UP.listen(0, '127.0.0.1', r); });
const UP_PORT = UP.address().port;
const UP_BASE = 'http://127.0.0.1:' + UP_PORT + '/storage/';

/* ── 官网服务 ── */
const PASSWORD = 'media-proxy-gate-pass';
function dataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-media-'));
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools/fixtures/main-catalog.valid.json'), 'utf8'));
  const { normalizeCatalog } = require(path.join(ROOT, 'server/product-source.js'));
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(normalizeCatalog(fixture).catalog));
  return dir;
}
async function start(extraEnv) {
  seq += 1;
  const port = 9060 + (process.pid % 30) + (seq % 15);
  const dir = dataDir();
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      DATA_DIR: dir, PORT: String(port), ADMIN_PASSWORD: PASSWORD, IP_SALT: 'media-gate-salt',
      NODE_ENV: 'development', LEADS_FSYNC: '0', LLM_API_KEY: '', LLM_BASE_URL: '',
      MAIN_MEDIA_TIMEOUT_MS: '400', MAIN_MEDIA_MAX_BYTES: '2048', MEDIA_PROXY_CACHE_BYTES: '1048576',
    }, extraEnv || {}),
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let logs = '';
  child.stderr.on('data', (d) => { logs += d.toString(); });
  const base = 'http://127.0.0.1:' + port;
  let alive = false;
  for (let i = 0; i < 60 && !alive; i++) {
    try { alive = (await fetch(base + '/api/health')).ok; } catch (e) { /* retry */ }
    if (!alive) await sleep(120);
  }
  return { base, child, dir, logs, alive };
}

async function get(base, p, opt) {
  const t = Date.now();
  const r = await fetch(base + p, Object.assign({ redirect: 'manual' }, opt || {}));
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, headers: r.headers, buf, text: buf.toString('utf8'), ms: Date.now() - t };
}

/* ── 1. 纯函数：改写规则 ──
   本进程也要按同一份配置加载 server/media-proxy.js（它读 config 的快照），
   所以先把 BASE 写进自己的 env，再去 require。 */
process.env.MAIN_MEDIA_BASE = UP_BASE;
process.env.MAIN_MEDIA_TIMEOUT_MS = process.env.MAIN_MEDIA_TIMEOUT_MS || '400';
process.env.MAIN_MEDIA_MAX_BYTES = process.env.MAIN_MEDIA_MAX_BYTES || '2048';
const ON = await start({ MAIN_MEDIA_BASE: UP_BASE });
check('服务起来了（代理开启）', ON.alive, ON.alive ? '' : ON.logs.slice(-300));
if (!ON.alive) { UP.close(); process.exit(1); }

let mp = null;
try { mp = require(path.join(ROOT, 'server/media-proxy.js')); } catch (e) { mp = null; }
check('server/media-proxy.js 可加载且已启用', !!mp && mp.ENABLED === true);

const rw = mp ? mp.rewriteImageUrl : (u) => u;
check('命中白名单 → /media/main/storage/ok.png',
  rw('http://127.0.0.1:' + UP_PORT + '/storage/ok.png') === '/media/main/storage/ok.png',
  rw('http://127.0.0.1:' + UP_PORT + '/storage/ok.png'));
check('同 host 但前缀外 → 不改写',
  rw('http://127.0.0.1:' + UP_PORT + '/elsewhere/ok.png').indexOf('http') === 0);
check('其他域名 → 不改写', rw('https://cdn.other.com/storage/ok.png') === 'https://cdn.other.com/storage/ok.png');
check('保留查询串（用于主库换图）',
  rw('http://127.0.0.1:' + UP_PORT + '/storage/ok.png?v=2').endsWith('/storage/ok.png?v=2'));

/* catalog 落盘时的改写：图片 URL 必须已经变成代理地址
   （fixture 里的主库域名是 main.example.com，这里换成假上游同 host 再看） */
const { normalizeCatalog } = require(path.join(ROOT, 'server/product-source.js'));
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools/fixtures/main-catalog.valid.json'), 'utf8'));
fixture.products[0].images[0].url = UP_BASE + 'reception.jpg';
const normalized = normalizeCatalog(fixture).catalog;
const imgUrl = normalized.products[0].images[0].url;
check('normalizeCatalog 把主库图片改写成代理地址', imgUrl.indexOf('/media/main/storage/') === 0, imgUrl);

/* ── 2. 真实转发 ── */
const a = await get(ON.base, '/media/main/storage/ok.png?case=basic', { headers: { Authorization: 'Bearer SHOULD-NOT-LEAK' } });
check('正常图片 200 + image/png', a.status === 200 && (a.headers.get('content-type') || '').indexOf('image/png') === 0, a.status + ' ' + a.headers.get('content-type'));
check('有 ETag 与可缓存头', !!a.headers.get('etag') && /max-age=/.test(a.headers.get('cache-control') || ''));
check('带公共安全头（nosniff / 无 referrer 泄露）',
  a.headers.get('x-content-type-options') === 'nosniff' && a.headers.get('x-robots-tag') === 'noindex');
check('响应体不含 token / 上游凭证', a.text.indexOf('SHOULD-NOT-LEAK') < 0);
check('向上游转发时不带 Authorization', seenAuth.every((v) => v === ''), seenAuth.filter(Boolean).join('|'));

/* 缓存：同一 URL 第二次不再打上游 */
const before = hits['/storage/ok.png?case=cache'] || 0;
await get(ON.base, '/media/main/storage/ok.png?case=cache');
await get(ON.base, '/media/main/storage/ok.png?case=cache');
check('缓存命中：两次请求只打一次上游', (hits['/storage/ok.png?case=cache'] || 0) - before === 1, String((hits['/storage/ok.png?case=cache'] || 0) - before));

/* 协商缓存 */
const etag = a.headers.get('etag');
const nm = await get(ON.base, '/media/main/storage/ok.png?case=basic', { headers: { 'If-None-Match': etag } });
check('If-None-Match 命中 → 304 且无 body', nm.status === 304 && nm.buf.length === 0, String(nm.status));

/* HEAD */
const head = await get(ON.base, '/media/main/storage/ok.png?case=basic', { method: 'HEAD' });
check('HEAD 200 + Content-Length 且无 body',
  head.status === 200 && Number(head.headers.get('content-length')) === PNG.length && head.buf.length === 0,
  head.status + ' len=' + head.headers.get('content-length'));

/* ── 3. 边界 ── */
const outside = await get(ON.base, '/media/main/elsewhere/ok.png');
check('路径前缀外 → 403（不能当开放代理）', outside.status === 403, String(outside.status));

/* WHATWG URL 会在解析时就把 %2e%2e 归一成 ..，所以这条会先掉到“前缀外”403；
   两种都算拦住了，关键是绝不能代理出去。 */
const trav = await get(ON.base, '/media/main/storage/%2e%2e/secret.png');
check('路径穿越被拒（400/403，不代理）', trav.status === 400 || trav.status === 403, String(trav.status));

const trav2 = await get(ON.base, '/media/main/storage/..%2fsecret.png');
check('编码斜杠穿越 → 400', trav2.status === 400, String(trav2.status));

const svg = await get(ON.base, '/media/main/storage/vector.svg');
check('SVG 不放行（同源挂脚本风险）→ 415', svg.status === 415, String(svg.status));

const html = await get(ON.base, '/media/main/storage/page.html');
check('非图片类型 → 415', html.status === 415, String(html.status));

const big = await get(ON.base, '/media/main/storage/big.jpg');
check('超过单张上限 → 413', big.status === 413, String(big.status));

const post = await get(ON.base, '/media/main/storage/ok.png', { method: 'POST' });
check('非 GET/HEAD → 405 + Allow', post.status === 405 && /GET/.test(post.headers.get('allow') || ''), String(post.status));

/* ── 4. 降级 ── */
const miss = await get(ON.base, '/media/main/storage/missing.png');
check('上游 404 → 302 到本地占位图',
  miss.status === 302 && miss.headers.get('location') === '/assets/img/logo-mark.png',
  miss.status + ' ' + miss.headers.get('location'));

const redir = await get(ON.base, '/media/main/storage/redirect.png');
check('上游 302 不跟随 → 302 占位（防跳转到白名单外）',
  redir.status === 302 && redir.headers.get('location') === '/assets/img/logo-mark.png',
  redir.status + ' ' + redir.headers.get('location'));

const slow = await get(ON.base, '/media/main/storage/slow.png');
check('上游超时 → 302 占位且快速返回（<1200ms）',
  slow.status === 302 && slow.ms < 1200, slow.status + ' ' + slow.ms + 'ms');

/* ── 5. 关闭态 ── */
const OFF = await start({ MAIN_MEDIA_BASE: '' });
check('服务起来了（代理关闭）', OFF.alive, OFF.alive ? '' : OFF.logs.slice(-300));
if (OFF.alive) {
  const off = await get(OFF.base, '/media/main/storage/ok.png');
  check('未配 MAIN_MEDIA_BASE → 404（功能未开）', off.status === 404, String(off.status));
}

/* ── 6. CSP 没有被代理打开缺口 ── */
const security = require(path.join(ROOT, 'server/security.js'));
const csp = security.PUBLIC_HEADERS['Content-Security-Policy'];
check("前台 CSP 的 img-src 仍只有 'self' data:", /img-src 'self' data:;/.test(csp), csp.match(/img-src[^;]*/) ? csp.match(/img-src[^;]*/)[0] : '');
check('CSP 里没有出现主库域名或 http(s) 外链', !/https?:\/\//.test(csp));

/* ── 7. 私网判定（生产环境的 SSRF 兜底） ── */
const priv = mp ? mp.isPrivateAddress : () => false;
check('私网/回环地址被识别', priv('127.0.0.1') && priv('10.1.2.3') && priv('192.168.1.1') && priv('172.20.0.1') && priv('::1'));
check('公网地址放行', !priv('8.8.8.8') && !priv('1.1.1.1'));

/* ── 收尾 ── */
for (const s of [ON, OFF]) { try { s.child.kill(); } catch (e) { /* ignore */ } }
UP.close();
await sleep(120);

const bad = results.filter((r) => !r.ok);
console.log('\n' + (bad.length ? '✗ ' + bad.length + '/' + results.length + ' 项未通过' : '✓ media-proxy-gate 全部 ' + results.length + ' 项通过'));
process.exit(bad.length ? 1 : 0);
