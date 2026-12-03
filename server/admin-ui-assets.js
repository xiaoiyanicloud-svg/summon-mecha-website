/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-ui-assets.js
   后台 UI 静态资源：CSS、登录脚本、控制台脚本的登记与读取。
   鉴权失败返回 false，由 admin.js 的统一会话门继续处理。
   ═══════════════════════════════════════════════════════════ */
'use strict';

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
  '/admin/app-logs.js': { file: 'app-logs.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-settings.js': { file: 'app-settings.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8', auth: true },
};
const uiAssetCache = new Map();

function serveUiAsset(req, res, pathname) {
  const spec = UI_ASSETS[pathname];
  if (!spec) return false;
  /* 需要会话的资源不在这里直接 401：返回 false 后走统一鉴权，
     这样同源校验、错误响应格式和 API 完全一致。 */
  if (spec.auth && (!sameOrigin(req) || !auth.verifyToken(auth.tokenOf(req)))) return false;
  let body = uiAssetCache.get(spec.file);
  if (!body) {
    try { body = fs.readFileSync(path.join(__dirname, 'admin-ui', spec.file)); }
    catch (e) {
      console.error('[admin-ui]', spec.file, e.code || e.message);
      send(res, 500, { error: 'ui asset missing' });
      return true;
    }
    uiAssetCache.set(spec.file, body);
  }
  res.writeHead(200, Object.assign({}, security.PUBLIC_HEADERS, {
    'Content-Type': spec.type,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }));
  res.end(body);
  return true;
}

module.exports = {
  UI_ASSETS: UI_ASSETS,
  serveUiAsset: serveUiAsset,
};
