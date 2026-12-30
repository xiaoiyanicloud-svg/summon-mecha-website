'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { asset } = require('./pc-assets');
const home = require('./pc-home');
const { send } = require('./http');

const langs = ['zh', 'en', 'ja'];
const prefix = lang => lang === 'zh' ? '' : '/' + lang;
const serviceTitles = {
  rent: ['机器人租赁', 'Robot rental', 'レンタル'],
  buy: ['机器人购买', 'Buy robots', 'ロボット購入'],
  skills: ['技能升级', 'Skill upgrades', '機能追加'],
  develop: ['定制开发', 'Custom development', '個別開発'],
  parts: ['配件与套件', 'Parts & kits', '部品・キット'],
  support: ['部署与运维', 'Setup & support', '導入・保守']
};
const product = /^\/products\/(?:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/)?$/;
const esc = value => String(value).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[c]);

function layout(lang, route, settings) {
  const file = path.join(__dirname, '..', lang === 'zh' ? '' : lang, 'index.html');
  const source = home.transform(fs.readFileSync(file, 'utf8'), settings);
  const base = prefix(lang);
  const fix = html => html.replace(/href="#/g, 'href="' + base + '/#')
    .replace(/href="([\w-]+\.html)"/g, 'href="' + base + '/$1"')
    .replace(/src="\.\.?\/assets\//g, 'src="/assets/')
    .replace(/<button [^>]*data-open-contact[^>]*>([\s\S]*?)<\/button>/g, (all, text) =>
      '<a class="' + (all.includes('nav__cta') ? 'btn btn--line btn--sm nav__cta' : 'flink')
        + '" href="' + base + '/#pc-contact">' + text + '</a>');
  const header = fix(source.match(/<header class="nav"[^>]*>[\s\S]*?<\/header>/)[0])
    .replace('class="nav"', 'class="nav is-stuck"')
    .replace(/href="[^"]*" data-lang-set="(zh|en|ja)"/g, (_, to) =>
      'href="' + prefix(to) + route + '" data-lang-set="' + to + '"');
  const footer = fix(source.match(/<footer\b[\s\S]*?<\/footer>/)[0]);
  return { header, footer };
}

function page(route, lang, settings, t) {
  const service = /^\/services\/([a-z]+)\/$/.exec(route)?.[1];
  if (service && settings.enabled.includes(service)) return {
    key: 'service', ref: service, title: t(...serviceTitles[service]), scripts: ['pc-catalog', 'pc-flow']
  };
  const match = product.exec(route);
  if (match) return {
    key: match[1] ? 'detail' : 'catalog', ref: match[1] || '',
    title: match[1] ? t('产品详情', 'Product details', '製品詳細') : t('产品中心', 'Products', '製品一覧'),
    scripts: ['pc-catalog']
  };
  return null;
}

function render(lang, route, settings, view, t) {
  const { header, footer } = layout(lang, route, settings);
  const styles = ['base', 'site', 'responsive', 'pc-context', 'pc-pages'];
  const scripts = ['pc-context', 'pc-ui', ...view.scripts];
  const base = prefix(lang);
  const contact = t('联系我们', 'Contact us', 'お問い合わせ');
  const title = esc(view.title);
  return '<!DOCTYPE html><html lang="' + (lang === 'zh' ? 'zh-CN' : lang) + '" data-lang="' + lang + '"><head>'
    + '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + title + ' | SUMMON MECHA</title><meta name="robots" content="noindex,nofollow">'
    + styles.map(s => '<link rel="stylesheet" href="' + asset('css/' + s + '.css') + '">').join('')
    + '</head><body class="pc-site">' + header + '<main id="main" class="pc" data-page="' + view.key
    + '" data-ref="' + esc(view.ref || '') + '" data-flows="' + settings.enabled.join(',') + '">'
    + '<div class="pc-top"><nav class="pc-crumb"><a href="' + base + '/">' + t('首页', 'Home', 'ホーム') + '</a>'
    + (view.key !== 'catalog' ? '<a href="' + base + '/products/">' + t('产品中心', 'Products', '製品一覧') + '</a>' : '')
    + '<span aria-current="page">' + title + '</span></nav><div class="pc-tools">'
    + '<button type="button" class="pc-area-button" data-pc-location aria-haspopup="dialog">'
    + t('选择服务地', 'Choose an area', '地域を選択') + '</button></div></div>'
    + '<h1 tabindex="-1">' + title + '</h1><section id="pc-public"></section>'
    + '<section id="pc-content"><p>' + t('选择服务地，了解当地可提供的产品与服务。',
      'Choose a service area to check local products and services.', '地域を選択すると現地の製品やサービスが表示されます。')
    + ' <a href="' + base + '/#pc-contact">' + contact + '</a></p></section></main>' + footer
    + scripts.map(s => '<script src="' + asset('js/' + s + '.js') + '"></script>').join('') + '</body></html>';
}

function handle(req, res, pathname) {
  const match = /^\/(?:(en|ja)\/)?((?:products|services)\/.*)$/.exec(pathname);
  if (!match || req.url.split('?')[0] !== pathname) return false;
  const lang = match[1] || 'zh';
  const route = '/' + match[2];
  const t = (...values) => values[langs.indexOf(lang)];
  const settings = home.settings(req);
  const view = settings && page(route, lang, settings, t);
  if (!view) return false;
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  try {
    const html = render(lang, route, settings, view, t);
    send(res, 200, req.method === 'HEAD' ? '' : html, headers);
  } catch {
    send(res, 503, '<a href="' + prefix(lang) + '/#pc-contact">' + t('联系我们', 'Contact us', 'お問い合わせ') + '</a>', headers);
  }
  return true;
}

module.exports = { handle };
