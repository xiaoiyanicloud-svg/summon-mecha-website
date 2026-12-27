/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/products.js
   商品库加载器。

   两种模式（由 PRODUCTS_OVERLAY 开关决定，默认关）：
   - 旧模式：data/products.json（小程序同步或手动放置）。
   - 覆盖层模式：data/products.base.json（主库快照，只读）
                + data/products.overrides.json（官网差异）
                → products-overlay.merge() → effective catalog。
     base 不存在时自动回落旧模式，不抛错；overrides 坏掉时回退 base。

   契约：
     - 文件不存在 / null / { products: [] } → 视为「无商品库」，
       上层（recommend.js）跳过知识注入，行为与从前一致。
     - 文件存在但 JSON 损坏 / schema 不符 → 启动日志明确警告；
       load() 抛错，/api/recommend 返回 500，静态页与线索提交不受影响。
     - 文件签名缓存：文件更新即生效，无需重启。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const config = require('./config');
const schema = require('./product-schema');
const overlay = require('./products-overlay');

const FILE = path.join(store.DATA_DIR, 'products.json');
const BASE_FILE = path.join(store.DATA_DIR, 'products.base.json');
const OVERRIDES_FILE = path.join(store.DATA_DIR, 'products.overrides.json');

const OVERLAY_ENABLED = !!config.PRODUCTS_OVERLAY;

let cache = { sig: '', mtimeMs: 0, data: null, mode: 'legacy' };

function statSignature(st) {
  /* mtime 单独不够：手工替换可以把 mtime 改回去；ctime + size 一起参与，
     同一时间戳、同一大小的替换仍能失效缓存。 */
  return st.mtimeMs + ':' + st.ctimeMs + ':' + st.size;
}

function statSafe(file) {
  try { return fs.statSync(file); }
  catch (e) {
    if (e.code === 'ENOENT') return null;
    const err = new Error(path.basename(file) + ' 读取失败：' + e.message);
    err.code = 'PRODUCTS_IO';
    throw err;
  }
}

function readJson(file) {
  const st = statSafe(file);
  if (!st) return undefined;
  if (st.size > schema.MAX_PRODUCTS_BYTES) {
    const err = new Error(path.basename(file) + ' 超过 ' + Math.round(schema.MAX_PRODUCTS_BYTES / 1024 / 1024) + 'MB');
    err.code = 'PRODUCTS_TOO_LARGE';
    throw err;
  }
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (e) {
    const err = new Error(path.basename(file) + ' 读取失败：' + e.message);
    err.code = 'PRODUCTS_IO';
    throw err;
  }
  let data;
  try { data = JSON.parse(text); }
  catch (e) {
    const err = new Error(path.basename(file) + ' JSON 损坏：' + e.message);
    err.code = 'PRODUCTS_BAD_JSON';
    throw err;
  }
  return data;
}

/* 读取 + 严格校验。文件不存在返回 null；存在但不合法则抛错：
   启动时由 index.js 记录明确警告，请求时由 /api/recommend 返回 500。 */
function readCatalog() {
  if (OVERLAY_ENABLED) return readOverlayCatalog();
  const data = readJson(FILE);
  if (data === undefined || data === null) return null;
  const bad = schema.validateProducts(data);
  if (bad) {
    const err = new Error('products.json 字段无效：' + bad);
    err.code = 'PRODUCTS_INVALID';
    throw err;
  }
  return data;
}

/* 覆盖层模式：base 缺失 → 回落旧模式；base 损坏 → 明确报错（不静默降级到旧文件）。
   overrides 缺失/损坏 → 当作空覆盖并记录警告，不让官网差异文件拖垮商品库。 */
function readOverlayCatalog() {
  const baseRaw = readJson(BASE_FILE);
  if (baseRaw === undefined) {
    const legacy = readJson(FILE);
    if (legacy === undefined || legacy === null) return null;
    const bad = schema.validateProducts(legacy);
    if (bad) {
      const err = new Error('products.json 字段无效：' + bad);
      err.code = 'PRODUCTS_INVALID';
      throw err;
    }
    return legacy;
  }
  if (baseRaw === null) {
    const err = new Error('products.base.json 不能是 null（空主库请用 { products: [] }）');
    err.code = 'PRODUCTS_INVALID';
    throw err;
  }
  const badBase = schema.validateProducts(baseRaw);
  if (badBase) {
    const err = new Error('products.base.json 字段无效：' + badBase);
    err.code = 'PRODUCTS_INVALID';
    throw err;
  }

  let overridesRaw;
  try { overridesRaw = readJson(OVERRIDES_FILE); }
  catch (e) {
    console.warn('[products] products.overrides.json 不可读，按空覆盖处理：' + e.message);
    overridesRaw = undefined;
  }
  if (overridesRaw === undefined || overridesRaw === null) overridesRaw = overlay.emptyOverrides();

  const merged = overlay.merge(
    { version: baseRaw.version, products: baseRaw.products },
    overridesRaw
  );
  if (merged.issues.length) {
    console.warn('[products] overrides 有 ' + merged.issues.length + ' 条无效覆盖，已回退 base：'
      + merged.issues[0].message);
  }
  return {
    version: String((baseRaw.version || '') + '|ov:' + (overridesRaw.version || '') + '|' + merged.orphans.length),
    updatedAt: baseRaw.updatedAt || '',
    source: baseRaw.source || 'base',
    products: merged.products,
    _all: merged.all,
    _orphans: merged.orphans,
    _issues: merged.issues,
  };
}

function assertValid() {
  readCatalog();
}

/* 覆盖层模式要同时盯 base 与 overrides 两个文件的签名。 */
function currentSignature() {
  const parts = [OVERLAY_ENABLED ? 'ov' : 'legacy'];
  [BASE_FILE, OVERLAY_ENABLED ? OVERRIDES_FILE : null, FILE].forEach(function (f) {
    if (!f) { parts.push('-'); return; }
    const st = statSafe(f);
    parts.push(st ? statSignature(st) : '-');
  });
  return parts.join('|');
}

function load() {
  const sig = currentSignature();
  if (sig !== cache.sig) {
    const data = readCatalog();
    cache = { sig: sig, mtimeMs: Date.now(), data: data, mode: OVERLAY_ENABLED ? 'overlay' : 'legacy' };
  }
  return cache.data;
}

/* 缓存 key 用的版本号：文件 version 字段 + 文件签名。
   只用 mtime 会让“同 mtime 但 ctime/size 已变”的商品库在 recommend
   的 10 分钟缓存里继续命中旧结果。 */
function version() {
  load();
  return cache.data ? String((cache.data.version || cache.mtimeMs) + '|' + cache.sig) : '0';
}

function all() {
  const d = load();
  return ((d && d.products) || []).filter(p => p.visible !== false && !p.isolated);
}

function publicCatalog() {
  const { publicItem } = require('./product-profile');
  return all().filter(product => product.catalogProfile).slice(0, 24).map(publicItem);
}

/* 全量（含 hidden），只给后台/诊断用；前台与 AI 一律走 all()。 */
function allIncludingHidden() {
  const d = load();
  if (!d) return [];
  return Array.isArray(d._all) ? d._all : (d.products || []);
}

function mode() {
  load();
  return cache.mode;
}

function orphans() {
  const d = load();
  return (d && Array.isArray(d._orphans)) ? d._orphans : [];
}

/* 导入/恢复共用的结构校验：字段完整性由 product-schema 统一负责。
   null 与空数组仍表示后台清空商品库；同步工具自行拒绝空源。 */
function validateProducts(payload) {
  return schema.validateProducts(payload);
}

/* 纯函数（可单测）：从商品列表构造 LLM 知识上下文。
   匹配：需求文本命中 scenarios/keywords 的商品优先；未命中且库小（≤6）时全量给出。
   输出紧凑文本块，空库/无匹配返回 ''（上层据此跳过注入）。 */
function buildContext(list, need) {
  if (!Array.isArray(list) || !list.length) return '';
  /* 坏条目（null / 标量 / 数组）不能进入匹配和取字段；
     手工放置的 products.json 或旧同步源可能带这种条目。 */
  const items = list.filter(function (p) { return p && typeof p === 'object' && !Array.isArray(p); });
  if (!items.length) return '';
  const s = String(need || '').toLowerCase();
  const hit = items.filter(function (p) {
    const keys = [].concat(p.scenarios || [], p.keywords || []);
    return keys.some(function (k) { return s.indexOf(String(k).toLowerCase()) >= 0; });
  });
  const chosen = hit.length ? hit.slice(0, 4) : (items.length <= 6 ? items.slice(0, 6) : []);
  if (!chosen.length) return '';
  const lines = chosen.map(function (p) {
    function seg(v) { return v && (typeof v === 'string' ? v : (v.zh || v.en || '')) || ''; }
    return ['- ' + seg(p.name) + (p.qty ? ' ' + p.qty : '')
      + ' | 场景: ' + seg(p.scene)
      + ' | 部署: ' + seg(p.deploy)
      + ' | 服务: ' + seg(p.delivery)
      + (p.dailyRate != null ? ' | 日租参考价: ' + p.dailyRate : '')].join('');
  });
  const out = lines.join('\n');
  return out.length > 2600 ? out.slice(0, 2600) : out;
}

function contextFor(need) { return buildContext(all(), need); }

module.exports = {
  publicCatalog,
  load, version, all, allIncludingHidden, mode, orphans, contextFor, buildContext,
  validateProducts, assertValid, readCatalog,
  FILE, BASE_FILE, OVERRIDES_FILE, OVERLAY_ENABLED,
};
