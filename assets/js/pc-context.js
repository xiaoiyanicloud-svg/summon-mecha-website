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
  const browseKey='sm-pc-browse-preference-v1';
  let browsePref=storage.read(browseKey);
  // 首次从无语言前缀的首页进入时保持国际展示，直到访客明确切换语言。
  // 此偏好只影响浏览和选项排序，不能生成市场、服务地或交易身份。
  const entryKey = 'sm-pc-entry-view-v1';
  const home = ['/', '/index.html'].includes(location.pathname);
  let internationalEntry = storage.read(entryKey);
  if (locale() !== 'zh' || new URLSearchParams(location.search).get('lang') === 'zh') internationalEntry = false;
  else if (internationalEntry === null) internationalEntry = home;
  storage.write(entryKey, internationalEntry);
  function displayRegion() {
    if (current) return current.region;
    if (browsePref?.country != null) return browsePref.country === 'CN' ? 'CN' : 'INTL';
    return locale() === 'zh' && !internationalEntry ? 'CN' : 'INTL';
  }
  function browseLabel() {
    const p = browsePref;
    if (p?.country === '') return t('全球','Global','全世界');
    if (p && (countryCodes.includes(p.country) || p.country === 'OTHER')) {
      return [countryTitle(p.country), p.city || t('全部城市','All cities','全都市'), modeName(p.mode) || t('全部方式','All methods','全方法')].join(' · ');
    }
    return displayRegion() === 'CN' ? t('国内版','China','中国版') : t('国际版','International','国際版');
  }
  const unavailable = () => t('暂时无法核实服务地区，请稍后重试或联系我们。', 'We can’t confirm service here yet. Try again or contact us.', '現在サービス地域を確認できません。再試行またはお問い合わせください。');
  const modeName = name => ({
    onsite: t('现场', 'On site', '現地'), shipping: t('配送', 'Shipping', '配送'), remote: t('远程', 'Remote', 'リモート')
  })[name];
  const label = area => [area.country, area.subdivision, area.label, modeName(area.mode)].filter(Boolean).join(' · ');
  function update(detail) {
    root.dataset.pcDisplayRegion = displayRegion();
    for (const link of document.querySelectorAll('a[data-pc-flow]')) link.href = prefix() + '/services/' + link.dataset.pcFlow + '/';
    for (const button of document.querySelectorAll('[data-pc-location]')) {
      button.textContent = current ? current.area.label : browseLabel();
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
    'aria-haspopup': 'dialog' }, current ? current.area.label : browseLabel());
  // Browsing preference is independent of a verified transactional service-area context.
  const countryCodes='AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
  const countryTitle=code=>{if(code==='OTHER')return t('其他地区','Other areas','その他');try{return new Intl.DisplayNames([locale()==='zh'?'zh-CN':locale()],{type:'region'}).of(code)||code;}catch{return code;}};
  function chooseBrowse(){
    if(document.querySelector('dialog.pc-area'))return;
    const selected=browsePref||{country:displayRegion()==='CN'?'CN':''},primary=['CN','US','JP','GB','DE','FR','CA','AU','SG','KR','AE'];
    const ordered=[...primary,...countryCodes.filter(c=>!primary.includes(c)).sort((a,b)=>countryTitle(a).localeCompare(countryTitle(b),locale()))];
    const country=el('select', {'aria-label':t('国家或地区','Country or region','国・地域')},new Option(t('全球','Global','全世界'),''),...ordered.map(c=>new Option(countryTitle(c),c)));
    const city=el('input',{type:'search',maxlength:80,autocomplete:'off',placeholder:t('全部城市（可选输入）','All cities (optional)','すべての都市（任意）')});
    const mode=el('select',{},new Option(t('全部服务方式','All service methods','すべての提供方法'),''),...['onsite','shipping','remote'].map(k=>new Option(modeName(k),k)));
    country.value=countryCodes.includes(selected.country)?selected.country:'';city.value=selected.city||'';mode.value=selected.mode||'';
    function sync(){city.disabled=mode.disabled=!country.value;}
    country.onchange=()=>{city.value='';mode.value='';sync();}; sync();
    const dialog=el('dialog',{class:'pc-area pc-area-browse','aria-labelledby':'pc-browse-title'});
    const form=el('form',{},el('label',{},t('国家或地区','Country or region','国・地域'),country),
      el('label',{},t('城市或地区','City or area','都市・地域'),city),el('label',{},t('服务方式','Service method','提供方法'),mode),
      el('button',{type:'submit'},t('确认地区','Apply area','地域を適用')));
    const resetButton=el('button',{type:'button'},t('恢复全球','Reset to global','全世界に戻す'));
    dialog.append(el('h2',{id:'pc-browse-title'},t('选择浏览地区','Choose browsing area','閲覧地域を選択')));
    if (!markets.length) dialog.append(el('p', { role: 'status' },
      t('目前尚无已核实的服务地区。','No verified service areas are published.','確認済みの地域は未公開です。')));
    dialog.append(form,
      el('p',{class:'pc-sub'},t('默认全部城市及全部服务方式。仅为浏览偏好，实际供给、价格与服务区域须另行核实。','All cities and service methods by default. Browsing preference only; actual supply, price and service coverage require confirmation.','既定はすべての都市・提供方法。閲覧設定のみで、供給・価格・提供地域は要確認。')),
      el('footer',{},resetButton,el('button',{type:'button',onclick:()=>dialog.close()},t('取消','Cancel','キャンセル'))));
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    function apply(next){
      if(current && !confirm(t('清除具体服务地和未提交业务草稿，切换浏览地区？','Clear exact service area and unsent drafts to change browsing area?','具体的な提供地域と未送信の下書きを解除しますか？')))return;
      const cause=current?'change':'browse-preference';
      browsePref=next || {country:''};storage.write(browseKey,browsePref);remembered=null;storage.write(areaKey,null);invalidate(cause);update(cause);dialog.close();
    }
    form.onsubmit=e=>{e.preventDefault();apply(country.value?{country:country.value,city:city.value.trim().slice(0,80),mode:mode.value}:null);};
    resetButton.onclick=()=>apply(null);
    document.body.append(dialog);dialog.showModal();
  }
  async function choose() {
    if (document.querySelector('dialog.pc-area')) return;
    const catalog = document.querySelector('main.pc[data-page=catalog]');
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
    function openBrowse() {
      dialog.close();
      dialog.remove();
      chooseBrowse();
    }
    const browse = el('button', { type: 'button', onclick: openBrowse },
      t('仅选择浏览地区', 'Browsing preference only', '閲覧地域のみ選択'));
    dialog.append(el('h2', { id: 'pc-area-title' }, t('选择服务地', 'Choose a service area', 'サービス地域を選択')),
      form, message, choices, more, el('footer', {}, clear, catalog ? browse : null,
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
      browsePref = next ? null : {country:''};
      storage.write(browseKey, browsePref);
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
      if (!dialog.open) return;
      if (!Array.isArray(fresh)) throw error('ASK_LOCATION');
      if (!fresh.length) {
        markets = [];
        return openBrowse();
      }
      markets = fresh;
      market.add(new Option(t('请选择', 'Choose', '選択してください'), ''));
      const priority = row => browsePref?.country ? row.country === browsePref.country :
        (row.country === 'CN') === (displayRegion() === 'CN');
      for (const row of [...markets].sort((a, b) => Number(priority(b)) - Number(priority(a)))) {
        market.add(new Option(row.label + ' · ' + row.country, row.code));
      }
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
      if (e.target.closest('[data-lang-set]')) {
        internationalEntry = false;
        storage.write(entryKey, false);
      }
      if (e.target.closest('[data-pc-location]')) choose();
    }, true);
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
