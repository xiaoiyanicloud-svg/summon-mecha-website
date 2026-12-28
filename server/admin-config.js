/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-config.js
   配置域路由：场景方案、推荐规则、扩展配置、改密、审计日志、登出。
   AI 配置、Webhook、错误日志与图片列表见 admin-ai.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const settings = require('./settings');
const content = require('./content');
const recommend = require('./recommend');
const auth = require('./auth');
const configHistory = require('./config-history');
const { send, logAct, readBody, sessionCookie, RULE_BODY_MAX_BYTES } = require('./admin-shared');
const { validateRules } = require('./admin-rules');

async function handle(req, res, pathname, ip, token) {
  /* 场景方案卡（编辑/添加/排序/删除，保存即对前台生效） */
  if (pathname === '/api/admin/solutions' && req.method === 'GET') {
    const solutions = content.getSolutions();
    return send(res, 200, { solutions, version: content.version(solutions), isCustom: !!store.readJson('solutions.json', null) });
  }
  if (pathname === '/api/admin/solutions/history' && req.method === 'GET') {
    return send(res, 200, { history: configHistory.list('solutions') });
  }
  if (pathname === '/api/admin/solutions/rollback' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    if (content.staleVersion(body)) return send(res, 409, { error: '方案已被其他页面更新，请保留改动并刷新后再回滚' });
    let data;
    try { data = configHistory.read('solutions', body.name); }
    catch (e) { return send(res, e.code === 'NOT_FOUND' ? 404 : 400, { error: e.message }); }
    const err = content.validateSolutions(data, { checkImages: true });
    if (err) return send(res, 422, { error: err });
    const prev = store.readJson('solutions.json', null);
    if (prev) configHistory.snapshot('solutions', prev);
    content.saveSolutions(data);
    logAct(ip, 'solutions.rollback', String(body.name || ''));
    return send(res, 200, { ok: true, count: data.length });
  }
  if (pathname === '/api/admin/solutions' && req.method === 'PUT') {
    const body = await readBody(req, res); if (body === null) return true;
    if (content.staleVersion(body)) return send(res, 409, { error: '方案已被其他页面更新，请复制未保存的内容并刷新后再编辑' });
    const err = content.validateSolutions(body.solutions, { checkImages: true });
    if (err) return send(res, 400, { error: err });
    const prev = store.readJson('solutions.json', null);
    if (prev) configHistory.snapshot('solutions', prev);
    if (!body.solutions.length) {
      store.writeJson('solutions.json', null);
      logAct(ip, 'solutions.reset');
      return send(res, 200, { ok: true, cleared: true });
    }
    content.saveSolutions(body.solutions);
    logAct(ip, 'solutions.save', body.solutions.length + ' 张');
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
  if (pathname === '/api/admin/rules/history' && req.method === 'GET') {
    return send(res, 200, { history: configHistory.list('rules') });
  }
  if (pathname === '/api/admin/rules/rollback' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    let data;
    try { data = configHistory.read('rules', body.name); }
    catch (e) { return send(res, e.code === 'NOT_FOUND' ? 404 : 400, { error: e.message }); }
    const err = await validateRules(data);
    if (err) return send(res, 422, { error: err });
    const prev = store.readJson('rules.json', null);
    if (prev) configHistory.snapshot('rules', prev);
    store.writeJson('rules.json', data);
    logAct(ip, 'rules.rollback', String(body.name || ''));
    return send(res, 200, { ok: true, count: data.length });
  }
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
    const prev = store.readJson('rules.json', null);
    if (prev) configHistory.snapshot('rules', prev);
    if (!body.rules.length) {
      store.writeJson('rules.json', null);
      logAct(ip, 'rules.reset');
      return send(res, 200, { ok: true, cleared: true });
    }
    store.writeJson('rules.json', body.rules);
    logAct(ip, 'rules.save', body.rules.length + ' 条');
    return send(res, 200, { ok: true, count: body.rules.length });
  }

  /* 扩展配置：通用 JSON，前端经 GET /api/settings 消费 */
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

  /* 修改管理口令 */
  if (pathname === '/api/admin/password' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    const np = String(body.newPassword || '');
    if (np.length < 8) return send(res, 400, { error: '新口令至少 8 位' });
    if (!(await auth.setPassword(body.oldPassword, np))) return send(res, 403, { error: '旧口令不对' });
    logAct(ip, 'password.change');
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }

  /* 操作审计日志（倒序，最近 200 条） */
  if (pathname === '/api/admin/logs' && req.method === 'GET') {
    let rows = [];
    try {
      const f = path.join(store.DATA_DIR, 'admin-log.jsonl');
      rows = fs.readFileSync(f, 'utf8').trim().split('\n').slice(-200).reverse()
        .map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } })
        .filter(Boolean);
    } catch (e) { /* 还没有任何日志 */ }
    return send(res, 200, { logs: rows });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    auth.revoke(token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
  }
  return false;
}

module.exports = { handle };
