'use strict';

// 首页只消费公开开关。地区、Cookie 和经营数据都不能进入 HTML 共享缓存。
function settings(req) {
  try {
    const config = require('./pc-gateway').readMap();
    if (!config || req.headers.host !== config.origin.host || config.pages?.catalog !== true) return null;
    return { key: 'catalog' };
  } catch (e) {
    return null;
  }
}

function transform(html, options) {
  const lang = /<html\b[^>]*\bdata-lang="(en|ja|zh)"/.exec(html)?.[1] || 'zh';
  const prefix = lang === 'zh' ? '' : '/' + lang;
  const title = { zh: '产品中心', en: 'Products', ja: '製品一覧' }[lang];
  return html.replace(/<a href="#robots" data-i18n="nav\.robots" data-pc-nav="products">[^<]*<\/a>/,
    '<a href="' + prefix + '/products/" data-i18n="nav.products" data-pc-nav="products">' + title + '</a>');
}

module.exports = { settings, transform };
