/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/product-source.js
   main 商品源 → 官网 catalog 的适配层（当前不接生产 main）。

   设计原则：
   - 契约先行：main 返回 { version, updatedAt, products[], deletedIds[] }
   - 单条坏数据隔离：缺三语/缺字段/重复 SKU 只隔离该条，不拖垮整包
   - 不猜价格：只接受显式 dailyRate（number|null），不把售价字符串当日租
   - 兼容旧 products.json：已经是官网 schema 的条目可直接通过
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const schema = require('./product-schema');
const mediaProxy = require('./media-proxy');

const LANGS = ['zh', 'en', 'ja'];

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function text(v) {
  return v === undefined || v === null ? '' : String(v).trim();
}

function i18n(value) {
  if (isObject(value)) {
    return { zh: text(value.zh), en: text(value.en), ja: text(value.ja) };
  }
  /* 单语字符串只放 zh；en/ja 留空，由 schema 明确拒绝，不用中文硬填。 */
  return { zh: text(value), en: '', ja: '' };
}

function sourceKey(raw, index) {
  const v = raw.sourceSkuId !== undefined && raw.sourceSkuId !== null && String(raw.sourceSkuId).trim()
    ? raw.sourceSkuId
    : (raw.sku !== undefined && raw.sku !== null && String(raw.sku).trim()
      ? raw.sku
      : (raw.skuId !== undefined && raw.skuId !== null && String(raw.skuId).trim()
        ? raw.skuId
        : raw.id));
  if (v === undefined || v === null || String(v).trim() === '') return '';
  return String(v).trim();
}

function internalId(raw, key) {
  if (raw.id !== undefined && raw.id !== null && /^P-/.test(String(raw.id))) return String(raw.id);
  return 'P-' + String(key).replace(/^P-/, '');
}

function scenariosOf(raw) {
  const list = Array.isArray(raw.scenarios) ? raw.scenarios
    : (Array.isArray(raw.keywords) ? raw.keywords : []);
  return list.map(text);
}

function dailyRateOf(raw) {
  if (!Object.prototype.hasOwnProperty.call(raw, 'dailyRate')) {
    return { value: null, error: null };
  }
  const v = raw.dailyRate;
  if (v === null || v === undefined || v === '') return { value: null, error: null };
  if (typeof v === 'number' && Number.isFinite(v)) return { value: v, error: null };
  return { value: null, error: 'dailyRate 必须是数字或 null（不把售价字符串当日租）' };
}

function imagesOf(raw) {
  if (!Array.isArray(raw.images)) return undefined;
  return raw.images.slice(0, 20).map(function (v) {
    if (isObject(v)) {
      return {
        /* 主库域名命中代理白名单时改写成 /media/main/…，前台 CSP 不必为外部域名开口；
           不在白名单里的地址保持原样，让它显式失败而不是被换成一张错图。 */
        url: mediaProxy.rewriteImageUrl(text(v.url || v.src)),
        alt: i18n(v.alt),
        width: Number.isFinite(Number(v.width)) ? Number(v.width) : null,
        height: Number.isFinite(Number(v.height)) ? Number(v.height) : null,
      };
    }
    return { url: mediaProxy.rewriteImageUrl(text(v)), alt: { zh: '', en: '', ja: '' }, width: null, height: null };
  }).filter(function (v) { return !!v.url; });
}

function normalizeOne(raw, index, seenIds) {
  if (!isObject(raw)) {
    return { error: '第 ' + (index + 1) + ' 条不是对象' };
  }
  const key = sourceKey(raw, index);
  if (!key) {
    return { error: '第 ' + (index + 1) + ' 条缺 sourceSkuId/sku/id' };
  }
  const id = internalId(raw, key);
  if (seenIds.has(id)) {
    return { error: '第 ' + (index + 1) + ' 条 id 重复：' + id, sourceSkuId: key };
  }
  const rate = dailyRateOf(raw);
  if (rate.error) {
    return { error: '第 ' + (index + 1) + ' 条 ' + rate.error, sourceSkuId: key };
  }
  const item = {
    id: id,
    name: i18n(raw.name),
    scenarios: scenariosOf(raw),
    qty: text(raw.qty !== undefined ? raw.qty : raw.quantity),
    scene: i18n(raw.scene),
    deploy: i18n(raw.deploy),
    delivery: i18n(raw.delivery),
    dailyRate: rate.value,
    sourceSkuId: key,
    sourceSku: text(raw.sku || raw.sourceSkuId || key),
    visible: raw.visible !== false,
    sort: Number.isFinite(Number(raw.sort)) ? Number(raw.sort) : 0,
  };
  const images = imagesOf(raw);
  if (images) item.images = images;

  const err = schema.validateProducts({ products: [item] });
  if (err) {
    return { error: '第 ' + (index + 1) + ' 条 ' + err, sourceSkuId: key };
  }
  seenIds.add(id);
  return { item: item, sourceSkuId: key };
}

/* 把 main 契约 payload 或旧 products 数组规范成官网 catalog。
   返回 { catalog, issues, deletedIds }；issues 不抛出，由调用方决定是否写盘。 */
function normalizeCatalog(payload) {
  const input = Array.isArray(payload) ? { products: payload } : payload;
  if (!isObject(input) || !Array.isArray(input.products)) {
    return {
      catalog: null,
      issues: [{ code: 'BAD_PAYLOAD', message: '必须是 { products: [...] } 或 products 数组' }],
      deletedIds: [],
    };
  }

  const issues = [];
  const products = [];
  const seen = new Set();

  input.products.forEach(function (raw, i) {
    const r = normalizeOne(raw, i, seen);
    if (r.error) {
      issues.push({
        code: 'ITEM_INVALID',
        index: i,
        sourceSkuId: r.sourceSkuId || null,
        message: r.error,
      });
      return;
    }
    products.push(r.item);
  });

  const deletedIds = Array.isArray(input.deletedIds)
    ? input.deletedIds.map(text).filter(Boolean)
    : [];

  return {
    catalog: {
      version: text(input.version || input.updatedAt),
      updatedAt: text(input.updatedAt),
      source: text(input.source) || 'main',
      products: products,
    },
    issues: issues,
    deletedIds: deletedIds,
  };
}

/* 只读 fixture；不发网络。 */
function loadFixture(file) {
  const raw = fs.readFileSync(file, 'utf8');
  return JSON.parse(raw);
}

/* 拉取 main 契约；当前不自动调用，留给同步工具/测试使用。 */
async function fetchCatalog(url, options) {
  const opts = options || {};
  const timeoutMs = Number.isFinite(Number(opts.timeoutMs)) ? Number(opts.timeoutMs) : 5000;
  if (typeof fetch !== 'function') throw new Error('当前 Node 没有 fetch（需要 Node >=18）');
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs);
  try {
    const headers = { Accept: 'application/json' };
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    const res = await fetch(url, { headers: headers, signal: ctrl.signal });
    if (!res.ok) throw new Error('main catalog HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  normalizeCatalog,
  loadFixture,
  fetchCatalog,
  // 纯函数导出，方便门禁/未来同步工具复用
  normalizeOne,
  sourceKey,
  internalId,
  i18n,
  LANGS,
};
