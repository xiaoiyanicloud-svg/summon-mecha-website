'use strict';

/* 商品库 schema 的唯一校验实现。
   server/products.js（后台导入/恢复）与 _tools/sync-products.mjs（商品源同步）
   必须共用本文件，避免一个入口严格、另一个入口放行。 */

const jsonUtil = require('./json-util');
const { validateProfile } = require('./product-profile');

const LANGS = ['zh', 'en', 'ja'];
const TEXT_FIELDS = ['scene', 'deploy', 'delivery'];
const MAX_PRODUCTS = 1000;
const MAX_PRODUCTS_BYTES = 4 * 1024 * 1024;
const MAX_ID_CHARS = 128;
const MAX_NAME_CHARS = 200;
const MAX_TEXT_CHARS = 2000;
const MAX_SCENARIOS = 50;
const MAX_QTY_CHARS = 100;

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function validateProducts(payload) {
  /* null 与空数组是后台“清空商品库”的合法输入；同步工具在调用前另外
     要求非空，不能用本函数把“清空”和“源为空”混为一谈。 */
  if (payload === null) return null;
  if (!isObject(payload) || !Array.isArray(payload.products)) {
    return '必须是 { products: [...] } 或 null';
  }
  if (payload.products.length > MAX_PRODUCTS) {
    return '商品条数超过 ' + MAX_PRODUCTS;
  }
  let prettyBytes;
  try { prettyBytes = jsonUtil.jsonBytes(payload); }
  catch (e) { return '商品库无法序列化'; }
  if (prettyBytes > MAX_PRODUCTS_BYTES) {
    return '商品库超过 ' + Math.round(MAX_PRODUCTS_BYTES / 1024 / 1024) + 'MB';
  }
  const ids = new Set();
  const skus = new Map();
  for (let i = 0; i < payload.products.length; i++) {
    const p = payload.products[i];
    const where = '第 ' + (i + 1) + ' 个商品';
    if (!isObject(p)) return where + '不是对象';
    if (!nonEmptyString(p.id)) return where + ' id 为空';
    if (p.id.length > MAX_ID_CHARS) return where + ' id 超过 ' + MAX_ID_CHARS + ' 字符';
    if (ids.has(p.id)) return where + ' id 重复：' + p.id;
    ids.add(p.id);
    if (p.catalogProfile !== undefined) {
      const error = validateProfile(p.catalogProfile, p.sku);
      if (error) return where + ' ' + error;
    }
    if (nonEmptyString(p.sku)) {
      const sku = p.sku.trim().toLowerCase();
      if (skus.has(sku) && (p.catalogProfile || skus.get(sku))) return where + ' sku 重复';
      skus.set(sku, !!p.catalogProfile);
    }

    if (!isObject(p.name)) return where + ' name 不是对象';
    for (const lg of LANGS) {
      if (!nonEmptyString(p.name[lg])) return where + ' name.' + lg + ' 为空';
      if (p.name[lg].length > MAX_NAME_CHARS) return where + ' name.' + lg + ' 超过 ' + MAX_NAME_CHARS + ' 字符';
    }
    if (!Array.isArray(p.scenarios) || !p.scenarios.length) return where + ' scenarios 为空';
    if (p.scenarios.length > MAX_SCENARIOS) return where + ' scenarios 超过 ' + MAX_SCENARIOS + ' 项';
    for (const s of p.scenarios) {
      if (!nonEmptyString(s)) return where + ' scenarios 含空值';
      if (s.length > MAX_TEXT_CHARS) return where + ' scenarios 单条超过 ' + MAX_TEXT_CHARS + ' 字符';
    }
    if (!nonEmptyString(p.qty)) return where + ' qty 为空';
    if (p.qty.length > MAX_QTY_CHARS) return where + ' qty 超过 ' + MAX_QTY_CHARS + ' 字符';
    for (const f of TEXT_FIELDS) {
      if (!isObject(p[f])) return where + ' ' + f + ' 不是对象';
      for (const lg of LANGS) {
        if (!nonEmptyString(p[f][lg])) return where + ' ' + f + '.' + lg + ' 为空';
        if (p[f][lg].length > MAX_TEXT_CHARS) return where + ' ' + f + '.' + lg + ' 超过 ' + MAX_TEXT_CHARS + ' 字符';
      }
    }
    if (p.dailyRate !== null && p.dailyRate !== undefined &&
        (typeof p.dailyRate !== 'number' || !Number.isFinite(p.dailyRate))) {
      return where + ' dailyRate 必须是数字或 null';
    }
  }
  return null;
}

module.exports = {
  validateProducts, isObject, nonEmptyString, LANGS, TEXT_FIELDS,
  MAX_PRODUCTS, MAX_PRODUCTS_BYTES, MAX_ID_CHARS, MAX_NAME_CHARS, MAX_TEXT_CHARS, MAX_SCENARIOS, MAX_QTY_CHARS,
};
