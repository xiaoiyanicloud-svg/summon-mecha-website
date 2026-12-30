(function () {
  'use strict';

  const { el, t, prefix, locale, choose, validRef } = Pc;
  const root = document.querySelector('main.pc');
  const body = document.getElementById('pc-content');
  const heading = root.querySelector('h1');
  const available = root.dataset.flows.split(',').filter(x => Pc.flows.includes(x));
  const names = {
    rent: t('机器人租赁', 'Robot rental', 'レンタル'), buy: t('机器人购买', 'Robot purchase', 'ロボット購入'),
    skills: t('技能升级', 'Skill upgrades', 'スキル更新'), develop: t('定制开发', 'Custom development', 'カスタム開発'),
    parts: t('配件与套件', 'Parts & kits', '部品・キット'), support: t('部署与运维', 'Deployment & support', '導入・保守')
  };
  const link = (href, text, css = '') => el('a', { href: prefix() + href, class: css }, text);
  const contact = () => link('/#pc-contact', t('联系我们', 'Contact us', 'お問い合わせ'));
  const btn = (label, action, css = 'pc-btn') => el('button', { type: 'button', onclick: action, class: css }, label);
  const pending = () => el('p', { role: 'status' }, t('正在核实…', 'Checking…', '確認中…'));
  const unavailable = () => t('此项目当前不可访问。', 'This item is currently unavailable.', 'この項目は現在ご利用いただけません。');
  const notice = (...children) => el('div', { class: 'pc-notice', role: 'status' }, ...children);
  function problem(e, retry) {
    const denied = [403, 404, 410].includes(e.status);
    return notice(el('p', {}, denied ? unavailable() : t('暂时无法读取，请稍后重试。',
      'Unable to load this now. Please try again.', '現在読み込めません。再試行してください。')),
    !denied && retry && btn(t('重试', 'Retry', '再試行'), retry), contact());
  }
  function locationPrompt(reason) {
    return notice(el('p', {}, reason === 'unavailable' ? Pc.unavailable() :
      t('选择实际服务地后，可查看当地目录、供给条件和交付方式。',
        'Choose your service area to check the local catalog and delivery options.',
        '実際のサービス地域を選ぶと、現地の製品や提供方法を確認できます。')),
    btn(t('选择服务地', 'Choose service area', '地域を選択'), choose, 'pc-btn pc-primary'), contact());
  }
  function money(value) {
    if (!value || !/^[A-Z]{3}$/.test(value.currency) || !/^\d{1,30}$/.test(value.amount_minor)
      || !Number.isInteger(value.exponent) || value.exponent < 0 || value.exponent > 8) return '';
    const digits = String(value.amount_minor).padStart(value.exponent + 1, '0');
    const split = digits.length - value.exponent;
    return value.currency + ' ' + BigInt(digits.slice(0, split)).toLocaleString(locale())
      + (value.exponent ? '.' + digits.slice(split) : '');
  }
  function price(value) {
    const ask = t('询价', 'Price on request', '要見積り');
    if (!value || !money(value.money) || !['transaction', 'reference'].includes(value.kind)
        || (value.valid_until && !(Date.parse(value.valid_until) > Date.now()))) return ask;
    const units = { unit: t('件', 'unit', '点'), unit_day: t('台·天', 'unit per day', '台・日'), project: t('项目', 'project', '案件') };
    if (!units[value.unit]) return ask;
    return (value.kind === 'reference' ? t('参考 ', 'Indicative ', '参考 ') : '') + money(value.money) + ' / ' + units[value.unit];
  }
  function media(item) {
    const empty = () => el('span', { class: 'pc-no-image' }, t('暂无图片', 'No image available', '画像準備中'));
    if (!item || !/^\/media\/pc\/[0-9a-f]{64}$/.test(item.src)) return empty();
    const video = item.type === 'video';
    const node = el(video ? 'video' : 'img', { src: item.src, alt: video ? null : item.alt || '',
      'aria-label': item.alt || null, controls: video, preload: video ? 'metadata' : null, loading: video ? null : 'lazy',
      width: item.width, height: item.height });
    node.addEventListener('error', () => node.replaceWith(empty()), { once: true });
    return node;
  }
  function service(flow, ref) {
    return available.includes(flow) ? link('/services/' + flow + '/' + (validRef(ref) ? '?product=' + ref : ''), names[flow], 'pc-btn') : null;
  }
  function bind(render) {
    document.addEventListener('pc:reset', () => {
      body.replaceChildren(pending());
      heading.textContent = root.querySelector('[aria-current="page"]').textContent;
    });
    Pc.subscribe((ctx, reason) => {
      document.getElementById('pc-public').hidden = !!ctx;
      if (!ctx) { body.replaceChildren(locationPrompt(reason)); return; }
      const at = Pc.epoch;
      body.replaceChildren(pending());
      Promise.resolve().then(() => render(ctx, reason)).catch(e => {
        if (at === Pc.epoch && e.name !== 'AbortError') body.replaceChildren(problem(e, () => Pc.refresh().catch(() => {})));
      });
    });
  }
  const menu = document.getElementById('burger');
  menu?.addEventListener('click', () => {
    const opened = document.getElementById('nav').classList.toggle('is-menu');
    menu.setAttribute('aria-expanded', String(opened));
    menu.classList.toggle('is-open', opened);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') { menu.click(); menu.focus(); }
  });
  window.PcUI = { root, body, heading, available, names, link, contact, btn, pending, problem, notice, bind, money, price, media, service };
})();
