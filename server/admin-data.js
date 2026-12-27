/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-data.js
   数据域路由：全量导出、覆盖式导入恢复。备份路由见 admin-backups.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const settings = require('./settings');
const products = require('./products');
const knowledge = require('./advisor/knowledge');
const { send, logAct, readBody, IMPORT_MAX_BYTES } = require('./admin-shared');
const { validateRules } = require('./admin-rules');
const { validateOverridesShape, merge } = require('./products-overlay');

function readRawJson(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(store.DATA_DIR, name), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.warn('[admin] 导出跳过 ' + name + '：' + e.message);
    return undefined;
  }
}

async function handle(req, res, pathname, ip) {
  /* D4: 全量导出（数据迁移 / 备份） */
  if (pathname === '/api/admin/export' && req.method === 'GET') {
    const all = store.readAllLeads({ includeProjectTombstones: true });
    const leadTotal = all.reduce((total, row) => total + (row._op === 'delete' ? 0 : 1), 0);
    const hotTotal = store.leadCount();
    let settingsValue;
    try { settingsValue = settings.read(); }
    catch (e) { return send(res, 500, { error: e.message }); }
    let productsValue;
    try { productsValue = products.readCatalog(); }
    catch (e) { return send(res, 500, { error: e.message }); }
    const productsBase = readRawJson('products.base.json');
    const productsOverrides = readRawJson('products.overrides.json');
    const advisorKnowledge = readRawJson('advisor-knowledge.json');
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 3,
      settings: settingsValue,
      rules: store.readJson('rules.json', null),
      solutions: require('./content').getSolutions(),
      products: productsValue,
      leads: all,
      leadsMeta: {
        total: leadTotal,
        hot: hotTotal,
        archived: leadTotal - hotTotal,
        projectTombstones: all.length - leadTotal,
        archives: store.listArchives().map(function (a) { return a.name; }),
        format: 'folded',
      },
    };
    if (productsBase !== undefined) payload.productsBase = productsBase;
    if (productsOverrides !== undefined) payload.productsOverrides = productsOverrides;
    if (advisorKnowledge !== undefined) payload.advisorKnowledge = advisorKnowledge;
    logAct(ip, 'data.export', 'leads=' + leadTotal);
    return send(res, 200, payload, {
      'Content-Disposition': 'attachment; filename="summonmecha-backup-' + new Date().toISOString().slice(0, 10) + '.json"',
    });
  }

  /* D4: 导入恢复（覆盖式；先整包校验，再走 import-tx） */
  if (pathname === '/api/admin/import' && req.method === 'POST') {
    const body = await readBody(req, res, IMPORT_MAX_BYTES); if (body === null) return true;
    const content = require('./content');
    if (body.settings !== undefined) {
      const err = settings.validate(body.settings);
      if (err) return send(res, 400, { error: 'settings: ' + err });
    }
    if (body.solutions !== undefined) {
      const err = content.validateSolutions(body.solutions);
      if (err) return send(res, 400, { error: 'solutions: ' + err });
    }
    if (body.rules !== undefined && body.rules !== null) {
      const err = await validateRules(body.rules);
      if (err) return send(res, 400, { error: 'rules: ' + err });
    }
    let leadLines = null;
    if (body.leads !== undefined) {
      try { leadLines = store.leadLinesFromItems(body.leads); }
      catch (e) { return send(res, 400, { error: 'leads: ' + e.message }); }
    }
    if (body.products !== undefined) {
      const err = products.validateProducts(body.products);
      if (err) return send(res, 400, { error: 'products: ' + err });
    }
    if (body.productsBase !== undefined) {
      const err = products.validateProducts(body.productsBase);
      if (err) return send(res, 400, { error: 'productsBase: ' + err });
    }
    if (body.productsOverrides !== undefined) {
      const err = validateOverridesShape(body.productsOverrides);
      if (err) return send(res, 400, { error: 'productsOverrides: ' + err });
    }
    if (body.advisorKnowledge !== undefined) {
      const base = body.productsBase === undefined ? readRawJson('products.base.json') : body.productsBase;
      const overrides = body.productsOverrides === undefined ? readRawJson('products.overrides.json') : body.productsOverrides;
      const catalog = products.mode() === 'overlay' && base
        ? merge(base, overrides).products
        : body.products !== undefined ? (body.products?.products || []) : products.all();
      const list = body.solutions && body.solutions.length ? body.solutions : content.getSolutions();
      const err = knowledge.backupError(body.advisorKnowledge, catalog, list);
      if (err) return send(res, 400, { error: 'advisorKnowledge: ' + err });
    }
    if (typeof store.isSnapshotRunning === 'function' && store.isSnapshotRunning()) {
      return send(res, 409, { error: '快照进行中，请 30 秒后重试' });
    }
    const configs = [];
    const counts = {};
    if (body.settings !== undefined) {
      configs.push({ name: 'settings.json', value: body.settings });
      counts.settings = 1;
    }
    if (body.rules !== undefined) {
      configs.push({ name: 'rules.json', value: body.rules && body.rules.length ? body.rules : null });
      counts.rules = (body.rules || []).length;
    }
    if (body.solutions !== undefined) {
      configs.push({ name: 'solutions.json', value: body.solutions });
      counts.solutions = body.solutions.length;
    }
    if (body.products !== undefined) {
      configs.push({ name: 'products.json', value: body.products });
      counts.products = body.products && Array.isArray(body.products.products) ? body.products.products.length : 0;
    }
    if (body.productsBase !== undefined) {
      configs.push({ name: 'products.base.json', value: body.productsBase });
      counts.productsBase = Array.isArray(body.productsBase.products) ? body.productsBase.products.length : 0;
    }
    if (body.productsOverrides !== undefined) {
      configs.push({ name: 'products.overrides.json', value: body.productsOverrides });
      counts.productsOverrides = body.productsOverrides && body.productsOverrides.items
        ? Object.keys(body.productsOverrides.items).length : 0;
    }
    if (body.advisorKnowledge !== undefined) {
      configs.push({ name: 'advisor-knowledge.json', value: body.advisorKnowledge });
      counts.advisorKnowledge = 1;
    }
    try {
      const r = store.commitImport({ configs: configs, leadLines: leadLines });
      if (r.leads) {
        counts.leads = r.leads.records;
        counts.leadLines = r.leads.lines;
        counts.archivesMoved = r.leads.archivesMoved;
      }
    } catch (e) {
      if (e.code === 'IMPORT_BUSY') return send(res, 409, { error: '已有导入进行中，请稍后重试' });
      console.error('[admin] import failed:', e.message);
      return send(res, 500, { error: 'import failed' });
    }
    logAct(ip, 'data.import', JSON.stringify(counts));
    return send(res, 200, { ok: true, counts: counts });
  }
  return false;
}

module.exports = { handle };
