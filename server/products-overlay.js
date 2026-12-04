/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/products-overlay.js
   main 主库快照（base）+ 官网差异（overrides）的合并层。

   - base 只读，由同步任务写
   - overrides 只允许展示层字段，不允许改交易事实
   - 同步永远不碰 overrides
   - 单条 override 坏掉时保留 base 值，并记录 issue
   ═══════════════════════════════════════════════════════════ */
'use strict';

const schema = require('./product-schema');

const LANGS = ['zh', 'en', 'ja'];
const I18N_FIELDS = ['name', 'scene', 'deploy', 'delivery'];
const OVERRIDE_FIELDS = I18N_FIELDS.concat(['scenarios', 'qty', 'dailyRate', 'visible', 'sort']);

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function text(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function keyOf(p) {
  return text(p && (p.sourceSkuId || p.id));
}

function mergeI18n(base, patch) {
  const out = { zh: '', en: '', ja: '' };
  if (isObject(base)) {
    LANGS.forEach(function (lg) { out[lg] = text(base[lg]); });
  } else {
    out.zh = text(base);
  }
  if (typeof patch === 'string') {
    out.zh = patch;
    return out;
  }
  if (isObject(patch)) {
    LANGS.forEach(function (lg) {
      if (typeof patch[lg] === 'string' && patch[lg].trim()) out[lg] = patch[lg];
    });
  }
  return out;
}

/* 只应用白名单字段；未知字段直接忽略，避免把 main 内部字段带进官网。 */
function applyOverride(base, patch) {
  const out = clone(base);
  I18N_FIELDS.forEach(function (f) {
    if (patch[f] !== undefined) out[f] = mergeI18n(out[f], patch[f]);
  });
  if (patch.scenarios !== undefined && Array.isArray(patch.scenarios)) {
    out.scenarios = patch.scenarios.map(text);
  }
  if (patch.qty !== undefined) out.qty = text(patch.qty);
  if (patch.dailyRate !== undefined) {
    out.dailyRate = patch.dailyRate === null ? null : Number(patch.dailyRate);
  }
  if (patch.visible !== undefined) out.visible = patch.visible !== false;
  if (patch.sort !== undefined && Number.isFinite(Number(patch.sort))) out.sort = Number(patch.sort);
  return out;
}

function normalizeOverrides(raw) {
  const input = isObject(raw) ? raw : {};
  return {
    version: text(input.version),
    items: isObject(input.items) ? input.items : {},
    siteOnly: Array.isArray(input.siteOnly) ? input.siteOnly : [],
  };
}

/* base: { version, products: [] }
   overrides: { version, items: { [sourceSkuId]: patch }, siteOnly: [] }
   返回 { version, all, products(只含 visible), orphans, issues }。 */
function merge(baseCatalog, overridesRaw) {
  const base = isObject(baseCatalog) && Array.isArray(baseCatalog.products)
    ? baseCatalog.products
    : [];
  const ov = normalizeOverrides(overridesRaw);
  const all = [];
  const issues = [];
  const used = new Set();

  base.forEach(function (p, index) {
    const keys = [keyOf(p), text(p && p.id)].filter(Boolean);
    let patch = null;
    let patchKey = null;
    for (let i = 0; i < keys.length; i++) {
      if (ov.items[keys[i]]) { patch = ov.items[keys[i]]; patchKey = keys[i]; break; }
    }
    let merged = clone(p);
    if (patch) {
      keys.forEach(function (k) { used.add(k); });
      if (patchKey) used.add(patchKey);
      merged = applyOverride(p, patch);
      /* 如果 override 把必填字段改坏，保留 base，不让一条脏覆盖拖垮线上。 */
      const err = schema.validateProducts({ products: [merged] });
      if (err) {
        issues.push({ code: 'OVERRIDE_INVALID', index: index, sourceSkuId: keyOf(p), message: err });
        merged = clone(p);
      }
    }
    merged.visible = merged.visible !== false;
    all.push(merged);
  });

  ov.siteOnly.forEach(function (p, index) {
    if (!isObject(p)) {
      issues.push({ code: 'SITE_ONLY_INVALID', index: index, message: 'siteOnly 条目不是对象' });
      return;
    }
    const copy = clone(p);
    copy.id = text(copy.id) || ('P-site-' + (index + 1));
    copy.sourceSkuId = text(copy.sourceSkuId) || copy.id;
    copy.visible = copy.visible !== false;
    const err = schema.validateProducts({ products: [copy] });
    if (err) {
      issues.push({ code: 'SITE_ONLY_INVALID', index: index, sourceSkuId: copy.sourceSkuId, message: err });
      return;
    }
    all.push(copy);
  });

  const orphans = Object.keys(ov.items).filter(function (k) { return !used.has(k); });
  return {
    version: ov.version || text(baseCatalog && baseCatalog.version),
    all: all,
    products: all.filter(function (p) { return p.visible !== false; }),
    orphans: orphans,
    issues: issues,
  };
}

/* 同步前后对比：用于后台显示“这次同步改了什么”。 */
function diffCatalogs(prev, next) {
  const a = Array.isArray(prev && prev.products) ? prev.products : [];
  const b = Array.isArray(next && next.products) ? next.products : [];
  const am = new Map(a.map(function (p) { return [keyOf(p), p]; }));
  const bm = new Map(b.map(function (p) { return [keyOf(p), p]; }));
  const added = [];
  const updated = [];
  const removed = [];
  bm.forEach(function (p, k) {
    if (!am.has(k)) added.push(k);
    else if (JSON.stringify(am.get(k)) !== JSON.stringify(p)) updated.push(k);
  });
  am.forEach(function (p, k) { if (!bm.has(k)) removed.push(k); });
  return { added: added, updated: updated, removed: removed };
}

function emptyOverrides() {
  return { version: '', items: {}, siteOnly: [] };
}

/* overrides 外壳校验（导入/后台写入用）：{ items: {sku: patch}, siteOnly: [] }；
   单条 patch 的字段合法性由 merge() 兜底，坏条目回退 base 并记 issue。 */
function validateOverridesShape(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return '必须是对象';
  if (v.items !== undefined && (!v.items || typeof v.items !== 'object' || Array.isArray(v.items))) return 'items 必须是对象';
  if (v.siteOnly !== undefined && !Array.isArray(v.siteOnly)) return 'siteOnly 必须是数组';
  if (v.items) {
    const keys = Object.keys(v.items);
    for (let i = 0; i < keys.length; i++) {
      const p = v.items[keys[i]];
      if (!p || typeof p !== 'object' || Array.isArray(p)) return 'items.' + keys[i] + ' 必须是对象';
    }
  }
  return null;
}

module.exports = {
  merge,
  applyOverride,
  normalizeOverrides,
  diffCatalogs,
  emptyOverrides,
  validateOverridesShape,
  keyOf,
  OVERRIDE_FIELDS,
  LANGS,
};
