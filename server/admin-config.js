/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-config.js
   配置域路由：场景方案、推荐规则、扩展配置、改密、审计日志、登出。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const store = require('./store');
const settings = require('./settings');
const content = require('./content');
const recommend = require('./recommend');
const auth = require('./auth');
const { send, logAct, readBody, RULE_BODY_MAX_BYTES } = require('./admin-shared');
const { validateRules } = require('./admin-rules');
const DATA_DIR_LOG = store.DATA_DIR;

async function handle(req, res, pathname, ip, token) {
  /* 场景方案卡（编辑/添加/排序/删除，保存即对前台生效） */
  if (pathname === '/api/admin/solutions' && req.method === 'GET') {
    return send(res, 200, { solutions: content.getSolutions(), isCustom: !!store.readJson('solutions.json', null) });
  }
  if (pathname === '/api/admin/solutions' && req.method === 'PUT') {
    const body = await readBody(req, res); if (body === null) return true;
    const err = content.validateSolutions(body.solutions);
    if (err) return send(res, 400, { error: err });
    if (!body.solutions.length) { store.writeJson('solutions.json', null); return send(res, 200, { ok: true, cleared: true }); }
    content.saveSolutions(body.solutions);
    return send(res, 200, { ok: true, count: body.solutions.length });
  }

  /* 推荐规则（改后台即改前端 AI 匹配行为） */
  if (pathname === '/api/admin/rules' && req.method === 'GET') {
    return send(res, 200, {
      rules: store.readJson('rules.json', null),
      defaults: recommend.DEFAULT_RULES.map(function (r) {
        return { test: r.test instanceof RegExp ? r.test.source : String(r.test), result: r.result };
      }),
      engine: recommend.status(),
    });
  }
  /* 测试台：需求文案干跑匹配（与线上同引擎，不落缓存不影响线上） */
  if (pathname === '/api/admin/rules/test' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    const need = String(body.need || '').slice(0, 300);
    if (!need.trim()) return send(res, 400, { error: 'need required' });
    logAct(ip, 'rules.test', need.slice(0, 60));
    return send(res, 200, await recommend.testNeed(need));
  }
  if (pathname === '/api/admin/rules' && req.method === 'PUT') {
    const body = await readBody(req, res, RULE_BODY_MAX_BYTES); if (body === null) return true;
    const err = await validateRules(body.rules);
    if (err) return send(res, 400, { error: err });
    if (!body.rules.length) { store.writeJson('rules.json', null); logAct(ip, 'rules.reset'); return send(res, 200, { ok: true, cleared: true }); }
    store.writeJson('rules.json', body.rules);
    logAct(ip, 'rules.save', body.rules.length + ' 条');
    return send(res, 200, { ok: true, count: body.rules.length });
  }

  /* 扩展配置：通用 JSON，前端可经 GET /api/settings 消费（预留扩展位） */
  if (pathname === '/api/admin/settings' && req.method === 'GET') {
    try { return send(res, 200, { settings: settings.read() }); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }
  if (pathname === '/api/admin/settings' && req.method === 'PUT') {
    const body = await readBody(req, res, settings.BODY_MAX_BYTES); if (body === null) return true;
    const err = settings.validate(body.settings);
    if (err) return send(res, 400, { error: err });
    try { settings.save(body.settings); }
    catch (e) { return send(res, 500, { error: e.message }); }
    logAct(ip, 'settings.save', Object.keys(body.settings).join(','));
    return send(res, 200, { ok: true });
  }

  /* 修改管理口令：校验旧口令 → 持久化 → 全会话失效（所有登录态强制重登） */
  if (pathname === '/api/admin/password' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    const np = String(body.newPassword || '');
    if (np.length < 8) return send(res, 400, { error: '新口令至少 8 位' });
    if (!(await auth.setPassword(body.oldPassword, np))) return send(res, 403, { error: '旧口令不对' });
    logAct(ip, 'password.change');
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'sm_admin=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0' });
  }

  /* 操作审计日志（倒序，最近 200 条） */
  if (pathname === '/api/admin/logs' && req.method === 'GET') {
    let rows = [];
    try {
      const f = require('path').join(DATA_DIR_LOG, 'admin-log.jsonl');
      rows = require('fs').readFileSync(f, 'utf8').trim().split('\n').slice(-200).reverse()
        .map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } })
        .filter(Boolean);
    } catch (e) { /* 还没有任何日志 */ }
    return send(res, 200, { logs: rows });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    auth.revoke(token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'sm_admin=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0' });
  }
  return false;
}

module.exports = { handle };

