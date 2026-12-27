/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-products.js
   商品库域路由（覆盖层模式）：
     GET  /api/admin/products                base + overrides 合并视图（含 hidden/orphans/issues）
     GET  /api/admin/products/status          同步状态 + 历史版本
     POST /api/admin/products/sync           触发同步（默认 dry-run；apply 需 PRODUCTS_SYNC_ALLOW_APPLY=1）
     POST /api/admin/products/rollback       回滚到某份历史 base
     PUT  /api/admin/products/overrides      整体保存官网差异（只写 overrides，不碰 base）
   安全：全部经 admin.js 会话门 + 同源校验；写操作进 admin-log；
         fixture 名白名单；http 源只用服务端 env，不接受请求里传 URL/token。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const config = require('./config');
const store = require('./store');
const products = require('./products');
const overlay = require('./products-overlay');
const sync = require('./catalog-sync');
const observability = require('./observability');
const { send, logAct, readBody } = require('./admin-shared');
const { createDurable } = require('./store/durable');

const FIXTURE_DIR = path.join(__dirname, '..', '_tools', 'fixtures');
const FIXTURE_NAMES = ['valid', 'partial', 'empty'];
const OVERRIDES_MAX_BYTES = 512 * 1024;
const LOCAL_PRODUCTS_MAX_BYTES = 1024 * 1024;

function readRaw(name) {
  try { return JSON.parse(fs.readFileSync(path.join(store.DATA_DIR, name), 'utf8')); }
  catch (e) { return undefined; }
}

function removedProductReference(before, after) {
  const kept = new Set(after.map(p => p?.id));
  const removed = new Set(before.map(p => p?.id).filter(id => id && !kept.has(id)));
  if (!removed.size) return '';
  const knowledge = require('./advisor/knowledge');
  const active = knowledge.activeDocument(knowledge.readRaw());
  for (const group of knowledge.COLLECTIONS) {
    for (const row of (active[group] || [])) {
      if (removed.has(row?.productId) || (Array.isArray(row?.candidateIds) &&
          row.candidateIds.some(id => removed.has(id)))) return row.id;
    }
  }
  return '';
}

const FIELDS = ['name', 'scenarios', 'qty', 'scene', 'deploy', 'delivery', 'dailyRate', 'visible', 'sort'];

/* 列表每行同时给出 base 值与 effective 值：编辑器用 base 做占位、用 effective 做初值。 */
function pick(p) {
  const out = {};
  FIELDS.forEach(function (f) {
    if (p && p[f] !== undefined) out[f] = p[f];
  });
  if (p && p.dailyRate === undefined) out.dailyRate = null;
  if (p) out.visible = p.visible !== false;
  return out;
}

function summary() {
  const base = readRaw('products.base.json');
  const localRaw = readRaw('products.json');
  const localProducts = localRaw && Array.isArray(localRaw.products) ? localRaw.products : [];
  const overrides = readRaw('products.overrides.json') || overlay.emptyOverrides();
  const ov = overlay.normalizeOverrides(overrides);
  let effective;
  let issues = [];
  let loadError = null;
  try {
    const eff = products.load();
    effective = { all: products.allIncludingHidden(), orphans: products.orphans() };
    issues = (eff && Array.isArray(eff._issues)) ? eff._issues : [];
  } catch (e) { loadError = e.message; }

  /* 后台列表：base 条目 + 官网覆盖标记 + 是否被覆盖；hidden 也列出。 */
  const baseList = base && Array.isArray(base.products) ? base.products : [];
  const patched = new Set(Object.keys(ov.items));
  const list = baseList.map(function (p) {
    const key = overlay.keyOf(p);
    const mergedItem = effective && effective.all.find(function (m) { return overlay.keyOf(m) === key; });
    return {
      key: key,
      id: p.id,
      sku: p.sku || '',
      sourceSkuId: p.sourceSkuId || '',
      name: p.name,
      qty: p.qty,
      dailyRate: p.dailyRate === undefined ? null : p.dailyRate,
      sort: p.sort === undefined ? 0 : p.sort,
      overridden: patched.has(key),
      visible: mergedItem ? mergedItem.visible !== false : true,
      override: ov.items[key] || null,
      base: pick(p),
      effective: pick(mergedItem || p),
      issue: issues.filter(function (i) { return i.sourceSkuId === key; })[0] || null,
    };
  });
  return {
    mode: products.mode(),
    overlayEnabled: products.OVERLAY_ENABLED,
    loadError: loadError,
    base: base ? { version: String(base.version || ''), updatedAt: base.updatedAt || '', source: base.source || '', count: baseList.length } : null,
    overrides: { version: ov.version, count: Object.keys(ov.items).length, siteOnly: ov.siteOnly.length, items: ov.items },
    products: list,
    localProducts: localProducts,
    localVersion: String(localRaw?.version || ''),
    siteOnly: ov.siteOnly,
    orphans: effective ? effective.orphans : [],
    issues: issues,
    overrideFields: overlay.OVERRIDE_FIELDS,
  };
}

async function handle(req, res, pathname, ip) {
  if (pathname === '/api/admin/products' && req.method === 'GET') {
    try { return send(res, 200, summary()); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/admin/products/status' && req.method === 'GET') {
    try {
      return send(res, 200, {
        status: sync.readStatus(store.DATA_DIR),
        history: sync.listHistory(store.DATA_DIR),
        allowApply: !!config.PRODUCTS_SYNC_ALLOW_APPLY,
        httpConfigured: !!config.MAIN_CATALOG_URL,
        fixtures: FIXTURE_NAMES,
        /* 商品库年龄 / 隔离 / 孤儿 + AI 回退率 + 图片代理计数（进程内，重启清零） */
        health: observability.status(),
      });
    } catch (e) { return send(res, 500, { error: e.message }); }
  }

  if (pathname === '/api/admin/products/sync' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    const dryRun = body.dryRun !== false;
    let source = 'fixture';
    let fixtureFile = path.join(FIXTURE_DIR, 'main-catalog.valid.json');
    if (body.source === 'http') {
      if (!config.MAIN_CATALOG_URL) return send(res, 400, { error: '未配置 MAIN_CATALOG_URL' });
      source = 'http';
    } else if (body.fixture !== undefined) {
      const name = String(body.fixture);
      if (FIXTURE_NAMES.indexOf(name) < 0) return send(res, 400, { error: 'fixture 只允许 ' + FIXTURE_NAMES.join('/') });
      fixtureFile = path.join(FIXTURE_DIR, 'main-catalog.' + name + '.json');
    }
    if (!dryRun && !config.PRODUCTS_SYNC_ALLOW_APPLY) {
      return send(res, 403, { error: '未开启 PRODUCTS_SYNC_ALLOW_APPLY，后台只能 dry-run' });
    }
    try {
      const r = await sync.runSync({
        source: source,
        fixtureFile: fixtureFile,
        url: source === 'http' ? config.MAIN_CATALOG_URL : '',
        token: source === 'http' ? config.MAIN_CATALOG_TOKEN : '',
        dryRun: dryRun,
        dataDir: store.DATA_DIR,
        timeoutMs: 8000,
      });
      logAct(ip, dryRun ? 'products.sync.dryRun' : 'products.sync.apply',
        JSON.stringify({ source: source, ok: r.ok, code: r.code || '', version: r.version || '', diff: r.diff || null, quarantined: r.quarantined || 0 }));
      return send(res, r.ok ? 200 : 422, r);
    } catch (e) {
      if (e.code === 'SYNC_BUSY') return send(res, 409, { error: '已有同步进行中，请稍后再试' });
      console.error('[admin] products sync failed:', e.message);
      return send(res, 500, { error: 'sync failed' });
    }
  }

  if (pathname === '/api/admin/products/rollback' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    const name = String(body.name || '');
    if (!config.PRODUCTS_SYNC_ALLOW_APPLY) {
      return send(res, 403, { error: '未开启 PRODUCTS_SYNC_ALLOW_APPLY，不允许回滚' });
    }
    try {
      const r = sync.rollback(store.DATA_DIR, name);
      logAct(ip, 'products.rollback', JSON.stringify({ name: name, version: r.version, count: r.count }));
      return send(res, 200, { ok: true, version: r.version, count: r.count, from: r.from });
    } catch (e) {
      if (e.code === 'SYNC_BUSY') return send(res, 409, { error: '已有同步进行中，请稍后再试' });
      if (e.code === 'SYNC_NOT_FOUND' || e.code === 'SYNC_BAD_NAME') return send(res, 400, { error: e.message });
      if (e.code === 'SYNC_INVALID_HISTORY') return send(res, 422, { error: e.message });
      console.error('[admin] products rollback failed:', e.message);
      return send(res, 500, { error: 'rollback failed' });
    }
  }

  if (pathname === '/api/admin/products/overrides' && req.method === 'PUT') {
    const body = await readBody(req, res, OVERRIDES_MAX_BYTES); if (body === null) return true;
    const payload = body.overrides !== undefined ? body.overrides : body;
    const err = overlay.validateOverridesShape(payload);
    if (err) return send(res, 400, { error: 'overrides: ' + err });
    /* 单条 patch 字段白名单：未知字段拒绝，避免把 main 内部字段写进官网差异。 */
    const badKeys = [];
    Object.keys(payload.items || {}).forEach(function (k) {
      Object.keys(payload.items[k]).forEach(function (f) {
        if (overlay.OVERRIDE_FIELDS.indexOf(f) < 0) badKeys.push(k + '.' + f);
      });
    });
    if (badKeys.length) return send(res, 400, { error: 'overrides 含不允许的字段：' + badKeys.slice(0, 5).join(',') });
    const out = {
      version: new Date().toISOString(),
      items: payload.items || {},
      siteOnly: Array.isArray(payload.siteOnly) ? payload.siteOnly : [],
    };
    try {
      /* 先用合并层试一遍：坏条目只会被记 issue、回退 base，不会拖垮线上。 */
      const baseRaw = readRaw('products.base.json');
      const prior = readRaw('products.overrides.json');
      if (body.expectedVersion !== undefined && body.expectedVersion !== String(prior?.version || '')) {
        return send(res, 409, { error: '官网差异已更新，请重新打开后编辑' });
      }
      const reference = removedProductReference(Array.isArray(prior?.siteOnly) ? prior.siteOnly : [], out.siteOnly);
      if (reference) return send(res, 409, { error: '设备仍关联在线资料 ' + reference + '，可以先下架或撤回关联后再删除' });
      const baseRows = Array.isArray(baseRaw?.products) ? baseRaw.products : [];
      if (out.siteOnly.some(row => row?.catalogProfile)) {
        const ids = new Set(baseRows.map(row => row.id));
        const skus = new Set(baseRows.flatMap(row => [row.sku, row.sourceSkuId]).filter(Boolean).map(key => String(key).toLowerCase()));
        for (const row of out.siteOnly) {
          if (!row) continue;
          const sku = String(row.sku || '').toLowerCase();
          if (row.catalogProfile && (ids.has(row.id) || skus.has(sku))) {
            return send(res, 400, { error: '商品编号或 SKU 已存在：' + row.id });
          }
          ids.add(row.id); skus.add(sku);
        }
        const profilesError = products.validateProducts({ products: out.siteOnly });
        if (profilesError) return send(res, 400, { error: profilesError });
      }
      const probe = overlay.merge(
        { version: baseRaw && baseRaw.version, products: baseRaw && Array.isArray(baseRaw.products) ? baseRaw.products : [] },
        out
      );
      createDurable(true).writeFileDurable(path.join(store.DATA_DIR, 'products.overrides.json'),
        JSON.stringify(out, null, 2));
      logAct(ip, 'products.overrides.save', JSON.stringify({ items: Object.keys(out.items).length, siteOnly: out.siteOnly.length, issues: probe.issues.length }));
      return send(res, 200, { ok: true, items: Object.keys(out.items).length, siteOnly: out.siteOnly.length,
        orphans: probe.orphans, issues: probe.issues.slice(0, 10) });
    } catch (e) {
      console.error('[admin] overrides save failed:', e.message);
      return send(res, 500, { error: 'save failed' });
    }
  }

  if (pathname === '/api/admin/products/local' && req.method === 'PUT') {
    const body = await readBody(req, res, LOCAL_PRODUCTS_MAX_BYTES); if (body === null) return true;
    if (!Array.isArray(body.products)) return send(res, 400, { error: 'products 必须是数组' });
    const prior = readRaw('products.json');
    if (body.expectedVersion !== undefined && body.expectedVersion !== String(prior?.version || '')) {
      return send(res, 409, { error: '本地机型库已更新，请重新打开后编辑' });
    }
    const stamp = Date.now();
    const list = body.products.map(function (raw, i) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
      const item = JSON.parse(JSON.stringify(raw));
      if (typeof item.id !== 'string' || !item.id.trim()) {
        item.id = 'P-local-' + stamp + '-' + (i + 1);
      } else {
        item.id = item.id.trim();
      }
      if (typeof item.sku === 'string' && item.sku.trim()) item.sku = item.sku.trim();
      if (typeof item.sourceSkuId !== 'string' || !item.sourceSkuId.trim()) {
        item.sourceSkuId = item.sku || item.id;
      }
      item.visible = item.visible !== false;
      return item;
    });
    const payload = {
      version: 'local-' + new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: 'admin-local',
      products: list,
    };
    const reference = removedProductReference(Array.isArray(prior?.products) ? prior.products : [], list);
    if (reference) return send(res, 409, { error: '设备仍关联在线资料 ' + reference + '，可以先下架或撤回关联后再删除' });
    if (list.length > 0) {
      const err = products.validateProducts(payload);
      if (err) return send(res, 400, { error: err });
    }
    try {
      fs.mkdirSync(store.DATA_DIR, { recursive: true });
      createDurable(true).writeFileDurable(products.FILE, JSON.stringify(payload, null, 2));
      logAct(ip, 'products.local.save', JSON.stringify({ count: list.length }));
      return send(res, 200, { ok: true, count: list.length, version: payload.version });
    } catch (e) {
      console.error('[admin] local products save failed:', e.message);
      return send(res, 500, { error: 'save failed' });
    }
  }

  return false;
}

module.exports = { handle, summary };
