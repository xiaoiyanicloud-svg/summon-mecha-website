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
      references: {
        products: require('../products').all().map(product => ({ id: product.id, name: product.name })),
        cards: require('../content').getSolutions().map(card => ({ id: card.id, name: card.name })),
        flows: Object.keys(require('./questions').FLOW_ORDER),
      },
    });
  }
  if (pathname === '/api/admin/advisor/knowledge/preview' && req.method === 'POST') {
    const body = await readBody(req, res, 512 * 1024); if (body === null) return true;
    const validation = knowledge.publishError(body.knowledge, require('../products').allIncludingHidden(), require('../content').getSolutions());
    return send(res, validation ? 422 : 200, validation ? { error: validation } : { ok: true });
  }
  if (pathname === '/api/admin/advisor/knowledge/history' && req.method === 'GET') {
    return send(res, 200, { history: configHistory.list('advisor-knowledge') });
  }
  if (pathname === '/api/admin/advisor/knowledge/rollback' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    const previous = knowledge.readRaw();
    if (body.expectedVersion !== previous.version) return send(res, 409, { error: 'knowledge version conflict' });
    let data;
    try { data = configHistory.read('advisor-knowledge', body.name); }
    catch (e) { return send(res, e.code === 'NOT_FOUND' ? 404 : 400, { error: e.message }); }
    const err = knowledge.validateKnowledge(data);
    if (err) return send(res, 422, { error: err });
    const active = knowledge.activeDocument(data);
    const validation = knowledge.publishError(active, require('../products').allIncludingHidden(), require('../content').getSolutions());
    if (validation) return send(res, 422, { error: validation });
    configHistory.snapshot('advisor-knowledge', previous);
    const saved = knowledge.save(data, { active: Object.assign({}, active, { version: 'kb-' + require('crypto').randomUUID() }) });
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
      if (body.expectedVersion !== prev.version) return send(res, 409, { error: 'knowledge version conflict', version: prev.version });
      let active = knowledge.activeDocument(prev);
      if (body.publish === true) {
        if (body.sceneId !== undefined) {
          const chosen = (doc.scenes || []).find(scene => scene.id === body.sceneId);
          if (!chosen) return send(res, 400, { error: 'sceneId missing from submitted knowledge' });
          active = { ...active, scenes: (active.scenes || []).filter(scene => scene.id !== chosen.id) };
          if (chosen.status === 'published') active.scenes.push(chosen);
          active.version = 'kb-' + require('crypto').randomUUID();
          active.updatedAt = new Date().toISOString();
        }
        if (body.collection !== undefined) {
          const group = body.collection;
          if (!['skills', 'coverage', 'rates', 'schedules'].includes(group) || !Array.isArray(body.recordIds) ||
              !body.recordIds.length || body.recordIds.length > 20 || body.sceneId !== undefined ||
              !body.recordIds.every(id => (doc[group] || []).some(row => row.id === id))) {
            return send(res, 400, { error: '资料类型或所选编号无效' });
          }
          const ids = new Set(body.recordIds);
          active = { ...active, [group]: (active[group] || []).filter(row => !ids.has(row.id))
            .concat(doc[group].filter(row => ids.has(row.id) && row.status === 'published')),
          version: 'kb-' + require('crypto').randomUUID(), updatedAt: new Date().toISOString() };
          if (group === 'coverage') {
            const fields = ['providerId', 'productId', 'market', 'country', 'state', 'city', 'task', 'timeZone'];
            for (const key of ['rates', 'schedules']) {
              active[key] = (active[key] || []).filter(row => row.schema !== 1 ||
                active.coverage.some(provider => fields.every(field => row[field] === provider[field])));
            }
          }
        }
        const validation = knowledge.publishError(body.sceneId === undefined && body.collection === undefined ? doc : active,
          require('../products').allIncludingHidden(), require('../content').getSolutions());
        if (validation) return send(res, 422, { error: validation });
      }
      if (prev && prev.version && prev.version !== 'empty') configHistory.snapshot('advisor-knowledge', prev);
      const saved = knowledge.save(doc, body.publish === true && body.sceneId === undefined && body.collection === undefined ? {} : { active });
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
      const meta = out.modelDiagnostics;
      logAct(ip, 'advisor.simulate', JSON.stringify({ flow: out.flow, stage: out.stage, mode: out.mode,
        environment: meta.environment, calls: meta.calls, code: meta.code, latencyMs: meta.latencyMs }));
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
