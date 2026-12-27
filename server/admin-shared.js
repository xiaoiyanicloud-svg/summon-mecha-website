/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-shared.js
   后台公共层：响应、body 读取、登录桶、同源校验、操作审计。
   UI 资源见 admin-ui-assets.js；规则校验见 admin-rules.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const store = require('./store');
const RULE_LIMITS = require('./rule-limits');
const limits = require('./limits');
const config = require('./config');
const security = require('./security');
const httpBody = require('./http');

const DATA_DIR_LOG = store.DATA_DIR;
const LOGIN_RATE_MAX = config.ADMIN_LOGIN_RATE_MAX;
const LOGIN_GLOBAL_MAX = config.ADMIN_LOGIN_GLOBAL_MAX;
const LOGIN_WINDOW = 15 * 60 * 1000;
const IMPORT_MAX_BYTES = config.ADMIN_IMPORT_MAX_BYTES;
const RULE_BODY_MAX_BYTES = RULE_LIMITS.MAX_RULES_BYTES + 64 * 1024;

/* 操作审计：登录已有记录；关键写操作统一走这里，追记到 admin-log.jsonl */
function logAct(ip, action, detail) {
  try {
    require('fs').mkdirSync(DATA_DIR_LOG, { recursive: true });
    store.appendFileCapped(require('path').join(DATA_DIR_LOG, 'admin-log.jsonl'),
      JSON.stringify({ at: new Date().toISOString(), ip: ip, action: action, detail: detail || '' }) + String.fromCharCode(10), 2 * 1024 * 1024);
  } catch (e) { /* 审计失败不阻塞主流程 */ }
}

function send(res, status, body, headers) {
  httpBody.send(res, status, body, Object.assign({}, security.JSON_HEADERS, {
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }, headers || {}));
  return true;
}

function html(res, page, nonce) {
  httpBody.send(res, 200, page, Object.assign({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }, security.adminHeaders(nonce)));
  return true;
}

/* 登录双桶：每 IP 8 次 / 15 分钟 + 全局 200 次 / 15 分钟。
   全局桶是给"换 IP 猜口令"设的（住宅代理池、IPv6 /64 随便换）。
   它是可用性赌注：谁都能打满它把管理员关在门外 —— 所以**回环地址豁免全局桶**，
   被锁时从服务器本机 / SSH 隧道仍能登录。 */
function loginGate(ip) {
  return limits.pair('login', ip, LOGIN_RATE_MAX, LOGIN_WINDOW, LOGIN_GLOBAL_MAX, {
    exemptGlobal: limits.isLoopback(ip),
  });
}

/* D2: 写操作 Origin 校验 —— 即便 Cookie 泄露，跨站请求也因 Origin 不符被拒。
   同源（或无 Origin 的同源 GET/老客户端）放行；显式跨域一律 403。 */
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;                       // 同源 GET/表单等通常不带 Origin
  try {
    const host = req.headers.host;
    return new URL(o).host === host;
  } catch (e) { return false; }
}

function isHttps(req) {
  return !!(req && ((req.socket && req.socket.encrypted) || (req.headers && req.headers['x-forwarded-proto'] === 'https')));
}

function sessionCookie(req, token, maxAge) {
  return 'sm_admin=' + token + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + maxAge + (isHttps(req) ? '; Secure' : '');
}

function readBody(req, res, maxBytes) {
  const limit = maxBytes || 256 * 1024;
  return httpBody.readJsonBody(req, limit, {
    onLimit: function () { send(res, 413, { error: 'too large', limit: limit }); },
  }).then(function (r) {
    if (r.ok) return r.value;
    if (r.error === 'BAD_JSON') send(res, 400, { error: 'bad json' });
    return null;
  });
}
module.exports = {
  IMPORT_MAX_BYTES: IMPORT_MAX_BYTES,
  RULE_BODY_MAX_BYTES: RULE_BODY_MAX_BYTES,
  logAct: logAct,
  send: send,
  html: html,
  loginGate: loginGate,
  sameOrigin: sameOrigin,
  sessionCookie: sessionCookie,
  readBody: readBody,
};
