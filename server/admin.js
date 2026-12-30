/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin.js
   管理后台入口：登录、会话门、按域分发；UI 资源委托 admin-ui-assets.js。
   公共响应/body 见 admin-shared.js；规则校验见 admin-rules.js；
   线索/数据/配置路由分别见 admin-leads.js / admin-data.js / admin-config.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const auth = require('./auth');
const store = require('./store');
const ui = require('./admin-ui');
const { clientIp } = require('./net');
const { send, html, loginGate, sameOrigin, sessionCookie, logAct, readBody } = require('./admin-shared');
const { serveUiAsset } = require('./admin-ui-assets');
const legacy = require('./legacy-retirement');
const leads = require('./admin-leads');
const analytics = require('./admin-analytics');
const data = require('./admin-data');
const backups = require('./admin-backups');
const config = require('./admin-config');
const aiAdmin = require('./admin-ai');
const products = require('./admin-products');
const advisorAdmin = require('./advisor/admin');
const DATA_DIR_LOG = store.DATA_DIR;

module.exports = async function handleAdmin(req, res, pathname) {
  if (serveUiAsset(req, res, pathname)) return;
  const ip = clientIp(req);

  /* ── 登录（无需会话）── */
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const gate = loginGate(ip);
    if (gate) {
      logAct(ip, 'login_blocked', gate);
      return send(res, 429, { error: gate === 'global'
        ? '全站登录尝试过多，请稍后再试（本机 / SSH 隧道不受此限）'
        : '尝试过多，请 15 分钟后再试' });
    }
    const body = await readBody(req, res, 4096);
    if (body === null) return true;
    const okPw = await auth.checkPassword(String(body.password || ''));
    try {
      fs.mkdirSync(DATA_DIR_LOG, { recursive: true });
      store.appendFileCapped(path.join(DATA_DIR_LOG, 'admin-log.jsonl'),
        JSON.stringify({ at: new Date().toISOString(), ip: ip, action: 'login', ok: okPw }) + String.fromCharCode(10), 2 * 1024 * 1024);
    } catch (e) { /* noop */ }
    if (!okPw) {
      return send(res, 403, { error: '口令不对' });
    }
    const token = auth.mintToken();
    return send(res, 200, { ok: true }, {
      'Set-Cookie': sessionCookie(req, token, 12 * 3600),
    });
  }

  if (pathname === '/admin/login') {
    const nonce = crypto.randomBytes(16).toString('hex');
    return html(res, ui.loginPage(nonce), nonce);
  }

  /* ── 以下全部要会话 ── */
  if (!sameOrigin(req)) return send(res, 403, { error: 'cross-origin blocked' });
  const token = auth.tokenOf(req);
  const authed = auth.verifyToken(token);
  if (!authed) {
    if (pathname === '/admin' || pathname === '/admin/') {
      res.writeHead(302, { Location: '/admin/login' });
      return res.end();
    }
    return send(res, 401, { error: '未登录' });
  }

  /* 认证现状只对已登录后台开放；公网 /api/health 不再暴露口令来源。 */
  if (pathname === '/api/admin/auth' && req.method === 'GET') {
    return send(res, 200, auth.status());
  }

  if (pathname === '/admin' || pathname === '/admin/') {
    const nonce = crypto.randomBytes(16).toString('hex');
    return html(res, ui.adminPage(nonce, legacy.view()), nonce);
  }

  /* 路由域按顺序分发；每个 handle 返回 true 表示已处理（含错误响应）。 */
  if (await legacy.intercept(req, res, pathname, ip, token)) return;
  if (await leads.handle(req, res, pathname, ip)) return;
  if (await analytics.handle(req, res, pathname, ip)) return;
  if (await data.handle(req, res, pathname, ip)) return;
  if (await backups.handle(req, res, pathname, ip)) return;
  if (await config.handle(req, res, pathname, ip, token)) return;
  if (await aiAdmin.handle(req, res, pathname, ip)) return;
  if (await products.handle(req, res, pathname, ip)) return;
  if (await advisorAdmin.handle(req, res, pathname, ip)) return;

  return send(res, 404, { error: 'not found' });
};
