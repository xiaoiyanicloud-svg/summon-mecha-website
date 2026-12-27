/* Optional commercial fields. Legacy recommendation records remain valid. */
'use strict';

const LANGS = ['zh', 'en', 'ja'];
const MODES = ['rent', 'buy'];
const LEGAL_FIELDS = new Set([
  'v', 'spuId', 'model', 'brand', 'supplier', 'categories', 'specification', 'images', 'documents', 'offers',
]);
const skuPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const assetImage = /^\/assets\/img\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|webp|jpg|jpeg|avif)$/i;
const publicPdf = /^\/assets\/docs\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.pdf$/i;
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const bounded = (v, max) => typeof v === 'string' && v === v.trim() && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);

function localized(v, max) {
  return object(v) && Object.keys(v).length === LANGS.length && LANGS.every(lang => bounded(v[lang], max));
}

function validDocument(value) {
  if (!bounded(value, 420)) return false;
  if (publicPdf.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

function validateProfile(profile, sku) {
  if (!object(profile) || profile.v !== 1 || Object.keys(profile).some(key => !LEGAL_FIELDS.has(key))) return 'catalogProfile 结构无效';
  if (typeof sku !== 'string' || !skuPattern.test(sku)) return 'sku 需要稳定编号';
  if (typeof profile.spuId !== 'string' || !skuPattern.test(profile.spuId)) return 'catalogProfile.spuId 无效';
  for (const key of ['model', 'brand', 'supplier']) {
    if (!bounded(profile[key], 120)) return 'catalogProfile.' + key + ' 必填且最多 120 字';
  }
  const lists = profile.categories;
  if (!object(lists) || Object.keys(lists).length !== LANGS.length ||
      !LANGS.every(lang => Array.isArray(lists[lang]) && lists[lang].length >= 1 && lists[lang].length <= 4 &&
        lists[lang].every(name => bounded(name, 80))) ||
      !LANGS.every(lang => lists[lang].length === lists.zh.length)) return 'catalogProfile.categories 需要层级一致的三语分类';
  if (!localized(profile.specification, 500)) return 'catalogProfile.specification 需要三语规格';
  if (!Array.isArray(profile.images) || profile.images.length > 6 ||
      profile.images.some(image => !bounded(image, 300) || !assetImage.test(image))) return 'catalogProfile.images 仅接受公开图片资源路径';
  if (!Array.isArray(profile.documents) || profile.documents.length > 6 ||
      !profile.documents.every(validDocument)) return 'catalogProfile.documents 仅接受公开 PDF 路径或 HTTPS 链接';
  const offers = profile.offers;
  if (!object(offers) || !Object.keys(offers).length ||
      Object.keys(offers).some(mode => !MODES.includes(mode) || !localized(offers[mode], 500))) return 'catalogProfile.offers 至少需要一项三语租售说明';
  return null;
}

function publicItem(product) {
  const p = product.catalogProfile;
  return {
    id: product.id, sku: product.sku, name: product.name, spuId: p.spuId, model: p.model, brand: p.brand,
    categories: p.categories, specification: p.specification, images: p.images, documents: p.documents, offers: p.offers,
  };
}

module.exports = { validateProfile, publicItem };
