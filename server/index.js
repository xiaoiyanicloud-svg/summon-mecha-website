/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/index.js
   零依赖 Node ≥18 静态托管 + API 服务
   启动：node server/index.js   （或见根目录 Dockerfile）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pipeline } = require('stream');

const handleContact = require('./contact');
const handleRecommend = require('./recommend');
const handleAdmin = require('./admin');
const store = require('./store');
const dochead = require('./dochead');
const auth = require('./auth');
const limits = require('./limits');
const config = require('./config');
const instance = require('./instance');
const { clientIp, TRUST_PROXY, TRUST_PROXY_HOPS, TRUST_PROXY_HEADER } = require('./net');
const { isPublicStatic } = require('./public');
const { PUBLIC_HEADERS: SECURITY_HEADERS } = require('./security');

const PORT = config.PORT;
const ROOT = path.resolve(__dirname, '..');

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
  '.webmanifest': 'application/manifest+json',
};

/* ── 安全响应头在 security.js：公共页、后台、JSON 各一套，避免漂移。
      公共 CSP 的 style-src 'unsafe-inline' 是必需的：页面图片槽位用 style 属性。 ── */

/* 管理后台与接口绝不允许进入任何搜索引擎索引 */
const NOINDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive' };

function send(res, status, body, headers) {
  /* 修：JSON 接口与 HTML 页面必须用两套 CSP。
     default-src 'none' 只适合纯数据响应；一旦 HTML（比如 404 兜底页）套上它，
     页内 <style> 会被拦掉，用户看到的是无样式的裸文本。这里按 Content-Type 分流。 */
  const isHtml = /^text\/html/i.test(String((headers && headers['Content-Type']) || ''));
  const h = Object.assign(
    { 'Content-Type': 'application/json; charset=utf-8' },
    SECURITY_HEADERS,
    isHtml ? {} : { 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" },
    headers || {}
  );
  if (res.headersSent) return res.end();
  res.writeHead(status, h);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

/* 304 专用：协商缓存命中时只能回 ETag / Cache-Control 这类元信息。
   绝对不能再走 send() —— send() 会把 CSP 强制改成 default-src 'none'（那是给
   JSON 接口用的），而浏览器收到 304 后会用它合并/覆盖缓存里那份文档的 CSP，
   结果整页样式、脚本、图片全被 default-src 'none' 拦掉（点语言切换必现）。 */
function notModified(res, extra) {
  const h = Object.assign({}, SECURITY_HEADERS, extra || {});
  res.writeHead(304, h);
  res.end();
}

/* 读取 JSON body，超限直接断 */
function readJson(req, limit) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (c) {
      size += c.length;
      if (size > limit) { reject(new Error('PAYLOAD_TOO_LARGE')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new Error('BAD_JSON')); }
    });
    req.on('error', reject);
  });
}

/* 限频：单桶用 limits.hit，双桶（每 IP + 全局）用 limits.pair。
   全局桶防的是"换 IP 就等于没限频"；它对正常流量来说应当永远打不满
   （阈值设在峰值数倍），一旦打满就是攻击或配置错误，应该 429 并在日志里看见。 */
const ipOf = (req) => clientIp(req);
const gate = (res, scope, req, perIpMax, windowMs, globalMax) => {
  const why = limits.pair(scope, ipOf(req), perIpMax, windowMs, globalMax);
  if (!why) return false;
  send(res, 429, { error: why === 'global' ? 'too many requests (global)' : 'too many requests' });
  return true;
};

/* ── 静态文件（gzip + ETag 协商缓存）── */
const GZIP_TYPES = /^text\/|application\/json|application\/xml|image\/svg/;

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

/* ── HTML 变体缓存 ──
   每个页面按语言（data-geo 注入值）生成两份：原始 Buffer 与预压缩 gzip。
   以前每个请求都要 readFile 60KB + gzip 一遍（实测首页 p50 15.6ms，其中大头是压缩）；
   命中缓存后只剩一次 statSync + writeHead。文件改动（mtime 变）自动重建。
   内存占用：7 个 HTML × 3 语言 × (原文件 + 约 1/4 的 gzip) ≈ 2MB 以内，可接受。 */
const htmlCache = new Map();   // file -> { mtimeMs, size, i18nSig, byLang: { zh: {...} } }
const HTML_CACHE_MAX = 32;

/* 只有这四个文档页需要按语言改写头部（正文本来就靠 JS 切三语）。
   首页三份是各自独立的静态页，头部本来就是对的。 */
const DOC_PAGES = { '/trust.html': 'trust', '/privacy.html': 'privacy', '/terms.html': 'terms', '/sla.html': 'sla' };

function buildHtmlVariant(file, st, geoLang, docPage, docLang, i18nSig) {
  const content = fs.readFileSync(file, 'utf8');
  let injected = content.replace(/<html([^>]*)>/i, '<html$1 data-geo="' + geoLang + '">');
  /* 文档页：按目标语言改写标题、og 与 twitter 标签、html lang。
     爬虫与社交预览不执行 JS，不在这里改，英文链接的卡片永远是中文。 */
  if (docPage && docLang) injected = dochead.localize(injected, docPage, docLang).html;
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

function htmlVariant(file, st, geoLang, docPage, docLang) {
  const key = geoLang + (docLang || '');
  const i18nSig = dochead.signature();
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
    v = buildHtmlVariant(file, st, geoLang, docPage, docLang, i18nSig);
    entry.byLang[key] = v;
  }
  return v;
}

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
    if (['CN', 'HK', 'TW', 'MO', 'SG'].indexOf(country) >= 0) geoLang = 'zh';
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
    try { v = htmlVariant(file, st, geoLang, docPage, docLang); }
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
    }, SECURITY_HEADERS);
    if (useGz) headers['Content-Encoding'] = 'gzip';

    res.writeHead(200, headers);
    /* HEAD 也要走同一套头（Content-Length 按真实变体算），只是不发 body */
    if (req.method === 'HEAD') return res.end();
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
  }, SECURITY_HEADERS);

  /* Range/206：视频拖动进度条、移动端按需拉流。
     只对非压缩资源生效（gzip 分支在后面），单次默认最多 1MB。 */
  const range = parseRange(req.headers.range, st.size);
  if (range === 'unsatisfiable') {
    res.writeHead(416, Object.assign({ 'Content-Range': 'bytes */' + st.size }, SECURITY_HEADERS));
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

/* HTML 404 兜底页 */
const HTML_404 = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">'
  + '<meta name="robots" content="noindex">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
  + '<title>404 · SUMMON MECHA</title><style>'
  + 'body{font-family:system-ui,sans-serif;background:#f5f7fa;color:#1c1f26;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}'
  + '.c{text-align:center}h1{font-size:64px;margin:0;color:#2F80FF}p{color:#667085;margin:12px 0 24px}'
  + 'a{display:inline-block;padding:10px 24px;background:#2F80FF;color:#fff;border-radius:8px;text-decoration:none}'
  + '</style></head><body><div class="c"><h1>404</h1><p>页面不存在或已移动</p>'
  + '<a href="/">返回首页</a></div></body></html>';

/* ── 路由 ──
   整个请求处理包在 try/catch 里：handler 里任何同步抛错（第三方库、边角输入）
   都只影响这一个请求，返回 500，绝不升级成进程退出。 */
const server = http.createServer(function (req, res) {
  try {
    route(req, res);
  } catch (e) {
    console.error('[fatal-request]', req.method, req.url, e);
    try {
      if (!res.headersSent) send(res, 500, { error: 'internal error' });
      else res.destroy();
    } catch (e2) { /* 连接已断 */ }
  }
});

function route(req, res) {
  let pathname;
  try { pathname = new URL(req.url, 'http://x').pathname; }
  catch (e) { return send(res, 400, { error: 'bad url' }); }

  /* API（限频对公网部署建议再套一层网关/CDN 限流） */
  if (pathname === '/api/health' && req.method === 'GET') {
    let leads = 0;
    try { leads = store.leadCount(); } catch (e) { /* noop */ }
    /* 归档只报「几份、多少字节」。走 1 秒缓存：每请求 readdir+stat 在 20 并发下
       能把 p95 顶高几十毫秒，而归档只在轮换时变。 */
    let archFiles = 0, archBytes = 0;
    try {
      const s = store.archiveSummary();
      archFiles = s.files; archBytes = s.bytes;
    } catch (e) { /* noop */ }
    return send(res, 200, {
      ok: true,
      version: '2.0.0',
      uptime: Math.round(process.uptime()),
      leads: leads,
      leadsBytes: (function () { try { return store.leadsBytes(); } catch (e) { return 0; } })(),
      /* 轮换后热文件会从 N 行掉到 1 行，只报 leads 会让人以为数据没了 */
      archives: archFiles,
      archivedBytes: archBytes,
      /* 残缺/截断行数：恒为 0 才正常，非 0 意味着丢过单（以前是静默的） */
      tornLines: (function () { try { return store.tornLineCount(); } catch (e) { return 0; } })(),
      /* 历史累计隔离的半截行数（重启不清零）：>0 说明至少崩过一次 */
      quarantined: (function () { try { return store.quarantineCount(); } catch (e) { return 0; } })(),
      /* off = 有人关了 fsync，掉电会丢最后几行；生产上看到 off 应当报警 */
      fsync: (function () { try { return store.fsyncMode(); } catch (e) { return 'unknown'; } })(),
      fatals: fatalCount,
      trustProxy: TRUST_PROXY,
      trustProxyHops: TRUST_PROXY ? TRUST_PROXY_HOPS : 0,
      trustProxyHeader: TRUST_PROXY ? TRUST_PROXY_HEADER : 'none',
      /* 口令现状：algo=scrypt 才正常；legacy sha256 / env / default 都应该被看见 */
      auth: (function () { try { return auth.status(); } catch (e) { return { algo: 'unknown' }; } })(),
      memory: Math.round(process.memoryUsage().rss / 1048576) + 'MB',
      ts: new Date().toISOString(),
    });
  }

  /* 公开只读：扩展配置（管理后台维护，前端/合作方可消费）。
     ai.llmEnabled 是服务端按环境变量派生的运行时状态，刻意不落盘、也不进
     /api/admin/settings —— 后台那个原样 JSON 文本框会把读到的内容再写回去，
     一旦带上它就会持久化成一份与 env 相矛盾的过期副本。 */
  if (pathname === '/api/settings' && req.method === 'GET') {
    const stored = store.readJson('settings.json', {});
    const base = (stored && typeof stored === 'object' && !Array.isArray(stored)) ? stored : {};
    return send(res, 200, {
      settings: Object.assign({}, base, { ai: { llmEnabled: !!config.LLM_API_KEY } }),
    });
  }

  /* 公开只读：场景方案卡（后台「场景方案」编辑，前台轮播动态渲染） */
  if (pathname === '/api/content/solutions' && req.method === 'GET') {
    return send(res, 200, { solutions: require('./content').getSolutions() });
  }

  /* 管理后台（登录 + 会话内 API + 页面） */
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin/login'
      || pathname.startsWith('/api/admin/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    /* handleAdmin 是 async：不做 catch 的话内部异常会变成 unhandledRejection */
    return handleAdmin(req, res, pathname).catch(function (e) {
      console.error('[admin]', e);
      if (!res.headersSent) send(res, 500, { error: 'internal error' });
      else res.destroy();
    });
  }

  /* 公开 API 允许跨域：file:// 本地打开的官网也能把线索提交到本服务
     （仅限这两个只写端点；预检 OPTIONS 直接放行） */
  if (pathname === '/api/contact' || pathname === '/api/recommend') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }

  if (pathname === '/api/contact' && req.method === 'POST') {
    if (gate(res, 'c', req,
        config.CONTACT_RATE_MAX, 3600000,
        config.CONTACT_GLOBAL_MAX)) return;
    return readJson(req, 16 * 1024)
      .then(function (body) { return handleContact(body, req); })
      .then(function (r) { send(res, r.status, r.body); })
      .catch(function (e) {
        if (e.message === 'BAD_JSON' || e.message === 'PAYLOAD_TOO_LARGE') return send(res, 400, { error: 'bad request' });
        console.error('[contact]', e);
        send(res, 500, { error: 'internal error' });
      });
  }

  /* D3: 前端错误上报（填补"后端挂了无感知"的反向盲区：前端 JS 故障可观测） */
  if (pathname === '/api/log' && req.method === 'POST') {
    if (gate(res, 'log', req, 20, 60000, config.LOG_GLOBAL_MAX)) return;
    return readJson(req, 8 * 1024)
      .then(function (body) {
        const msgs = Array.isArray(body.msgs) ? body.msgs.slice(0, 10) : [];
        if (msgs.length) {
          const dir = store.DATA_DIR;
          fs.mkdirSync(dir, { recursive: true });
          msgs.forEach(function (m) {
            store.appendFileCapped(path.join(dir, 'errors.jsonl'), JSON.stringify({
              at: new Date().toISOString(),
              msg: String(m.msg || '').slice(0, 300),
              src: String(m.src || '').slice(0, 200),
              page: String(m.page || '').slice(0, 120),
              lang: String(m.lang || '').slice(0, 8),
            }) + '\n', 5 * 1024 * 1024);
          });
        }
        send(res, 204, '');
      })
      .catch(function () { send(res, 400, { error: 'bad' }); });
  }

  if (pathname === '/api/recommend' && req.method === 'POST') {
    if (gate(res, 'r', req,
        config.RECOMMEND_RATE_MAX, 60000,
        config.RECOMMEND_GLOBAL_MAX)) return;
    return readJson(req, 4 * 1024)
      .then(function (body) { return handleRecommend(body); })
      .then(function (r) { send(res, 200, r); })
      .catch(function (e) {
        if (e.message === 'BAD_JSON' || e.message === 'PAYLOAD_TOO_LARGE') return send(res, 400, { error: 'bad request' });
        console.error('[recommend]', e);
        send(res, 500, { error: 'internal error' });
      });
  }

  if (pathname.startsWith('/api/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return send(res, 404, { error: 'not found' });
  }

  /* 路径版语言页：无斜杠形式 301 到带斜杠（统一相对资源基准）。
     /en/ /ja/ 本身由 serveStatic 命中 en/index.html、ja/index.html。 */
  if (pathname === '/en' || pathname === '/ja') {
    res.writeHead(301, Object.assign({ Location: pathname + '/' }, SECURITY_HEADERS));
    return res.end();
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(res, 405, { error: 'method not allowed' });
  }
  serveStatic(req, res, pathname);
}

/* B5: 数据备份 —— 启动时 + 每 24h，把 leads + 配置 + 口令哈希整体打成快照。
   快照本身是异步的（fs.promises 复制 + fsync 走线程池），主循环不再为它停顿；
   放在 listen 之后、且再等 3 秒，是为了避开首个请求的冷解析。 */
async function backupData() {
  try {
    const r = await store.snapshotData();
    if (r.skipped) return;
    console.log('[backup] 快照 ' + r.files + ' 个文件 → ' + path.relative(store.DATA_DIR, r.dir));
    if (r.files === 0) console.warn('[backup] 一个文件都没复制成功，请检查 DATA_DIR 权限');
  } catch (e) { console.error('[backup]', e.message); }
}
setInterval(function () { backupData(); }, 24 * 3600 * 1000).unref();

/* ── 最后一道防线 ──
   这是个无状态静态服务：单个请求的异常没有理由拖死整站，所以先记日志、继续服务。
   但"永远硬撑"是错的 —— 异常可能发生在写盘中途，进程状态未必还一致。
   因此计数：1 分钟内累计 5 次就直接退出，交给 Docker / systemd / 计划任务干净重启。
   计数同时暴露在 /api/health 的 fatals 字段上，监控能看到"它在硬撑"。 */
let fatalCount = 0;
let fatalFirstAt = 0;
const FATAL_LIMIT = config.FATAL_LIMIT;
const FATAL_WINDOW = 60 * 1000;

function onFatal(kind, e) {
  const now = Date.now();
  if (!fatalFirstAt || now - fatalFirstAt > FATAL_WINDOW) { fatalFirstAt = now; fatalCount = 0; }
  fatalCount++;
  console.error('[' + kind + ']', e && e.stack ? e.stack : e);
  if (fatalCount >= FATAL_LIMIT) {
    console.error('[fatal] ' + FATAL_WINDOW / 1000 + ' 秒内第 ' + fatalCount + ' 次未捕获异常，主动退出等待重启');
    process.exit(1);
  }
}
process.on('uncaughtException', function (e) { onFatal('uncaught', e); });
process.on('unhandledRejection', function (e) { onFatal('unhandledRejection', e); });

server.on('error', function (e) {
  if (e.code === 'EADDRINUSE') {
    console.error('端口 ' + PORT + ' 已被占用：可能已经有一个实例在跑。');
    console.error('先访问 http://localhost:' + PORT + '/ 确认，或换端口：PORT=8789 node server/index.js');
  } else {
    console.error('[server]', e);
  }
  process.exit(1);
});

/* 生产模式没有可用后台口令（env 或 admin.json）时拒绝启动。
   本地开发保留默认口令，首次运行不被挡；公网默认口令等于没有认证。 */
let authSource = 'unknown';
try {
  authSource = auth.assertConfigured().source;
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}

/* 单实例锁必须在 store.init() 之前拿到：启动修复会移动/截断线索文件，
   两个进程同时做就会互相踩。锁只约束同一台机器的同一个 DATA_DIR。 */
let lockHandle = null;
try {
  lockHandle = instance.acquire(store.DATA_DIR);
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}
process.once('exit', function () { instance.release(lockHandle); });

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('[instance] 收到 ' + signal + '，停止监听并释放单实例锁');
  server.close(function () {
    instance.release(lockHandle);
    process.exit(0);
  });
  setTimeout(function () {
    instance.release(lockHandle);
    process.exit(0);
  }, 3000).unref();
}
process.on('SIGINT', function () { shutdown('SIGINT'); });
process.on('SIGTERM', function () { shutdown('SIGTERM'); });

/* 启动修复必须在收流量之前：把上次 kill -9 / 掉电留下的半截行隔离掉，
   否则新线索会直接追加在它后面，两条粘成一条坏行。 */
try {
  store.init();
} catch (e) {
  instance.release(lockHandle);
  console.error('✗ 数据目录初始化失败：' + e.message);
  process.exit(1);
}

server.listen(PORT, function () {
  console.log('SUMMON MECHA server → http://localhost:' + PORT);
  console.log('管理后台         → http://localhost:' + PORT + '/admin');
  if (authSource === 'default') {
    console.warn('⚠ 未设置 ADMIN_PASSWORD，当前为 development，管理后台使用默认口令 "summon2026"；生产模式会拒绝启动。');
  }
  if (!TRUST_PROXY) {
    console.warn('⚠ 未设置 TRUST_PROXY：直接暴露公网时这是对的（不认伪造的 X-Forwarded-For）；' +
      '但若跑在 Nginx / Vercel / Cloudflare 后面，请设 TRUST_PROXY=1，否则所有访客会被当成同一个 IP，限频会把全站锁死。');
  }
  console.log('线索文件         → ' + (store.leadsBytes() / 1048576).toFixed(2) + 'MB（上限 ' +
    (config.LEADS_MAX_BYTES / 1048576).toFixed(0) +
    'MB，超出自动归档到 server/data/archive/）');

  /* 端口已经可用之后再打快照，并再等 3 秒避开首个请求的冷解析。
     快照本身异步（线程池），不会再出现"复制 2 秒整站停摆"。 */
  setTimeout(backupData, 3000);
});
