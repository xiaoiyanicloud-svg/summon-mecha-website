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

const handleContact = require('./contact');
const handleRecommend = require('./recommend');
const handleAdmin = require('./admin');
const store = require('./store');

const PORT = parseInt(process.env.PORT || '8788', 10);
const ROOT = path.resolve(__dirname, '..');

/* 部署辅助目录一律不许经 HTTP 读出 */
const BLOCKED = ['/server/', '/_tools/', '/_scaffold-backup/', '/.shots/', '/.git/'];
/* _shot.html / _dbg.html 是截图与调试用的临时产物（.gitignore 里），
   既不是点文件也不在上面的前缀表里，不显式拦就会被公开抓取。 */
const BLOCKED_FILES = [
  '/team.md', '/dockerfile', '/.env', '/.dockerignore', '/.vercelignore',
  '/_shot.html', '/_dbg.html',
];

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

/* ── 安全响应头。CSP 里 style-src 'unsafe-inline' 是必需的：
      页面的图片槽位把 background-image 写在 style 属性上。 ── */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; media-src 'self'; connect-src 'self'; " +
    "font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
};

/* 管理后台与接口绝不允许进入任何搜索引擎索引 */
const NOINDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive' };

function send(res, status, body, headers) {
  /* Fix: API 响应统一带安全头（此前只有静态页有；nosniff/frame 拒绝对 JSON 同样该有） */
  const h = Object.assign(
    { 'Content-Type': 'application/json; charset=utf-8' },
    SECURITY_HEADERS,
    { 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" },
    headers || {}
  );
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

/* 内存限频：每 key 在 windowMs 内最多 max 次（重启即清零，够用） */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(function (t) { return now - t < windowMs; });
  if (arr.length >= max) { buckets.set(key, arr); return false; }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 10000) buckets.clear();   // 防止 Map 无限膨胀
  return true;
}

function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  if (typeof xf === 'string' && xf.length) return xf.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

/* ── 静态文件（gzip + ETag 协商缓存）── */
const GZIP_TYPES = /^text\/|application\/json|application\/xml|image\/svg/;

function serveStatic(req, res, pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch (e) { return send(res, 400, { error: 'bad path' }); }
  if (p.endsWith('/')) p += 'index.html';

  /* 浏览器默认会来要 favicon；没有就给 logo，避免 404 噪声 */
  if (p === '/favicon.ico') p = '/assets/img/logo-mark.png';

  const lower = p.toLowerCase();
  if (BLOCKED.some(function (b) { return lower.startsWith(b); }) ||
      BLOCKED_FILES.some(function (f) { return lower === f; }) ||
      /* 文档一律不对外：README.md 里写着 ADMIN_PASSWORD 的默认值，
         TEAM/STRATEGY/CREDITS 同理。用后缀通配而不是逐个列举，避免以后新增 .md 又漏掉。 */
      lower.endsWith('.md') || lower.endsWith('.jsonl') ||
      lower.includes('/..') || path.basename(p).startsWith('.')) {
    return send(res, 404, { error: 'not found' });
  }

  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) return send(res, 404, { error: 'not found' });

  fs.stat(file, function (err, st) {
    if (err || !st.isFile()) {
      /* 浏览器导航类请求给 HTML 404 页，接口/资源类给 JSON */
      if ((req.headers.accept || '').indexOf('text/html') >= 0) {
        return send(res, 404, HTML_404, { 'Content-Type': 'text/html; charset=utf-8' });
      }
      return send(res, 404, { error: 'not found' });
    }
    const ext = path.extname(file).toLowerCase();
    const isAsset = p.startsWith('/assets/');

    /* HTML 页面：按访客来源注入语言提示（国内→中文，日本→日文，其余→英文）。
       判定依据：CDN 国家头（Cloudflare / Vercel 等会带）优先，
       没有则按 Accept-Language 降级近似。用户手动切过语言则前端以其为准。 */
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

      return fs.readFile(file, 'utf8', function (err, content) {
        if (err) return send(res, 404, { error: 'not found' });
        /* ETag 必须带上语言变体，否则不同国家的访客会互相命中对方的 304 缓存 */
        const etagH = '"' + st.size.toString(36) + '-' + st.mtimeMs.toString(36) + '-' + geoLang + '"';
        if (req.headers['if-none-match'] === etagH) {
          return notModified(res, { ETag: etagH, 'Cache-Control': 'no-cache',
            'Vary': 'CF-IPCountry, Accept-Language' });
        }
        const injected = content.replace(/<html([^>]*)>/i,
          '<html$1 data-geo="' + geoLang + '">');
        const buf = Buffer.from(injected, 'utf8');
        const headers = Object.assign({
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': Buffer.byteLength(injected),
          ETag: etagH,
          'Cache-Control': 'no-cache',
          'Vary': 'CF-IPCountry, Accept-Language',
        }, SECURITY_HEADERS);
        if ((req.headers['accept-encoding'] || '').includes('gzip')) {
          headers['Content-Encoding'] = 'gzip';
          delete headers['Content-Length'];
          res.writeHead(200, headers);
          zlib.gzip(buf, function (e2, gz) { if (e2 || gz.length >= buf.length) return res.end(buf); res.end(gz); });
        } else {
          res.writeHead(200, headers);
          res.end(buf);
        }
      });
    }

    /* HTML 引用带 ?v= 版本号，内容变更即换 URL —— 可以放心给超长 immutable 缓存，
       这是 LCP/回访速度最直接的杠杆 */
    const etag = '"' + st.size.toString(36) + '-' + st.mtimeMs.toString(36) + '"';
    if (req.headers['if-none-match'] === etag) {
      return notModified(res, { ETag: etag, 'Accept-Ranges': 'bytes',
        'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache' });
    }
    const type = MIME[ext] || 'application/octet-stream';
    const headers = Object.assign({
      'Content-Type': type,
      ETag: etag,
      'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Accept-Ranges': 'bytes',
    }, SECURITY_HEADERS);

    /* Range/206：视频拖动进度条、移动端按需拉流。
       只对非压缩资源生效（gzip 分支在后面），单次默认最多 1MB，防止一次拖动拉全片。 */
    const range = req.headers.range;
    if (range && /^bytes=\d*-\d*$/.test(range)) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      let start = 0, end = st.size - 1;
      if (m[1] !== '') start = parseInt(m[1], 10);
      if (m[2] !== '') end = Math.min(parseInt(m[2], 10), st.size - 1);
      else if (m[1] !== '') end = Math.min(start + 1024 * 1024 - 1, st.size - 1);
      if (isNaN(start) || start > end || start >= st.size) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + st.size });
        return res.end();
      }
      res.writeHead(206, Object.assign({}, headers, {
        'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size,
        'Content-Length': end - start + 1,
      }));
      return fs.createReadStream(file, { start: start, end: end }).pipe(res);
    }

    if (GZIP_TYPES.test(type) && (req.headers['accept-encoding'] || '').includes('gzip') && st.size > 1024) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
      delete headers['Content-Length'];
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      headers['Content-Length'] = st.size;
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(res);
    }
  });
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

/* ── 路由 ── */
const server = http.createServer(function (req, res) {
  let pathname;
  try { pathname = new URL(req.url, 'http://x').pathname; }
  catch (e) { return send(res, 400, { error: 'bad url' }); }

  /* API（限频对公网部署建议再套一层网关/CDN 限流） */
  if (pathname === '/api/health' && req.method === 'GET') {
    let leads = 0;
    try { leads = store.readLeads().length; } catch (e) { /* noop */ }
    return send(res, 200, {
      ok: true,
      version: '2.0.0',
      uptime: Math.round(process.uptime()),
      leads: leads,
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
      settings: Object.assign({}, base, { ai: { llmEnabled: !!process.env.LLM_API_KEY } }),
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
    return handleAdmin(req, res, pathname);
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
    if (!rateLimit('c:' + clientIp(req),
        parseInt(process.env.CONTACT_RATE_MAX || '5', 10), 3600000)) {
      return send(res, 429, { error: 'too many requests' });
    }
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
    if (!rateLimit('log:' + clientIp(req), 20, 60000)) {
      return send(res, 429, { error: 'too many' });
    }
    return readJson(req, 8 * 1024)
      .then(function (body) {
        const msgs = Array.isArray(body.msgs) ? body.msgs.slice(0, 10) : [];
        if (msgs.length) {
          const dir = path.join(store.DATA_DIR);
          fs.mkdirSync(dir, { recursive: true });
          msgs.forEach(function (m) {
            store.appendFileCapped(require('path').join(dir, 'errors.jsonl'), JSON.stringify({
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
    if (!rateLimit('r:' + clientIp(req),
        parseInt(process.env.RECOMMEND_RATE_MAX || '30', 10), 60000)) {
      return send(res, 429, { error: 'too many requests' });
    }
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
    res.writeHead(301, { Location: pathname + '/' });
    return res.end();
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(res, 405, { error: 'method not allowed' });
  }
  serveStatic(req, res, pathname);
});

/* B5: 数据备份 —— 启动时 + 每 24h，把 leads.jsonl 复制为带日期快照 */
const storeMod = require('./store');
function backupLeads() {
  try {
    const src = require('path').join(storeMod.DATA_DIR, 'leads.jsonl');
    if (fs.existsSync(src)) {
      const dir = require('path').join(storeMod.DATA_DIR, 'backup');
      fs.mkdirSync(dir, { recursive: true });
      const dst = require('path').join(dir, 'leads-' + new Date().toISOString().slice(0, 10) + '.jsonl');
      if (!fs.existsSync(dst)) fs.copyFileSync(src, dst);
      storeMod.pruneBackups(dir, 30);   // T3: 只保留最近 30 份
    }
  } catch (e) { console.error('[backup]', e.message); }
}
backupLeads();
setInterval(backupLeads, 24 * 3600 * 1000);

server.listen(PORT, function () {
  console.log('SUMMON MECHA server → http://localhost:' + PORT);
  console.log('管理后台         → http://localhost:' + PORT + '/admin');
  if (!process.env.ADMIN_PASSWORD) {
    console.warn('⚠ 未设置 ADMIN_PASSWORD，管理后台使用默认口令 "summon2026" —— 公网部署前务必在 .env 中修改！');
  }
});
