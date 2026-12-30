/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/media-proxy.js
   主库图片代理：/media/main/<path> → MAIN_MEDIA_BASE + <path>
   ─────────────────────────────────────────────────────────────
   为什么不是“CSP 加白名单就完事”：一旦 CSP 里写上主库域名，
   主库那次 302/挂掉/证书过期都会直接变成前台破图，而且主库域名一换就要改 CSP。
   走同源代理后：
   - 前台 img-src 仍是 'self'，CSP 不用为任何外部域名开口子；
   - 主库挂了我们能给占位图，不是浏览器默认的破图图标；
   - 出口只认 MAIN_MEDIA_BASE 的 host + 路径前缀，不能拿它当通用代理（防 SSRF）；
   - 不向主库转发任何 Cookie / Authorization —— 代理不持有主库 token。
   代价：官网多一跳、多一份内存缓存；主库图片必须公网可读（带 token 的私有图不支持）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const dns = require('dns');
const config = require('./config');
const { PUBLIC_HEADERS } = require('./security');

const PREFIX = '/media/main';
const PLACEHOLDER = '/assets/img/logo-mark.png';

/* 只放行位图。SVG 能在同源下挂脚本，代理转发等于给自己开一个存储型 XSS 入口；
   主库要放矢量图就先用 <img> 之外的位图替代，别放行 image/svg+xml。 */
const ALLOWED_TYPES = {
  'image/jpeg': true,
  'image/png': true,
  'image/webp': true,
  'image/gif': true,
  'image/avif': true,
};

const CACHE_TTL_MS = 60 * 60 * 1000;   // 1h：主库换图靠 URL 变化（?v=）而不是靠短期过期
const DNS_TTL_MS = 5 * 60 * 1000;

function parseBase() {
  const raw = config.MAIN_MEDIA_BASE;
  if (!raw) return null;
  let u;
  try { u = new URL(raw); } catch (e) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  let prefix = u.pathname || '/';
  if (!prefix.endsWith('/')) prefix += '/';
  return { origin: u.origin, host: u.host.toLowerCase(), prefix: prefix };
}

const BASE = parseBase();
const ENABLED = !!BASE;

/* 只有“同 host + 同路径前缀”的图片才改写成代理地址；
   其他域名保持原样，让它们在 CSP 下自然失败，而不是被悄悄换成一个 404。 */
function rewriteImageUrl(url) {
  if (!ENABLED) return url;
  const s = String(url || '');
  if (!s) return url;
  let u;
  try { u = new URL(s); } catch (e) { return url; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return url;
  if (u.host.toLowerCase() !== BASE.host) return url;
  if (u.pathname.indexOf(BASE.prefix) !== 0) return url;
  return PREFIX + u.pathname + u.search;
}

/* ── 私网/回环判定 ──
   生产环境不允许代理打到私网地址：否则主库域名被 DNS 重绑定（或运维手误把
   MAIN_MEDIA_BASE 指到内网）时，官网就成了内网探测跳板。 */
function isPrivateAddress(ip) {
  const s = String(ip || '').trim().toLowerCase();
  if (!s) return true;
  if (s === '::1' || s === '0:0:0:0:0:0:0:1') return true;
  if (s.indexOf('::ffff:') === 0) return isPrivateAddress(s.slice(7));
  if (s.indexOf(':') >= 0) {
    return s.indexOf('fc') === 0 || s.indexOf('fd') === 0
      || /^fe[89ab]/.test(s) || s === '::';
  }
  const p = s.split('.').map(Number);
  if (p.length !== 4 || p.some(function (n) { return !Number.isInteger(n) || n < 0 || n > 255; })) return true;
  if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true;
  if (p[0] === 169 && p[1] === 254) return true;
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
  if (p[0] === 192 && p[1] === 168) return true;
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
  return false;
}

const dnsCache = new Map();   // host -> { ok, at }

async function hostIsPublic(host) {
  /* 开发/测试要能打 127.0.0.1 的假上游；生产必须解析一次真实地址。 */
  if (!config.PRODUCTION) return true;
  const hit = dnsCache.get(host);
  const now = Date.now();
  if (hit && now - hit.at < DNS_TTL_MS) return hit.ok;
  let ok = false;
  try {
    const addrs = await dns.promises.lookup(host, { all: true });
    ok = addrs.length > 0 && addrs.every(function (a) { return !isPrivateAddress(a.address); });
  } catch (e) {
    ok = false;
  }
  dnsCache.set(host, { ok: ok, at: now });
  return ok;
}

/* ── 内存缓存 ──
   主库图片是低频变化的小文件，缓存 48MB 上限就够；超限按插入顺序淘汰（Map 保序）。
   只缓存成功结果；失败不缓存，主库恢复后下一次请求就能拿到。 */
const cache = new Map();   // key -> { buf, type, etag, at }
let cacheBytes = 0;

/* 进程内计数（/api/admin/products/status 与 /api/health 之外的排障面板读它）。
   只记数量和错误码，绝不记完整 URL：URL 里有主库路径，没必要落到日志/后台。 */
const counters = {
  requests: 0, cacheHits: 0, upstream: 0, upstreamErrors: 0, rejected: 0, bytes: 0,
  lastError: '', lastErrorAt: null,
};

function noteError(code) {
  counters.upstreamErrors += 1;
  counters.lastError = String(code || 'ERROR');
  counters.lastErrorAt = new Date().toISOString();
}

function stats() {
  return Object.assign({ enabled: ENABLED, cacheItems: cache.size, cacheBytes: cacheBytes }, counters);
}

function resetStats() {
  counters.requests = 0; counters.cacheHits = 0; counters.upstream = 0;
  counters.upstreamErrors = 0; counters.rejected = 0; counters.bytes = 0;
  counters.lastError = ''; counters.lastErrorAt = null;
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cacheBytes -= hit.buf.length;
    cache.delete(key);
    return null;
  }
  return hit;
}

function cacheSet(key, item) {
  const limit = config.MEDIA_PROXY_CACHE_BYTES;
  if (!limit || item.buf.length > limit) return;
  if (cache.has(key)) {
    cacheBytes -= cache.get(key).buf.length;
    cache.delete(key);
  }
  cache.set(key, item);
  cacheBytes += item.buf.length;
  while (cacheBytes > limit) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cacheBytes -= cache.get(oldest).buf.length;
    cache.delete(oldest);
  }
}

function etagOf(buf) {
  return '"' + crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) + '"';
}

function jsonOut(res, status, body) {
  res.writeHead(status, Object.assign({}, PUBLIC_HEADERS, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  }));
  res.end(JSON.stringify(body));
}

/* 主库 404 / 超时 / 类型不对一律 302 到本地占位图：
   <img> 拿到 302 会正常显示占位图，控制台不刷红，首屏也不会被一个慢图卡住。
   no-store 是为了主库恢复后下一次刷新就能拿到真图。 */
function placeholder(res) {
  res.writeHead(302, Object.assign({}, PUBLIC_HEADERS, {
    Location: PLACEHOLDER,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
  }));
  res.end();
}

function serveImage(req, res, item) {
  counters.bytes += item.buf.length;
  const headers = Object.assign({}, PUBLIC_HEADERS, {
    'Content-Type': item.type,
    'Content-Length': String(item.buf.length),
    'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    ETag: item.etag,
    'X-Robots-Tag': 'noindex',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (req.headers['if-none-match'] === item.etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  res.end(item.buf);
}

async function fetchImage(target) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, config.MAIN_MEDIA_TIMEOUT_MS);
  try {
    const upstream = await fetch(target, {
      method: 'GET',
      redirect: 'manual',            // 不跟跳转：跳转目标是外部可控的，跟过去就绕开了 host 白名单
      signal: ctrl.signal,
      headers: {
        Accept: 'image/*',
        'User-Agent': 'SummonMecha-MediaProxy/1',
        /* 刻意不带 Authorization / Cookie：代理不持有主库凭证 */
      },
    });
    if (upstream.status >= 300 && upstream.status < 400) return { err: 'UPSTREAM_REDIRECT' };
    if (upstream.status !== 200) return { err: 'UPSTREAM_' + upstream.status };

    const type = String(upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES[type]) return { err: 'UPSTREAM_TYPE' };

    const declared = Number(upstream.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > config.MAIN_MEDIA_MAX_BYTES) return { err: 'UPSTREAM_LARGE' };

    const chunks = [];
    let size = 0;
    if (upstream.body) {
      for await (const chunk of upstream.body) {
        size += chunk.length;
        if (size > config.MAIN_MEDIA_MAX_BYTES) return { err: 'UPSTREAM_LARGE' };
        chunks.push(chunk);
      }
    }
    return { buf: Buffer.concat(chunks), type: type };
  } catch (e) {
    return { err: e && e.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_FAIL' };
  } finally {
    clearTimeout(timer);
    ctrl.abort();   // 提前 return 时把没读完的 body 关掉，别占着连接
  }
}

/* 把请求路径换成一个可抓取的绝对地址；任何不合规输入都返回 { err }。 */
function resolveTarget(pathname, rawUrl) {
  let rel;
  try { rel = decodeURIComponent(pathname.slice(PREFIX.length)); } catch (e) { return { err: 'BAD_PATH' }; }
  if (!rel || rel.charAt(0) !== '/') return { err: 'BAD_PATH' };
  if (rel.indexOf('\u0000') >= 0 || rel.indexOf('\\') >= 0) return { err: 'BAD_PATH' };

  const segs = rel.split('/').filter(function (s) { return s !== ''; });
  for (const s of segs) {
    if (s === '.' || s === '..') return { err: 'BAD_PATH' };
  }
  const clean = '/' + segs.join('/');
  /* 前缀以外的路径就是“拿官网当开放代理”，直接拒绝而不是尝试。 */
  if (clean.indexOf(BASE.prefix) !== 0) return { err: 'FORBIDDEN_PATH' };

  let search = '';
  try { search = new URL(rawUrl, 'http://localhost').search; } catch (e) { search = ''; }

  let target;
  try { target = new URL(BASE.origin + clean + search); } catch (e) { return { err: 'BAD_PATH' }; }
  if (target.host.toLowerCase() !== BASE.host) return { err: 'FORBIDDEN_HOST' };
  return { target: target.toString(), key: target.toString() };
}

async function handle(req, res, pathname) {
  if (pathname !== PREFIX && pathname.indexOf(PREFIX + '/') !== 0) return false;
  counters.requests += 1;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    counters.rejected += 1;
    res.setHeader('Allow', 'GET, HEAD');
    jsonOut(res, 405, { error: 'method not allowed' });
    return true;
  }
  if (!ENABLED) {
    /* 没配 MAIN_MEDIA_BASE 就是“功能未开”，和普通静态 404 保持一致的语义 */
    jsonOut(res, 404, { error: 'not found' });
    return true;
  }

  const r = resolveTarget(pathname, req.url);
  if (r.err === 'BAD_PATH') { counters.rejected += 1; jsonOut(res, 400, { error: 'bad path' }); return true; }
  if (r.err) { counters.rejected += 1; jsonOut(res, 403, { error: 'forbidden' }); return true; }

  try {
    const cached = cacheGet(r.key);
    if (cached) { counters.cacheHits += 1; serveImage(req, res, cached); return true; }

    if (!(await hostIsPublic(BASE.host))) {
      counters.rejected += 1;
      noteError('PRIVATE_HOST');
      console.error('[media] 拒绝解析到私网的主库地址');
      jsonOut(res, 403, { error: 'forbidden' });
      return true;
    }

    counters.upstream += 1;
    const got = await fetchImage(r.target);
    if (got.err === 'UPSTREAM_TYPE') { counters.rejected += 1; jsonOut(res, 415, { error: 'unsupported media type' }); return true; }
    if (got.err === 'UPSTREAM_LARGE') { counters.rejected += 1; jsonOut(res, 413, { error: 'image too large' }); return true; }
    if (got.err) {
      noteError(got.err);
      /* 只记路径，不记查询串：CDN 的签名/参数不该进日志。 */
      if (got.err !== 'UPSTREAM_404') {
        let p = '';
        try { p = new URL(r.target).pathname; } catch (e) { p = ''; }
        console.error('[media] ' + got.err + ' ' + p);
      }
      placeholder(res);
      return true;
    }

    const item = { buf: got.buf, type: got.type, etag: etagOf(got.buf), at: Date.now() };
    cacheSet(r.key, item);
    serveImage(req, res, item);
    return true;
  } catch (e) {
    noteError('PROXY_ERROR');
    console.error('[media]', e && e.message);
    placeholder(res);
    return true;
  }
}

/* 路由入口：路径匹配就接管（含异常兜底），返回 true 表示请求已被处理。
   放在 index.js 里的是两行，为什么单独抽出来：http-gate 对 index.js 有行数上限。 */
function mount(req, res, pathname) {
  if (pathname !== PREFIX && pathname.indexOf(PREFIX + '/') !== 0) return false;
  handle(req, res, pathname).catch(function (e) {
    console.error('[media]', e && e.message);
    if (!res.headersSent) jsonOut(res, 502, { error: 'bad gateway' });
  });
  return true;
}

async function publicAsset(req, res, digest, settings) {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const { snapshot } = require('./pc-public');
  const { PUBLIC_HEADERS } = require('./security');
  const { createHash } = require('node:crypto');
  const deny = () => { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); };
  try {
    const mime = snapshot(settings)?.assets.get(digest);
    if (!mime || !/^[0-9a-f]{64}$/.test(digest)) return deny();
    const parent = path.join(config.DATA_DIR, 'pc-media');
    const src = path.join(parent, digest);
    const dir = await fs.lstat(parent);
    const st = await fs.lstat(src);
    if (!dir.isDirectory() || !st.isFile() || st.size > 33554432 || st.size < 12) return deny();
    const bytes = await fs.readFile(src);
    const kind = bytes.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
      : bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
        : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
          : bytes.toString('ascii', 4, 8) === 'ftyp' ? 'video/mp4' : null;
    const fresh = require('./pc-home').settings(req);
    if (mime !== kind || createHash('sha256').update(bytes).digest('hex') !== digest || !fresh ||
        snapshot(fresh)?.assets.get(digest) !== mime) return deny();
    const headers = { ...PUBLIC_HEADERS, 'Cache-Control': 'private, no-store', 'Content-Type': kind,
      'Content-Length': bytes.length, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' };
    let out = bytes;
    if (req.headers.range) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      const start = range && Number(range[1]), end = Math.min((range?.[2] ? Number(range[2]) : bytes.length - 1), bytes.length - 1);
      if (!range || start > end || start >= bytes.length) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + bytes.length }); res.end(); return;
      }
      out = bytes.subarray(start, end + 1);
      headers['Content-Length'] = out.length;
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + bytes.length;
    }
    res.writeHead(req.headers.range ? 206 : 200, headers);
    res.end(req.method === 'HEAD' ? undefined : out);
  } catch {
    if (res.headersSent) res.destroy();
    else deny();
  }
}

module.exports = {
  publicAsset, PREFIX, mount, handle, rewriteImageUrl, isPrivateAddress, ENABLED, stats, resetStats,
  _resetCache: function () { cache.clear(); cacheBytes = 0; },
};
