'use strict';

const { asset } = require('./pc-assets');
const flows = ['rent', 'buy', 'skills', 'develop', 'parts', 'support'];

// 首页只消费公开开关。地区、Cookie 和经营数据都不能进入 HTML 共享缓存。
function settings(req, standalone = false) {
  try {
    const config = require('./pc-gateway').readMap();
    if (!config || req.headers.host !== config.origin.host || !config.pages || (!standalone && config.pages.catalog !== true)) return null;
    const features = ['catalog', 'account', 'inquiries', 'advisor', 'checkout', 'orders', 'projects', 'entitlements', 'tickets']
      .filter(name => config.pages[name] === true);
    const enabled = flows.filter(flow => features.includes('catalog') && config.pages.services?.[flow] === true);
    const js = asset('js/pc-context.js');
    const css = asset('css/pc-context.css');
    const advisor = features.includes('advisor') ? { js: asset('js/pc-advisor.js'), css: asset('css/pc-advisor.css') } : null;
    const key = [...features, ...enabled, advisor?.js.slice(-12), advisor?.css.slice(-12), js.slice(-12), css.slice(-12)].join('-');
    return { key, advisor, features, enabled, js, css, origin: config.origin.origin, publication: config.pages.publication };
  } catch (e) {
    return null;
  }
}

function transform(html, options) {
  if (!options.features.includes('catalog')) return html;
  if (options.features.includes('inquiries')) html = html.replace('<html ', '<html data-pc-inquiries="1" ');
  if (options.advisor) {
    html = html.replace('<html ', '<html data-pc-advisor="1" ')
      .replace('</head>', '<link rel="stylesheet" href="' + options.advisor.css + '"></head>');
  }
  const lang = /<html\b[^>]*\bdata-lang="(en|ja|zh)"/.exec(html)?.[1] || 'zh';
  const prefix = lang === 'zh' ? '' : '/' + lang;
  const title = { zh: '产品中心', en: 'Products', ja: '製品一覧' }[lang];
  html = html.replace('</head>', '<link rel="stylesheet" href="' + options.css + '"></head>')
    .replace('</body>', '<script src="' + options.js + '"></script>'
      + (options.advisor ? '<script src="' + options.advisor.js + '"></script>' : '') + '</body>')
    .replace(/(<div class="directory__grid directory__grid--services">)([\s\S]*?)(<\/div>)/, (all, start, body, end) =>
      start + body.replace(/<button type="button" class="dir-btn dir-btn--service" data-flow="([a-z]+)">([\s\S]*?)<\/button>/g,
        (button, flow, content) => options.enabled.includes(flow)
          ? '<a class="dir-btn dir-btn--service" href="' + prefix + '/services/' + flow + '/" data-flow="' + flow
            + '" data-pc-flow="' + flow + '" data-pc-active="1">' + content + '</a>'
          : button) + end);
  return html.replace(/<a href="#robots" data-i18n="nav\.robots" data-pc-nav="products">[^<]*<\/a>/,
    '<a href="' + prefix + '/products/" data-i18n="nav.products" data-pc-nav="products">' + title + '</a>');
}

module.exports = { settings, transform, flows };
