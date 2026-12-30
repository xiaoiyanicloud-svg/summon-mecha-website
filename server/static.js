/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/static.js
   静态托管：allowlist、HTML 变体缓存、gzip/ETag、视频 Range/206。
   工厂按 root 创建；路由与启动逻辑留在 index.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { pipeline } = require('stream');
const dochead = require('./dochead');
const { isPublicStatic } = require('./public');
const { PUBLIC_HEADERS } = require('./security');
const { send, notModified } = require('./http');
const traffic = require('./traffic');

/* 部署辅助目录一律不许经 HTTP 读出。
   P1-4 起静态服务改为 allowlist：下面这些 denylist 只做纵深防御，真正的准入在
   isPublicStatic()；新增根文件不会再因为“忘了加黑名单”而自动公开。 */
const BLOCKED = ['/server/', '/_tools/', '/_scaffold-backup/', '/.shots/', '/.git/'];
/* _shot.html / _dbg.html 是截图与调试用的临时产物（.gitignore 里），
   既不是点文件也不在上面的前缀表里，不显式拦就会被公开抓取。
   .md / 点文件（.env、.dockerignore…）已由后缀与点文件规则统一拦掉，不必重复列举。 */
const BLOCKED_FILES = ['/dockerfile', '/docker-compose.yml', '/_shot.html', '/_dbg.html'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.pdf': 'application/pdf',
  '.webmanifest': 'application/manifest+json',
};

const GZIP_TYPES = /^text\/|application\/json|application\/xml|image\/svg/;

/* 404 页同样走 immutable 的公共 CSS，必须带内容版本；否则错误页第一次
   打开后，CSS 再更新也会被浏览器按一年缓存钉死。哈希与 bump 一样按 LF 归一。 */
function cssAssetUrl(name) {
  const file = path.join(__dirname, '..', 'assets', 'css', name);
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const hash = crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex').slice(0, 12);
  return '/assets/css/' + name + '?v=' + hash;
}
const BASE_CSS_URL = cssAssetUrl('base.css');
const SITE_CSS_URL = cssAssetUrl('site.css');

/* HTML 404 兜底页：样式走公共 CSS，避免为错误页单独保留 style-src 'unsafe-inline' */
const HTML_404 = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">'
  + '<meta name="robots" content="noindex">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
  + '<title>404 · SUMMON MECHA</title>'
  + '<link rel="stylesheet" href="' + BASE_CSS_URL + '"><link rel="stylesheet" href="' + SITE_CSS_URL + '">'
  + '</head><body class="error-404"><div class="error-card"><h1>404</h1><p>页面不存在或已移动</p>'
  + '<a href="/">返回首页</a></div></body></html>';

/* 只有这四个文档页需要按语言改写头部（正文本来就靠 JS 切三语）。
   首页三份是各自独立的静态页，头部本来就是对的。 */
const DOC_PAGES = { '/trust.html': 'trust', '/privacy.html': 'privacy', '/terms.html': 'terms', '/sla.html': 'sla' };
const HTML_CACHE_MAX = 32;

/* 解析单段 Range。返回 {start,end} / null（忽略，按 200 全量）/ 'unsatisfiable'。
   RFC 9110 的两种形态必须分开：
     bytes=100-199  显式区间
     bytes=-500     **最后 500 字节**（以前被当成 0-500，返回的是文件开头）
     bytes=100-     从 100 到末尾（本站单次封顶 1MB，避免一次拉走整段视频）
   多段（逗号）不支持：忽略 Range 发 200，是 RFC 允许的行为，不要假装 206。 */
function parseRange(header, size) {
  if (typeof header !== 'string' || size <= 0 || header.indexOf(',') >= 0) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  const a = m[1], b = m[2];
  if (a === '' && b === '') return null;
  if (a === '') {
    const n = parseInt(b, 10);
    if (!Number.isFinite(n)) return null;
    if (n === 0) return 'unsatisfiable';      // bytes=-0 没有字节可给
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = parseInt(a, 10);
  if (!Number.isFinite(start) || start >= size) return 'unsatisfiable';
  if (b === '') return { start: start, end: Math.min(start + 1024 * 1024 - 1, size - 1) };
  const end = Math.min(parseInt(b, 10), size - 1);
  if (!Number.isFinite(end) || start > end) return 'unsatisfiable';
  return { start: start, end: end };
}

function createStatic(root) {
  const ROOT = root;
  /* ── HTML 变体缓存 ──
     每个页面按语言（data-geo 注入值）生成两份：原始 Buffer 与预压缩 gzip。
     以前每个请求都要 readFile 60KB + gzip 一遍（实测首页 p50 15.6ms，其中大头是压缩）；
     命中缓存后只剩一次 statSync + writeHead。文件改动（mtime 变）自动重建。
     内存占用：7 个 HTML × 3 语言 × (原文件 + 约 1/4 的 gzip) ≈ 2MB 以内，可接受。 */
  const htmlCache = new Map();   // file -> { mtimeMs, size, i18nSig, byLang: { zh: {...} } }

  function buildHtmlVariant(file, st, geoLang, docPage, docLang, i18nSig, pc) {
    const content = fs.readFileSync(file, 'utf8');
    let injected = content.replace(/<html([^>]*)>/i, '<html$1 data-geo="' + geoLang + '">');
    /* 文档页：按目标语言改写标题、og 与 twitter 标签、html lang。
       爬虫与社交预览不执行 JS，不在这里改，英文链接的卡片永远是中文。 */
    if (docPage && docLang) injected = dochead.localize(injected, docPage, docLang).html;
    if (pc) injected = require('./pc-home').transform(injected, pc);
    const raw = Buffer.from(injected, 'utf8');
    let gz = null;
    try {
      const packed = zlib.gzipSync(raw, { level: 6 });
      if (packed.length < raw.length) gz = packed;
    } catch (e) { /* 压缩失败就只留原文 */ }
    return {
      raw: raw,
      gz: gz,
      /* ETag 必须含 i18n.js 版本：标题/描述变了而 HTML 没变时，
         旧 ETag 不能继续换到 304。 */
      etag: '"' + st.size.toString(36) + '-' + st.mtimeMs.toString(36) + '-' + geoLang + (docLang || '') + '-' + i18nSig + '"',
    };
  }

  function htmlVariant(file, st, geoLang, docPage, docLang, pc) {
    const key = geoLang + (docLang || '');
    const i18nSig = dochead.signature() + (pc ? '-' + pc.key : '');
    let entry = htmlCache.get(file);
    if (!entry || entry.mtimeMs !== st.mtimeMs || entry.size !== st.size || entry.i18nSig !== i18nSig) {
      entry = { mtimeMs: st.mtimeMs, size: st.size, i18nSig: i18nSig, byLang: Object.create(null) };
      htmlCache.set(file, entry);
      /* 上限只为理论上的内存失控兜底（页面数远超这个值时淘汰最早缓存的） */
      if (htmlCache.size > HTML_CACHE_MAX) {
        const oldest = htmlCache.keys().next().value;
        if (oldest !== file) htmlCache.delete(oldest);
      }
    }
    let v = entry.byLang[key];
    if (!v) {
      v = buildHtmlVariant(file, st, geoLang, docPage, docLang, i18nSig, pc);
      entry.byLang[key] = v;
    }
    return v;
  }

  /* 流式输出 + 错误兜底：读盘失败（文件在 stat 之后被删/被锁）时，
     createReadStream 会 emit 'error'；没人监听就是未捕获异常 → 进程退出。 */
  function streamOut(stream, res) {
    stream.on('error', function (e) {
      console.error('[static] stream', e.code || e.message);
      res.destroy();
    });
    res.on('close', function () { stream.destroy(); });
    stream.pipe(res);
  }

  /* 静态文件真正出流：HTML 注入语言、资源 gzip/ETag、视频 Range。
     与 serveStatic 拆开是为了让上层能用 try/catch 兜住同步错误。 */
  function sendFile(req, res, p, file, st) {
    const ext = path.extname(file).toLowerCase();
    const isAsset = p.startsWith('/assets/');

    /* HTML 页面：按访客来源注入语言提示（国内→中文，日本→日文，其余→英文）。 */
    if (ext === '.html' || ext === '') {
      const country = (req.headers['cf-ipcountry']
        || req.headers['x-vercel-ip-country']
        || req.headers['x-country-code'] || '').toUpperCase();
      const acceptLang = String(req.headers['accept-language'] || '').toLowerCase();
      let geoLang;
      if (['CN', 'HK', 'TW', 'MO'].indexOf(country) >= 0) geoLang = 'zh';
      else if (country === 'JP') geoLang = 'ja';
      else if (country) geoLang = 'en';
      else if (acceptLang.indexOf('zh') === 0) geoLang = 'zh';
      else if (acceptLang.indexOf('ja') === 0) geoLang = 'ja';
      else geoLang = 'en';

      /* 文档页的头部语言：**只在显式 ?lang= 时改写**，默认 URL 一个字节都不动。
         默认地址是 canonical 的中文页，hreflang 已经把 ?lang=en/ja 声明成独立变体；
         若按地域/Accept-Language 自动改写，不带该头的爬虫会看到"中文页 + 英文标题"，
         而没有 ?lang= 的访客浏览器里 JS 本来就会把标题切成对应语言。 */
      const docPage = DOC_PAGES[p.toLowerCase()] || null;
      let docLang = null;
      if (docPage) {
        let q = '';
        try { q = new URL(req.url, 'http://localhost').searchParams.get('lang') || ''; } catch (e) { /* noop */ }
        docLang = (q === 'en' || q === 'ja') ? q : null;   /* zh 就是原文，不必改写 */
      }

      /* 缓存里建变体可能抛（文件被删 / 编码异常），兜住，别让一个页面拖垮进程 */
      let v;
      try {
        const pc = /^\/(?:en\/|ja\/)?index\.html$/.test(p) ? require('./pc-home').settings(req) : null;
        v = htmlVariant(file, st, geoLang, docPage, docLang, pc);
      }
      catch (e) {
        console.error('[html]', p, e.code || e.message);
        return send(res, 500, { error: 'internal error' });
      }

      const vary = 'CF-IPCountry, Accept-Language, Accept-Encoding';
      if (req.headers['if-none-match'] === v.etag) {
        return notModified(res, { ETag: v.etag, 'Cache-Control': 'no-cache', 'Vary': vary });
      }

      const wantsGz = (req.headers['accept-encoding'] || '').includes('gzip');
      const useGz = !!(wantsGz && v.gz);
      const body = useGz ? v.gz : v.raw;

      const headers = Object.assign({
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': String(body.length),
        ETag: v.etag,
        'Cache-Control': 'no-cache',
        'Vary': vary,
      }, PUBLIC_HEADERS);
      if (useGz) headers['Content-Encoding'] = 'gzip';

      res.writeHead(200, headers);
      /* HEAD 也要走同一套头（Content-Length 按真实变体算），只是不发 body */
      if (req.method === 'HEAD') return res.end();
      traffic.record(req, p);
      return res.end(body);
    }

    /* HTML 引用带 ?v= 版本号，内容变更即换 URL —— 可以放心给超长 immutable 缓存 */
    const etag = '"' + st.size.toString(36) + '-' + st.mtimeMs.toString(36) + '"';
    const cacheControl = isAsset ? 'public, max-age=31536000, immutable' : 'no-cache';
    if (req.headers['if-none-match'] === etag) {
      /* Vary 必须和 200 保持一致：200 有 gzip/明文两个变体，304 不带 Vary
         会让共享缓存把某个变体错误复用给不支持的客户端。 */
      return notModified(res, { ETag: etag, 'Accept-Ranges': 'bytes', 'Cache-Control': cacheControl,
        'Vary': 'Accept-Encoding' });
    }
    const type = MIME[ext] || 'application/octet-stream';
    const headers = Object.assign({
      'Content-Type': type,
      ETag: etag,
      'Cache-Control': cacheControl,
      'Accept-Ranges': 'bytes',
    }, PUBLIC_HEADERS);

    /* Range/206：视频拖动进度条、移动端按需拉流。
       只对非压缩资源生效（gzip 分支在后面），单次默认最多 1MB。 */
    const range = parseRange(req.headers.range, st.size);
    if (range === 'unsatisfiable') {
      res.writeHead(416, Object.assign({ 'Content-Range': 'bytes */' + st.size }, PUBLIC_HEADERS));
      return res.end();
    }
    if (range) {
      res.writeHead(206, Object.assign({}, headers, {
        'Content-Range': 'bytes ' + range.start + '-' + range.end + '/' + st.size,
        'Content-Length': String(range.end - range.start + 1),
      }));
      return streamOut(fs.createReadStream(file, { start: range.start, end: range.end }), res);
    }

    if (req.method === 'HEAD') {
      headers['Content-Length'] = String(st.size);
      res.writeHead(200, headers);
      return res.end();
    }

    if (GZIP_TYPES.test(type) && (req.headers['accept-encoding'] || '').includes('gzip') && st.size > 1024) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
      res.writeHead(200, headers);
      return pipeline(fs.createReadStream(file), zlib.createGzip({ level: 6 }), res, function (e) {
        if (e) { console.error('[static]', p, e.code || e.message); res.destroy(); }
      });
    }

    headers['Content-Length'] = String(st.size);
    res.writeHead(200, headers);
    streamOut(fs.createReadStream(file), res);
  }

  function serveStatic(req, res, pathname) {
    let p;
    try { p = decodeURIComponent(pathname); } catch (e) { return send(res, 400, { error: 'bad path' }); }

    /* 空字节防御：/%%00 这类 URL 解码后会带 \0，path.join 之后 fs.stat 会**同步抛
       TypeError [ERR_INVALID_ARG_VALUE]**，而这里是请求回调 —— 一抛就是整个进程退出。
       任何扫描器随手一发就能打挂站点，必须在进 fs 之前拦掉。 */
    if (p.indexOf('\u0000') >= 0) return send(res, 400, { error: 'bad path' });

    if (p.endsWith('/')) p += 'index.html';

    /* 浏览器默认会来要 favicon；没有就给 logo，避免 404 噪声 */
    if (p === '/favicon.ico') p = '/assets/img/logo-mark.png';

    const lower = p.toLowerCase();
    /* 先 allowlist，再 denylist：不在公开清单里的路径连 fs.stat 都不做。
       `.md` / `.jsonl` / 点文件后面仍保留，是给 assets 内部未来误放文件做纵深防御。
       导航请求仍要拿到带样式的 HTML 404，而不是一段 JSON（否则用户看到裸文本）。 */
    if (!isPublicStatic(lower)) {
      if ((req.headers.accept || '').indexOf('text/html') >= 0) {
        return send(res, 404, HTML_404, { 'Content-Type': 'text/html; charset=utf-8' });
      }
      return send(res, 404, { error: 'not found' });
    }
    if (BLOCKED.some(function (b) { return lower.startsWith(b); }) ||
        BLOCKED_FILES.some(function (f) { return lower === f; }) ||
        /* 文档一律不对外：README.md 里写着 ADMIN_PASSWORD 的默认值，
           TEAM/STRATEGY/CREDITS 同理。用后缀通配而不是逐个列举，避免以后新增 .md 又漏掉。 */
        lower.endsWith('.md') || lower.endsWith('.jsonl') ||
        lower.includes('/..') || path.basename(lower).startsWith('.')) {
      return send(res, 404, { error: 'not found' });
    }

    const file = path.join(ROOT, p);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return send(res, 404, { error: 'not found' });

    /* fs.stat 遇到非法路径是同步抛错，不是回调 error —— 包一层，兜住所有边角输入 */
    let statPending = true;
    try {
      fs.stat(file, function (err, st) {
        statPending = false;
        if (err || !st.isFile()) {
          /* 浏览器导航类请求给 HTML 404 页，接口/资源类给 JSON */
          if ((req.headers.accept || '').indexOf('text/html') >= 0) {
            return send(res, 404, HTML_404, { 'Content-Type': 'text/html; charset=utf-8' });
          }
          return send(res, 404, { error: 'not found' });
        }
        sendFile(req, res, p, file, st);
      });
      statPending = false;
    } catch (e) {
      if (statPending) return send(res, 400, { error: 'bad path' });
      throw e;
    }
  }

  return { serveStatic };
}

module.exports = { createStatic, parseRange };
