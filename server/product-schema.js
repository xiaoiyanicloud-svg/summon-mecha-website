'use strict';

/* 商品库 schema 的唯一校验实现。
   server/products.js（后台导入/恢复）与 _tools/sync-products.mjs（商品源同步）
   必须共用本文件，避免一个入口严格、另一个入口放行。 */

const LANGS = ['zh', 'en', 'ja'];
const TEXT_FIELDS = ['scene', 'deploy', 'delivery'];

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
  const ids = new Set();
  for (let i = 0; i < payload.products.length; i++) {
    const p = payload.products[i];
    const where = '第 ' + (i + 1) + ' 个商品';
    if (!isObject(p)) return where + '不是对象';
    if (!nonEmptyString(p.id)) return where + ' id 为空';
    if (ids.has(p.id)) return where + ' id 重复：' + p.id;
    ids.add(p.id);

    if (!isObject(p.name)) return where + ' name 不是对象';
    for (const lg of LANGS) {
      if (!nonEmptyString(p.name[lg])) return where + ' name.' + lg + ' 为空';
    }
    if (!Array.isArray(p.scenarios) || !p.scenarios.length) return where + ' scenarios 为空';
    for (const s of p.scenarios) {
      if (!nonEmptyString(s)) return where + ' scenarios 含空值';
    }
    if (!nonEmptyString(p.qty)) return where + ' qty 为空';
    for (const f of TEXT_FIELDS) {
      if (!isObject(p[f])) return where + ' ' + f + ' 不是对象';
      for (const lg of LANGS) {
        if (!nonEmptyString(p[f][lg])) return where + ' ' + f + '.' + lg + ' 为空';
      }
    }
    if (p.dailyRate !== null && p.dailyRate !== undefined &&
        (typeof p.dailyRate !== 'number' || !Number.isFinite(p.dailyRate))) {
      return where + ' dailyRate 必须是数字或 null';
    }
  }
  return null;
}

module.exports = { validateProducts, isObject, nonEmptyString, LANGS, TEXT_FIELDS };
