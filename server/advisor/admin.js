/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/admin.js
   小召 Agent 后台管理域路由：
     GET  /api/admin/advisor/knowledge
     PUT  /api/admin/advisor/knowledge
     GET  /api/admin/advisor/knowledge/history
     POST /api/admin/advisor/knowledge/rollback
     POST /api/admin/advisor/simulate
     POST /api/admin/advisor/eval
   ═══════════════════════════════════════════════════════════ */
'use strict';

const knowledge = require('./knowledge');
const configHistory = require('../config-history');
const { runTurn } = require('./index');
const { runEval } = require('./eval');
const { send, logAct, readBody } = require('../admin-shared');

async function handle(req, res, pathname, ip) {
  if (pathname === '/api/admin/advisor/knowledge' && req.method === 'GET') {
    return send(res, 200, {
      knowledge: knowledge.readRaw(),
      active: knowledge.publishedActive(),
      statuses: knowledge.STATUSES,
      currencies: knowledge.CURRENCIES,
    });
  }
  if (pathname === '/api/admin/advisor/knowledge/history' && req.method === 'GET') {
    return send(res, 200, { history: configHistory.list('advisor-knowledge') });
  }
  if (pathname === '/api/admin/advisor/knowledge/rollback' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    let data;
    try { data = configHistory.read('advisor-knowledge', body.name); }
    catch (e) { return send(res, e.code === 'NOT_FOUND' ? 404 : 400, { error: e.message }); }
    const err = knowledge.validateKnowledge(data);
    if (err) return send(res, 422, { error: err });
    configHistory.snapshot('advisor-knowledge', knowledge.readRaw());
    const saved = knowledge.save(data);
    logAct(ip, 'advisor.knowledge.rollback', String(body.name || ''));
    return send(res, 200, { ok: true, version: saved.version });
  }
  if (pathname === '/api/admin/advisor/knowledge' && req.method === 'PUT') {
    const body = await readBody(req, res, 512 * 1024); if (body === null) return true;
    const doc = body.knowledge !== undefined ? body.knowledge : body;
    const err = knowledge.validateKnowledge(doc);
    if (err) return send(res, 400, { error: err });
    try {
      const prev = knowledge.readRaw();
      if (prev && prev.version && prev.version !== 'empty') configHistory.snapshot('advisor-knowledge', prev);
      const saved = knowledge.save(doc);
      logAct(ip, 'advisor.knowledge.save', JSON.stringify({
        skills: saved.skills.length,
        coverage: saved.coverage.length,
        rates: saved.rates.length,
        schedules: saved.schedules.length,
      }));
      return send(res, 200, { ok: true, knowledge: saved });
    } catch (e) {
      return send(res, e.code === 'KNOWLEDGE_INVALID' ? 400 : 500, { error: e.message });
    }
  }
  if (pathname === '/api/admin/advisor/simulate' && req.method === 'POST') {
    const body = await readBody(req, res, 16 * 1024); if (body === null) return true;
    try {
      const out = await runTurn(body, { adminSimulation: true });
      logAct(ip, 'advisor.simulate', out.flow + ':' + out.stage + ':' + out.mode);
      return send(res, 200, out);
    } catch (e) {
      return send(res, e.status || 400, { error: e.message || 'simulate failed' });
    }
  }
  if (pathname === '/api/admin/advisor/eval' && req.method === 'POST') {
    const r = runEval();
    logAct(ip, 'advisor.eval', r.passed + '/' + r.total);
    return send(res, 200, r);
  }
  return false;
}

module.exports = { handle };
