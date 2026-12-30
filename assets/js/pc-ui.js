(function () {
  'use strict';

  const { el, t, prefix, locale, choose, validRef, request, stage, recall } = Pc;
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
  const flags = new Set(root.dataset.features.split(',').filter(Boolean));
  const has = key => flags.has(key);
  const submit = title => el('button', { type: 'submit', class: 'pc-btn pc-primary' }, title);
  function field(label, name, type = 'text', attrs = {}) {
    const props = { name, ...attrs };
    let input;
    if (type === 'textarea') input = el('textarea', props);
    else if (type === 'select') {
      const { options, ...base } = props;
      input = el('select', base, Object.entries(options).map(([k, v]) => new Option(v, k)));
    } else input = el('input', { type, ...props });
    return type === 'checkbox' ? el('label', { class: 'pc-check' }, input, label) : el('label', {}, label, input);
  }
  const values = form => Object.fromEntries(new FormData(form));
  function errorText(e) {
    const messages = {
      STATE_CONFLICT: t('记录已变更或验证已失效，请刷新后核对。', 'The record changed or verification expired. Refresh to check.', '情報が変更されたか確認期限が切れました。再読み込みしてください。'),
      IDEMPOTENCY_CONFLICT: t('这项操作的内容有变化，请先核对原结果。', 'This request has changed. Check the original result first.', '内容が変更されました。先に元の結果をご確認ください。'),
      AUTH_FAILED: t('登录未成功，请核对账号或联系人工核验。', 'Sign-in failed. Check your details or contact support.', 'ログインできません。入力内容をご確認いただくか、お問い合わせください。'),
      AUTH_REQUIRED: t('请先登录', 'Sign in first', '先にログインしてください'),
      SESSION_EXPIRED: t('会话已失效，请重新登录', 'Your session expired. Sign in again.', 'セッションが切れました。再度ログインしてください。'),
      RATE_LIMITED: t('操作频繁，请稍后重试。', 'Too many attempts. Try again later.', 'しばらくしてから再試行してください。'),
      VALIDATION_FAILED: t('请核对填写内容。', 'Check the information you entered.', '入力内容をご確認ください。'),
      FEATURE_DISABLED: t('该服务暂未开放。', 'This service is not available yet.', 'このサービスはまだ利用できません。')
    };
    return messages[e.code] || t('未能确认结果，请先查询或按原内容重试。',
      'No result confirmed. Check the status or retry without changes.', '結果を確認できません。状況を確認するか同じ内容で再試行してください。');
  }
  function command(form, run, feedback) {
    let busy = false, key;
    const info = feedback || el('div', { role: 'status' });
    if (!feedback) form.append(info);
    form.addEventListener('input', () => { if (!busy) key = null; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !form.isConnected) return;
      busy = true;
      key ||= crypto.randomUUID();
      const at = Pc.epoch;
      const valuesNow = values(form);
      const inputs = Array.from(form.elements).filter(control => !control.disabled);
      inputs.forEach(control => { control.disabled = true; });
      info.replaceChildren(pending());
      try {
        const message = await run(valuesNow, key, info);
        if (at === Pc.epoch && message !== undefined) info.replaceChildren(message);
        key = null;
      } catch (e) {
        if (at === Pc.epoch) info.replaceChildren(notice(errorText(e), e.status === 401 && has('account') &&
          link('/account/login/', t('登录', 'Sign in', 'ログイン')), contact()));
      } finally {
        inputs.forEach(control => { control.disabled = false; });
        busy = false;
      }
    });
    return form;
  }
  const send = (route, data, key, method = 'POST') => Pc.request(route, {}, { body: data, key, method });
  const navigation = new Set(['/account/', '/account/assets/', '/account/orders/', '/checkout/', '/products/', '/inquiries/new/']);
  function login(next) {
    const target = navigation.has(next) ? '?next=' + encodeURIComponent(next) : '';
    return link('/account/login/' + target, t('登录', 'Sign in', 'ログイン'), 'pc-btn pc-primary');
  }
  function requireCustomer(ctx, next = '/account/') {
    if (ctx.session_state === 'authenticated') return true;
    body.replaceChildren(notice(errorText({ code: 'AUTH_REQUIRED' }), has('account') && login(next), contact()));
    return false;
  }
  Pc.subscribe(ctx => {
    const bar = root.querySelector('.pc-top .pc-tools');
    bar.querySelector('.pc-identity')?.remove();
    if (!ctx || !has('account')) return;
    const group = el('span', { class: 'pc-tools pc-identity' });
    if (ctx.session_state === 'authenticated') {
      const form = el('form', {}, el('button', { type: 'submit', class: 'pc-link' }, t('退出', 'Sign out', 'ログアウト')));
      command(form, async () => {
        await send('auth/logout', {});
        document.dispatchEvent(new CustomEvent('pc:logout'));
        location.replace(prefix() + '/products/');
      });
      group.append(link('/account/', t('客户中心', 'My account', 'マイページ')), form);
    } else if (ctx.account?.methods?.includes('email_password')) group.append(login());
    bar.append(group);
  });
  Object.assign(window.PcUI, { has, submit, field, values, errorText, command, send, login, requireCustomer, navigation });
  function collection(path, filters, row, empty, header) {
    const target = el('section', { class: 'pc-records' });
    const list = el('div', { class: 'pc-stack' });
    const info = el('div', { role: 'status' });
    const more = btn(t('加载更多', 'Load more', 'さらに表示'), () => load(cursor));
    let cursor, seq = 0;
    target.append(list, info, more);
    async function load(next) {
      const id = ++seq;
      const at = Pc.epoch;
      more.hidden = true;
      if (!next) list.replaceChildren();
      info.replaceChildren(pending());
      try {
        const result = await Pc.request(path, { ...filters, cursor: next });
        if (id !== seq || at !== Pc.epoch) return;
        if (!next && header) {
          const content = header(result);
          if (content) list.append(content);
        }
        for (const item of result.items) list.append(row(item, () => load()));
        cursor = result.next_cursor;
        more.hidden = !cursor;
        info.replaceChildren(...(list.childElementCount ? [] : [notice(empty || t('暂无记录', 'No records yet', '記録はありません'))]));
      } catch (e) { if (at === Pc.epoch && id === seq) info.replaceChildren(problem(e, () => load(e.code === 'CURSOR_STALE' ? undefined : next))); }
    }
    load();
    return target;
  }
  PcUI.collection = collection;
  navigation.add('/account/inquiries/');
  function evidence(ctx, purpose, owner) {
    const policy = ctx.attachments;
    if (!policy?.purposes?.includes(purpose)) return null;
    const form = el('form', { class: 'pc-form pc-panel' });
    const input = el('input', { type: 'file', name: 'file', accept: 'image/jpeg,image/png,application/pdf', required: true });
    form.append(el('label', {}, t('补充材料', 'Supporting documents', '補足資料') + ' · JPEG / PNG / PDF · '
      + Math.floor(policy.max_bytes / 1024) + ' KiB', input), submit(t('上传并送检', 'Upload for scanning', 'アップロード・検査')));
    const show = ref => {
      const output = el('div', { role: 'status' });
      const refresh = async download => {
        try {
          const result = await request('attachments/' + ref, { purpose, owner_ref: owner, download: download ? 1 : null });
          if (download && result.content_base64 && result.status === 'clean') {
            const bytes = Uint8Array.from(atob(result.content_base64), c => c.charCodeAt(0));
            const src = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
            const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' }[result.media_type];
            el('a', { href: src, download: ref + '.' + ext }).click();
            setTimeout(() => URL.revokeObjectURL(src), 30000);
            return;
          }
          const clean = result.status === 'clean';
          output.replaceChildren(notice(clean ? t('扫描通过', 'Scan passed', '検査済み')
            : result.status === 'pending' ? t('待扫描', 'Awaiting scan', '検査待ち') : t('文件未通过', 'Rejected', '利用不可'),
          btn(clean ? t('下载', 'Download', 'ダウンロード') : t('刷新状态', 'Refresh', '更新'), () => refresh(clean))));
        } catch (e) { output.replaceChildren(errorText(e)); }
      };
      refresh(false);
      return output;
    };
    const previous = recall('proof.' + owner + '.' + purpose);
    const feedback = el('div', { role: 'status' });
    form.append(feedback);
    if (validRef(previous)) feedback.append(show(previous));
    return command(form, async (v, key) => {
      if (!v.file?.size || v.file.size > policy.max_bytes) return t('请核对文件大小', 'Check file size', 'ファイルサイズを確認してください');
      const body = new FormData();
      body.set('file', v.file, 'attachment');
      body.set('owner_ref', owner);
      body.set('purpose', purpose);
      const result = await request('attachments', {}, { method: 'POST', key, body });
      form.reset();
      stage('proof.' + owner + '.' + purpose, result.attachment_ref);
      return show(result.attachment_ref);
    }, feedback);
  }
  PcUI.evidence = evidence;

  function inquiryAction({ ctx, flow, v, input, selected, decision }) {
    if (!has('inquiries') || !ctx.inquiries?.kinds?.includes('project') ||
        !decision.allowed_actions.some(k => ['inquire', 'request_quote'].includes(k))) return null;
    return btn(t('提交项目咨询', 'Start project inquiry', 'プロジェクト相談へ'), () => {
      const facts = {}, labels = {};
      for (const [name, value] of Object.entries(v)) {
        if (!value || ['product', 'variant', 'device_ref'].includes(name) || !/^[a-z_]+$/.test(name)) continue;
        const field = root.querySelector('[name="' + name + '"]');
        facts[name] = value;
        labels[name] = field?.closest('label')?.firstChild?.textContent || name;
      }
      const stored = stage('inquiry_intent', { input, flow, facts, labels, title: selected.title, message: v.task_goal || selected.title,
        revision: decision.evidence_rev, submission_id: ctx.market + '.' + crypto.randomUUID() });
      if (stored) location.assign(prefix() + '/inquiries/new/');
      else alert(t('浏览器无法暂存本次选择。', 'This browser cannot save your selection.', '選択内容を保存できません。'));
    }, 'pc-btn pc-primary');
  }
  PcUI.flowAction = inquiryAction;

})();
