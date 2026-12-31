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
  const has = key => settings.features.includes(key);
  if (has('account')) {
    const auth = {
      '/account/login/': ['email_password', t('登录', 'Sign in', 'ログイン')],
      '/account/register/': ['register', t('注册', 'Register', '新規登録')],
      '/account/recover/': ['reset', t('找回密码', 'Recover password', 'パスワード再設定')],
      '/account/link/': ['link', t('验证新邮箱', 'Verify new email', '新しいメールを認証')]
    }[route];
    if (auth) return { key: 'identity', ref: auth[0], title: auth[1], scripts: ['pc-identity'] };
  }
  if (has('account')) {
    const profile = {
      '/account/': ['account', t('客户中心', 'My account', 'マイページ')],
      '/account/assets/': ['assets', t('我的资产', 'My assets', '所有情報')],
      '/account/orders/': ['orders', t('我的订单', 'Orders', '注文履歴')]
    }[route];
    if (profile) return { key: profile[0], title: profile[1], scripts: ['pc-account'] };
    const order = /^\/account\/orders\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/$/.exec(route);
    if (order) return { key: 'order', ref: order[1], title: t('订单详情', 'Order details', '注文詳細'), scripts: ['pc-payment', 'pc-account'] };
  }
  if (has('projects') && has('account')) {
    if (route === '/account/requests/') {
      return { key: 'requests', title: t('需求与项目', 'Requests and projects', '依頼とプロジェクト'), scripts: ['pc-projects'] };
    }
    const item = /^\/account\/(requests|quotes|projects)\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/$/.exec(route);
    if (item) {
      if (item[1] === 'projects') return { key: 'project', ref: item[2], scripts: ['pc-projects'],
        title: t('项目与履约', 'Project and delivery', '案件と納品') };
      const quote = item[1] === 'quotes';
      return { key: quote ? 'quote' : 'request', ref: item[2], scripts: ['pc-projects'],
        title: quote ? t('正式报价', 'Formal quote', '正式見積') : t('需求详情', 'Request details', '依頼詳細') };
    }
  }
  if (has('inquiries')) {
    if (route === '/inquiries/new/') return { key: 'inquiry-new', title: t('提交咨询', 'New inquiry', 'お問い合わせ'), scripts: ['pc-inquiries'] };
    if (route === '/account/inquiries/' && has('account')) {
      return { key: 'inquiries', title: t('我的询盘', 'Inquiries', 'お問い合わせ一覧'), scripts: ['pc-inquiries'] };
    }
    const item = /^\/account\/inquiries\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/$/.exec(route);
    if (item) return { key: 'inquiry', ref: item[1], title: t('受理详情', 'Receipt', '受付詳細'), scripts: ['pc-inquiries'] };
  }
  if (has('checkout') && has('account') && route === '/checkout/') {
    return { key: 'checkout', title: t('核对订单', 'Review order', '注文の確認'), scripts: ['pc-checkout'] };
  }
  if (has('account') && has('tickets')) {
    const m = /^\/account\/tickets\/(?:(?:(device|project)\/)?([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/)?$/.exec(route);
    if (m && (m[1] !== 'project' || has('projects'))) return {
      key: m[1] ? 'ticket-' + m[1] : m[2] ? 'ticket' : 'tickets', ref: m[2], scripts: ['pc-tickets'],
      title: m[1] ? t('申请现场服务', 'Request on-site service', '現地サービス依頼') : t('服务工单', 'Service tickets', '保守チケット')
    };
  }
  if (!has('catalog')) return null;
  const descriptions = {
    rent: t('按现场日期核实机型、人员、运输与布撤场条件。查询不会锁定档期。',
      'Check equipment, staffing, transport and setup for your dates. A check does not reserve a slot.',
      '日程に合わせて機種、人員、搬入・撤収を確認します。照会だけでは予約されません。'),
    buy: t('按规格与数量核实当地供应。交期、税费、运输和售后以订单或正式报价为准。',
      'Check local supply by variant and quantity. Lead time, tax, freight and support depend on the final order or quote.',
      '仕様と数量から供給を確認します。納期・税・送料・保守は正式な注文または見積りによります。'),
    skills: t('核对版本、固件和许可。需适配的技能由人工复核，交付仅限授权设备和人工安装。',
      'Check versions, firmware and licensing. Adaptations require review. Installation is manual on licensed devices only.',
      'バージョン、ファームウェア、ライセンスを確認します。調整は審査、導入は許諾済み機器への手動作業に限ります。'),
    develop: t('描述目标与验收方式。不确定的条件可稍后补充。提交意向不会生成项目或订单。',
      'Describe your goals and acceptance criteria. Add details later. An initial enquiry does not create a project or order.',
      '目標と検収方法をご記入ください。未定事項は後から補足できます。相談だけでは案件や注文は作成されません。'),
    parts: t('核对硬件与接口。套件须逐项确认适配和供应，不会自动拆包或收费。',
      'Check hardware and interfaces. All kit components must be verified. No automatic split or charge.',
      'ハードウェアと接続条件を確認します。セットは全品の適合と供給の確認が必要です。自動分割や課金はありません。'),
    support: t('区分售前、订单售后、设备与新项目。预约请求需要另行确认，不会远程操作设备。',
      'Choose presales, after-sales, device service or a new project. Requests require confirmation and do not control devices.',
      '購入相談、注文後、機器保守、新規案件を選択できます。予約には確認が必要です。機器の遠隔操作は行いません。')
  };
  const service = /^\/services\/([a-z]+)\/$/.exec(route)?.[1];
  if (service && settings.enabled.includes(service)) return {
    key: 'service', ref: service, summary: descriptions[service], title: t(...serviceTitles[service]), scripts: ['pc-catalog', 'pc-flow']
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
  const scripts = ['pc-context', 'pc-ui', ...(view.referenceOnly?[]:view.scripts)];
  if (settings.features.includes('advisor')) {
    styles.push('pc-advisor');
    scripts.push('pc-advisor');
  }
  const base = prefix(lang);
  const contact = t('联系我们', 'Contact us', 'お問い合わせ');
  const title = esc(view.title);
  return '<!DOCTYPE html><html lang="' + (lang === 'zh' ? 'zh-CN' : lang) + '" data-lang="' + lang + '"><head>'
    + '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>' + title + ' | SUMMON MECHA</title>' + view.meta
    + styles.map(s => '<link rel="stylesheet" href="' + asset('css/' + s + '.css') + '">').join('')
    + '</head><body class="pc-site">' + header + '<main id="main" class="pc" data-page="' + view.key
    + '" data-ref="' + esc(view.ref || '') + '" data-features="' + settings.features.join(',') + '" data-flows="' + settings.enabled.join(',') + '">'
    + '<div class="pc-top"><nav class="pc-crumb"><a href="' + base + '/">' + t('首页', 'Home', 'ホーム') + '</a>'
    + (settings.features.includes('catalog') && view.key !== 'catalog' ? '<a href="' + base + '/products/">' + t('产品中心', 'Products', '製品一覧') + '</a>' : '')
    + '<span aria-current="page">' + title + '</span></nav><div class="pc-tools">'
    + '<button type="button" class="pc-area-button" data-pc-location aria-haspopup="dialog">'
    + t('选择服务地', 'Choose an area', '地域を選択') + '</button></div></div>'
    + '<h1 tabindex="-1">' + title + '</h1><section id="pc-public">' + view.content + '</section>'
    + (view.referenceOnly?'': '<section id="pc-content"><p>' + t('选择服务地，了解当地可提供的产品与服务。',
      'Choose a service area to check local products and services.', '地域を選択すると現地の製品やサービスが表示されます。')
    + ' <a href="' + base + '/#pc-contact">' + contact + '</a></p></section>') + '</main>' + footer
    + scripts.map(s => '<script src="' + asset('js/' + s + '.js') + '"></script>').join('') + '</body></html>';
}

function handle(req, res, pathname) {
  const match = /^\/(?:(en|ja)\/)?((?:products|services|account|inquiries|checkout)\/.*)$/.exec(pathname);
  if (!match || req.url.split('?')[0] !== pathname) return false;
  const lang = match[1] || 'zh';
  const route = '/' + match[2];
  const t = (...values) => values[langs.indexOf(lang)];
  const settings = home.settings(req, true);
  const view = settings && page(route, lang, settings, t);
  if (!view) return false;
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  try {
    const pub = require('./pc-public');
    const state = ['catalog', 'detail', 'service'].includes(view.key) ? pub.snapshot(settings) : null;
    const url = new URL(req.url, 'http://localhost');
    const pageNo = Number(url.searchParams.get('page') || '1');
    const projection = pub.view(state, lang, route, view, t, url.searchParams.get('view') === 'market', pageNo, url.searchParams, settings.enabled);
    if (projection.redirect) {
      res.writeHead(301, { Location: projection.redirect, 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    if (projection.status) {
      send(res, projection.status, req.method === 'HEAD' ? '' : '<a href="' + prefix(lang) + '/products/">'
        + t('此资料当前不可用，返回产品中心', 'Unavailable. Return to products', '現在閲覧できません。製品一覧に戻る') + '</a>', headers);
      return true;
    }
    const suffix = view.key === 'catalog' && pageNo > 1 ? '?page=' + pageNo : '';
    const index = projection.index && url.search === suffix;
    if (index) headers['X-Robots-Tag'] = 'index, follow';
    view.title = projection.title || view.title;
    view.content = projection.html || ''; view.referenceOnly = projection.referenceOnly === true;
    view.meta = require('./dochead').pcMetadata(state, lang, route + suffix, view.title, projection, index);
    const html = render(lang, route, settings, view, t);
    send(res, 200, req.method === 'HEAD' ? '' : html, headers);
  } catch {
    send(res, 503, '<a href="' + prefix(lang) + '/#pc-contact">' + t('联系我们', 'Contact us', 'お問い合わせ') + '</a>', headers);
  }
  return true;
}

module.exports = { handle };
