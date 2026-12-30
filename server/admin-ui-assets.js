/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-ui-assets.js
   后台 UI 静态资源：内容版本、CSS/登录脚本/控制台脚本的登记与读取。
   鉴权失败返回 false，由 admin.js 的统一会话门继续处理。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const auth = require('./auth');
const security = require('./security');
const { send, sameOrigin } = require('./admin-shared');

/* 后台 UI 静态资源：CSS/登录脚本必须在未登录时也能取到；app.js 是控制台代码，
   只允许已登录会话取，避免未登录访客直接拿走整份后台端点/界面逻辑。 */
const UI_ASSETS = {
  '/admin/app.css': { file: 'app.css', type: 'text/css; charset=utf-8' },
  '/admin/login.js': { file: 'login.js', type: 'text/javascript; charset=utf-8' },
  '/admin/app-core.js': { file: 'app-core.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-dash.js': { file: 'app-dash.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-leads.js': { file: 'app-leads.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-solutions.js': { file: 'app-solutions.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-rules.js': { file: 'app-rules.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-products.js': { file: 'app-products.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-logs.js': { file: 'app-logs.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-settings.js': { file: 'app-settings.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-retirement.js': { file: 'app-retirement.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8', auth: true },
};
const uiAssetCache = new Map();
let uiAssetVersion = '';

function readAsset(file) {
  if (uiAssetCache.has(file)) return uiAssetCache.get(file);
  try {
    const body = fs.readFileSync(path.join(__dirname, 'admin-ui', file));
    uiAssetCache.set(file, body);
    return body;
  } catch (e) {
    console.error('[admin-ui]', file, e.code || e.message);
    return null;
  }
}

/* 所有后台 UI 文件共用一个内容版本：CSS、登录脚本、入口和按需 tab 模块
   使用同一个 ?v=，任何文件变化都会整体失效，避免入口与动态 import 版本不一致。 */
function getAssetVersion() {
  if (uiAssetVersion) return uiAssetVersion;
  const hash = crypto.createHash('sha256');
  Object.keys(UI_ASSETS).sort().forEach(function (pathname) {
    const body = readAsset(UI_ASSETS[pathname].file);
    hash.update(pathname).update('\0');
    hash.update(body || Buffer.from('missing'));
    hash.update('\0');
  });
  uiAssetVersion = hash.digest('hex').slice(0, 12);
  return uiAssetVersion;
}

function assetUrl(pathname) {
  if (!UI_ASSETS[pathname]) return pathname;
  return pathname + '?v=' + getAssetVersion();
}

function requestVersion(req) {
  try { return new URL(req.url, 'http://localhost').searchParams.get('v') || ''; }
  catch (e) { return ''; }
}

function serveUiAsset(req, res, pathname) {
  const spec = UI_ASSETS[pathname];
  if (!spec) return false;
  /* 需要会话的资源不在这里直接 401：返回 false 后走统一鉴权，
     这样同源校验、错误响应格式和 API 完全一致。 */
  if (spec.auth && (!sameOrigin(req) || !auth.verifyToken(auth.tokenOf(req)))) return false;
  const body = readAsset(spec.file);
  if (!body) {
    send(res, 500, { error: 'ui asset missing' });
    return true;
  }
  const versioned = requestVersion(req) === getAssetVersion();
  const cache = versioned
    ? (spec.auth ? 'private, max-age=31536000, immutable' : 'public, max-age=31536000, immutable')
    : 'no-store';
  res.writeHead(200, Object.assign({}, security.PUBLIC_HEADERS, {
    'Content-Type': spec.type,
    'Cache-Control': cache,
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }));
  res.end(body);
  return true;
}

module.exports = {
  UI_ASSETS: UI_ASSETS,
  assetUrl: assetUrl,
  getAssetVersion: getAssetVersion,
  serveUiAsset: serveUiAsset,
};
