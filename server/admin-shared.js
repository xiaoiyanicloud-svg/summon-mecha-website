/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-shared.js
   后台公共层：响应、UI 资源、登录桶、规则校验、body 读取。
   路由域见 admin-leads.js / admin-data.js / admin-config.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const auth = require('./auth');
const store = require('./store');
const jsonUtil = require('./json-util');
const recommend = require('./recommend');
const RULE_LIMITS = require('./rule-limits');
const ruleSchema = require('./rule-schema');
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
  /* 需要会话的资源不在这里直接 401：返回 false 后走下面的统一鉴权，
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

/* 登录双桶：每 IP 8 次 / 15 分钟 + 全局 200 次 / 15 分钟。
   全局桶是给"换 IP 猜口令"设的（住宅代理池、IPv6 /64 随便换）。
   它是可用性赌注：谁都能打满它把管理员关在门外 —— 所以**回环地址豁免全局桶**，
   被锁时从服务器本机 / SSH 隧道仍能登录。 */
function loginGate(ip) {
  return limits.pair('login', ip, LOGIN_RATE_MAX, LOGIN_WINDOW, LOGIN_GLOBAL_MAX, {
    exemptGlobal: limits.isLoopback(ip),
  });
}

/* 规则保存校验：结构/长度在主线程，正则语法交给 rule-worker。
   这样后台保存/导入不会在主线程编译不可信正则，和公开推荐路径共用同一隔离器。 */
function validateRulesShape(rules) {
  if (!Array.isArray(rules)) return '必须是一个数组';
  if (rules.length > RULE_LIMITS.MAX_RULES) return '规则条数超过 ' + RULE_LIMITS.MAX_RULES;
  let serialized;
  try { serialized = jsonUtil.jsonText(rules); } catch (e) { return '规则无法序列化'; }
  if (Buffer.byteLength(serialized, 'utf8') > RULE_LIMITS.MAX_RULES_BYTES) {
    return '规则文件超过 ' + Math.round(RULE_LIMITS.MAX_RULES_BYTES / 1024) + 'KB';
  }
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r || typeof r.test !== 'string') return '第 ' + (i + 1) + ' 条缺少 test（正则字符串）';
    if (!r.test.trim()) return '第 ' + (i + 1) + ' 条 test 不能为空（空正则匹配所有需求）';
    if (r.test.length > RULE_LIMITS.MAX_TEST_CHARS) return '第 ' + (i + 1) + ' 条 test 超过 ' + RULE_LIMITS.MAX_TEST_CHARS + ' 字符';
    if (!r.result) return '第 ' + (i + 1) + ' 条缺少 result';
    const resultErr = ruleSchema.resultError(r.result);
    if (resultErr) return '第 ' + (i + 1) + ' 条 ' + resultErr;
  }
  return null;
}

async function validateRules(rules) {
  const shapeErr = validateRulesShape(rules);
  if (shapeErr) return shapeErr;
  if (!rules.length) return null;
  const compiled = await recommend.compileRules(rules);
  if (!compiled.ok) {
    if (compiled.timeout) return '规则编译超过 500ms';
    return '第 ' + ((compiled.index || 0) + 1) + ' 条 test 不是合法正则：' + compiled.error;
  }
  return null;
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
  serveUiAsset: serveUiAsset,
  loginGate: loginGate,
  validateRulesShape: validateRulesShape,
  validateRules: validateRules,
  sameOrigin: sameOrigin,
  readBody: readBody,
};
