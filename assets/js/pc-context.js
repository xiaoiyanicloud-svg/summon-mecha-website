/* PC 服务地与 API。首页的旧 market 值仅供原咨询使用。 */
(function () {
  'use strict';

  const root = document.documentElement;
  const locale = () => ['en', 'ja'].includes(root.dataset.lang) ? root.dataset.lang : 'zh';
  const t = (zh, en, ja) => ({ zh, en, ja })[locale()];
  const prefix = () => locale() === 'zh' ? '' : '/' + locale();
  const flows = ['rent', 'buy', 'skills', 'develop', 'parts', 'support'];
  const validRef = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
  const areaKey = 'sm-pc-location-v1';
  const storage = {
    read(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
    write(key, value) {
      try {
        if (value == null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch { return false; }
    }
  };
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (name.startsWith('on') && typeof value === 'function') node.addEventListener(name.slice(2), value);
      else if (value !== false && value != null) node.setAttribute(name, value === true ? '' : String(value));
    }
    for (const item of children.flat()) if (item != null && item !== false) node.append(item);
    return node;
  }

  let current = null;
  let epoch = 0;
  let controller = new AbortController();
  let markets = [];
  let remembered = storage.read(areaKey);
  let pending;
  const clients = new Set();
  const expired = () => new DOMException('Context changed', 'AbortError');
  const error = code => Object.assign(new Error(code), { code });
  const api = async (market, path, query = {}, opts = {}) => {
    if (!(market ? /^[a-z][a-z0-9-]{1,31}$/.test(market) && markets.some(x => x.code === market)
      && /^[\w-]+(?:\/[\w-]+)*$/.test(path) : path === 'markets')) throw error('MARKET_UNKNOWN');
    const at = epoch;
    const params = new URLSearchParams({ locale: locale() });
    for (const [k, v] of Object.entries(query)) if (v != null && v !== '') params.set(k, v);
    const headers = { Accept: 'application/json' };
    const method = opts.method || 'GET';
    if (method !== 'GET') {
      if (!current || current.market !== market || !current.csrf_token) throw error('CSRF_FAILED');
      if (!(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
      headers['X-CSRF-TOKEN'] = current.csrf_token;
      if (opts.key) headers['Idempotency-Key'] = opts.key;
    }
    const abort = new AbortController();
    const parent = controller.signal;
    const stop = () => abort.abort();
    parent.addEventListener('abort', stop, { once: true });
    if (opts.signal?.aborted) stop();
    opts.signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 12000);
    try {
      const response = await fetch('/pc-api/v1/' + (market ? market + '/' : '') + path + '?' + params, {
        method, headers, body: method === 'GET' ? undefined : opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body ?? {}),
        cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: abort.signal
      });
      const json = await response.json();
      if (epoch !== at) throw expired();
      if (!response.ok || !json?.data) throw Object.assign(error(json?.error?.code || 'REGION_UNAVAILABLE'),
        { status: response.status, fields: json?.error?.fields, requestId: json?.meta?.request_id });
      if (json.meta?.market !== market) throw error('MARKET_UNKNOWN');
      return json.data;
    } catch (e) {
      if (epoch !== at) throw expired();
      if (e.name === 'AbortError') throw error('TIMEOUT');
      throw e;
    } finally {
      clearTimeout(timer);
      parent.removeEventListener('abort', stop);
      opts.signal?.removeEventListener('abort', stop);
    }
  };
  const request = (path, query, opts) => current ? api(current.market, path, query, opts) : Promise.reject(error('ASK_LOCATION'));
  const globalText = () => t('全球浏览', 'Global view', '地域未指定');
  const unavailable = () => t('暂时无法核实服务地区，请稍后重试或联系我们。', 'We can’t confirm service here yet. Try again or contact us.', '現在サービス地域を確認できません。再試行またはお問い合わせください。');
  const modeName = name => ({
    onsite: t('现场', 'On site', '現地'), shipping: t('配送', 'Shipping', '配送'), remote: t('远程', 'Remote', 'リモート')
  })[name];
  const label = area => [area.country, area.subdivision, area.label, modeName(area.mode)].filter(Boolean).join(' · ');
  function update(detail) {
    for (const link of document.querySelectorAll('a[data-pc-flow]')) link.href = prefix() + '/services/' + link.dataset.pcFlow + '/';
    for (const button of document.querySelectorAll('[data-pc-location]')) {
      button.textContent = current ? current.area.label : globalText();
      button.title = current ? label(current.area) : t('选择服务地', 'Choose service area', 'サービス地域を選択');
      button.setAttribute('aria-label', button.title);
    }
    document.dispatchEvent(new CustomEvent('pc:context', { detail }));
    for (const fn of clients) fn(current, detail);
  }
  function invalidate(cause) {
    epoch++;
    controller.abort();
    controller = new AbortController();
    current = null;
    document.dispatchEvent(new CustomEvent('pc:reset', { detail: cause }));
  }
  async function resolve(candidate, cause) {
    invalidate(cause);
    const at = epoch;
    try {
      markets = (await api(null, 'markets')).items;
      if (!Array.isArray(markets)) { markets = []; throw error('MARKET_UNKNOWN'); }
      if (candidate) {
        if (!validRef(candidate.area_ref)) throw error('ASK_LOCATION');
        const data = await api(candidate.market, 'context', { area_ref: candidate.area_ref });
        if (at !== epoch || data.area?.area_ref !== candidate.area_ref || data.market !== candidate.market ||
            !['CN', 'INTL'].includes(data.region) || candidate.region && candidate.region !== data.region ||
            !data.csrf_token) throw error('ASK_LOCATION');
        current = data;
      }
      if (at !== epoch) return;
      remembered = current && { region: current.region, market: current.market, area_ref: current.area.area_ref };
      storage.write(areaKey, remembered);
      update(cause);
    } catch (e) {
      if (at !== epoch) return;
      current = null;
      update('unavailable');
      throw e;
    }
  }
  const reset = (candidate, cause) => (pending = resolve(candidate, cause));
  const regionButton = () => el('button', { type: 'button', 'data-pc-location': true, class: 'pc-area-button',
    'aria-haspopup': 'dialog' }, current ? current.area.label : globalText());
  async function choose() {
    if (document.querySelector('dialog.pc-area')) return;
    const dialog = el('dialog', { class: 'pc-area', 'aria-labelledby': 'pc-area-title' });
    const message = el('p', { role: 'status' });
    const market = el('select', { required: true });
    const search = el('input', { type: 'search', maxlength: 80, autocomplete: 'off' });
    const mode = el('select', {}, new Option(t('所有方式', 'All methods', 'すべての方法'), ''),
      ...['shipping', 'onsite', 'remote'].map(k => new Option(modeName(k), k)));
    const choices = el('div', { class: 'pc-area-list' });
    const more = el('button', { type: 'button', hidden: true }, t('更多地区', 'More areas', 'さらに表示'));
    const form = el('form', {},
      el('label', {}, t('国家或地区', 'Country or region', '国・地域'), market),
      el('label', {}, t('城市或地区', 'City or area', '都市・エリア'), search),
      el('label', {}, t('服务方式', 'Service method', '提供方法'), mode),
      el('button', { type: 'submit' }, t('搜索', 'Search', '検索')));
    const clear = el('button', { type: 'button' }, globalText());
    dialog.append(el('h2', { id: 'pc-area-title' }, t('选择服务地', 'Choose a service area', 'サービス地域を選択')),
      form, message, choices, more, el('footer', {}, clear,
        el('button', { type: 'button', onclick: () => dialog.close() }, t('取消', 'Cancel', 'キャンセル'))));
    document.body.append(dialog);
    let seq = 0, cursor;
    dialog.addEventListener('close', () => { seq++; dialog.remove(); }, { once: true });
    dialog.showModal();
    async function commit(next) {
      if (current && next?.area_ref === current.area.area_ref && next.market === current.market) return dialog.close();
      if (!confirm(t('切换会清除当前价格、日期、预约预览和未提交的业务草稿。继续吗？',
        'Changing areas clears prices, dates, booking previews and unsent business drafts. Continue?',
        '地域を変えると価格、日付、予約プレビュー、未送信の下書きが消えます。続行しますか？'))) return;
      seq++;
      remembered = null;
      storage.write(areaKey, null);
      choices.replaceChildren();
      more.hidden = true;
      try { await reset(next, 'change'); dialog.close(); }
      catch { message.textContent = unavailable(); }
    }
    clear.onclick = () => commit(null);
    async function load(append) {
      const id = ++seq;
      if (!append) { cursor = null; choices.replaceChildren(); }
      more.hidden = true;
      if (!market.value) return;
      message.textContent = t('正在查找…', 'Searching…', '検索中…');
      const code = market.value;
      try {
        const data = await api(code, 'service-areas', { q: search.value.trim(), mode: mode.value, cursor, limit: 24 });
        if (id !== seq) return;
        for (const area of data.items) {
          if (validRef(area.area_ref) && modeName(area.mode)) choices.append(el('button', {
            type: 'button', onclick: () => commit({ market: code, area_ref: area.area_ref }) }, label(area)));
        }
        cursor = data.next_cursor;
        more.hidden = !cursor;
        message.textContent = choices.childElementCount ? '' : unavailable();
      } catch { if (id === seq) message.textContent = unavailable(); }
    }
    form.onsubmit = event => { event.preventDefault(); load(false); };
    market.onchange = mode.onchange = () => load(false);
    search.oninput = () => { seq++; choices.replaceChildren(); more.hidden = true; message.textContent = ''; };
    more.onclick = () => load(true);
    try {
      const fresh = (await api(null, 'markets')).items;
      if (!Array.isArray(fresh) || !fresh.length) throw error('ASK_LOCATION');
      markets = fresh;
      market.add(new Option(t('请选择', 'Choose', '選択してください'), ''));
      for (const row of markets) market.add(new Option(row.label + ' · ' + row.country, row.code));
      market.value = current?.market || '';
      if (market.value) load(false);
    } catch { message.textContent = unavailable(); }
  }

  const bind = () => {
    document.querySelectorAll('a[data-pc-flow]').forEach(link => {
      link.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('pc:entry', { detail: { flow: link.dataset.pcFlow } }));
      });
    });
    const legacy = document.querySelector('.directory__head #projectMarket')?.closest('label');
    if (legacy) {
      legacy.hidden = true;
      legacy.after(regionButton());
    }
    document.addEventListener('click', e => {
      if (e.target.closest('[data-pc-location]')) choose();
    });
    document.addEventListener('langchange', () => reset(remembered, 'language').catch(() => {}));
    window.addEventListener('pagehide', () => invalidate('leave'));
    window.addEventListener('pageshow', e => { if (e.persisted) reset(storage.read(areaKey), 'back').catch(() => {}); });
    reset(remembered, 'initial').catch(() => {});
  };
  const stagedKey = 'sm-pc-business-v1';
  function scope(ctx) {
    return ctx && [ctx.region, ctx.market, ctx.area.area_ref, ctx.subject_ref].join('.');
  }
  function stage(name, value, ttl = 20 * 60 * 1000) {
    if (!current || !current.subject_ref) return false;
    const data = storage.read(stagedKey);
    const records = data?.scope === scope(current) ? data.records : {};
    if (value == null) delete records[name];
    else records[name] = { value, expires: Date.now() + ttl };
    return storage.write(stagedKey, { scope: scope(current), records });
  }
  function recall(name) {
    const data = storage.read(stagedKey);
    const record = data?.scope === scope(current) ? data?.records?.[name] : null;
    return record?.expires > Date.now() ? record.value : null;
  }
  document.addEventListener('pc:reset', e => {
    if (e.detail === 'change') storage.write(stagedKey, null);
  });
  document.addEventListener('pc:logout', () => storage.write(stagedKey, null));
  function fingerprint(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(bytes =>
      Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join(''));
  }
  async function accept(payload) {
    const ctx = current;
    const slot = 'receipt.' + payload.source + '.' + payload.kind;
    const signature = await fingerprint(JSON.stringify(payload));
    if (!ctx || ctx !== current) throw expired();
    const retry = recall(slot);
    if (retry && retry.signature !== signature) throw error('IDEMPOTENCY_CONFLICT');
    const key = retry?.key || crypto.randomUUID();
    if (!stage(slot, { signature, key }, 86400000)) throw error('STORAGE_UNAVAILABLE');
    try {
      const result = await request('inquiries', {}, { method: 'POST', body: payload, key });
      if (!validRef(result.ref) || ctx !== current) throw error('REGION_UNAVAILABLE');
      stage(slot, null);
      return result;
    } catch (e) {
      if (ctx === current && ([400, 403, 422].includes(e.status) ||
          ['PROJECT_REVIEW_REQUIRED', 'SUBMISSION_DELETED'].includes(e.code))) stage(slot, null);
      throw e;
    }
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
  window.Pc = {
    money, price,
    stage, recall, accept,
    t, el, locale, prefix, flows, validRef, storage, label, request, choose, regionButton, unavailable,
    get context() { return current; },
    get epoch() { return epoch; },
    get ready() { return pending; },
    refresh() { return reset(remembered, 'refresh'); },
    subscribe(fn) { clients.add(fn); return () => clients.delete(fn); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
