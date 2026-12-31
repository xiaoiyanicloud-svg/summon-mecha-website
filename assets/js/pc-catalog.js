(function () {
  'use strict';

  const { el, t, request, validRef } = Pc;
  const { root, body, heading, available, names, link, btn, pending, problem, notice, bind, price, media, service, contact } = PcUI;
  const listTitle = t('产品中心', 'Products', '製品一覧');
  const filterTitle = t('筛选', 'Filters', '絞り込み');
  const all = t('全部', 'All', 'すべて');
  const reset = t('清除筛选', 'Clear filters', '条件をクリア');
  const catalog = '/products/';
  const sortLabels = {
    relevance: t('相关性', 'Relevance', '関連順'), newest: t('最新上架', 'Newest', '新着順'),
    price_asc: t('价格从低到高', 'Price: low to high', '価格の安い順'),
    price_desc: t('价格从高到低', 'Price: high to low', '価格の高い順')
  };
  const select = (values, selected, change) => {
    const menu = el('select', { onchange: () => change(menu.value) });
    for (const [value, title] of Object.entries(values)) menu.add(new Option(title, value, false, selected === value));
    return menu;
  };
  function card(item, remember, flow) {
    if (!validRef(item.public_id) || !item.title) return null;
    const route = catalog + item.public_id + '/?view=market' + (flow ? '&flow=' + flow : '');
    const anchor = link(route, item.title, 'pc-title');
    anchor.id = 'pc-product-' + item.public_id;
    if (remember) anchor.addEventListener('click', () => remember(anchor.id));
    const decision = item.availability;
    return el('article', { class: 'pc-card' },
      el('div', { class: 'pc-picture' }, media(item.media?.find(m => m.type !== 'video'))),
      el('div', { class: 'pc-card-text' },
        el('span', { class: 'pc-kicker' }, item.brand?.label || item.kind),
        el('h3', {}, anchor), el('p', {}, item.summary),
        el('div', { class: 'pc-tags' }, item.flows.map(f => names[f] && el('span', {}, names[f]))),
        el('small', {}, Pc.context.area.label, ' · ', decision?.decision === 'UNAVAILABLE'
          ? t('当前不可用', 'Unavailable', '現在提供不可') : t('详情中核实供应', 'Check supply in details', '詳細で提供状況を確認')),
        el('strong', {}, decision?.price ? price(decision.price) : t('查看详情', 'View details', '詳細を見る'))));
  }
  function listing(ctx, reason) {
    const at = Pc.epoch;
    const scope = [ctx.region, ctx.market, ctx.area.area_ref, ctx.policy_rev].join('/');
    const params = new URLSearchParams(location.search);
    const initial = () => ({ category: '', brand: '', flow: '', sort: 'relevance', q: '' });
    const saved = history.state?.pcList;
    const back = saved?.scope === scope && reason !== 'change' ? saved : null;
    const filters = back ? { ...back.filters } : initial();
    if (!back && reason !== 'change') {
      for (const key of ['category', 'brand']) if (validRef(params.get(key))) filters[key] = params.get(key);
      if (Pc.flows.includes(params.get('flow'))) filters.flow = params.get('flow');
      if (Object.hasOwn(sortLabels, params.get('sort'))) filters.sort = params.get('sort');
    }
    let stack = back?.stack || [null];
    let sequence = 0, active, first = true;
    const save = focus => {
      const url = new URL(location.href);
      url.search = '';
      for (const k of ['flow', 'category', 'brand', 'sort']) if (filters[k] && filters[k] !== 'relevance') url.searchParams.set(k, filters[k]);
      history.replaceState({ pcList: { scope, filters, stack, focus, y: scrollY } }, '', url);
    };
    const search = el('input', { type: 'search', maxlength: 80, value: filters.q,
      placeholder: t('品牌、型号或关键词', 'Brand, model or keyword', 'ブランド・型番・キーワード'),
      'aria-label': t('搜索产品', 'Search products', '製品を検索') });
    const form = el('form', { class: 'pc-search', role: 'search', onsubmit: e => {
      e.preventDefault(); change({ q: search.value.trim() });
    } }, search, el('button', { type: 'submit', class: 'pc-btn pc-primary' }, t('搜索', 'Search', '検索')));
    search.addEventListener('search', () => { if (!search.value && filters.q) change({ q: '' }); });
    const counts = el('p', { role: 'status', class: 'pc-sub' });
    const tools = el('div', { class: 'pc-tools' });
    const results = el('div');
    const category = el('div');
    const brand = el('div');
    const services = el('div');
    const filtersPane = el('aside', { class: 'pc-filters', 'aria-label': filterTitle }, services, category, brand);
    const dialog = el('dialog', { class: 'pc-area pc-drawer', 'aria-label': filterTitle });
    const host = el('div', { class: 'pc-rail' }, filtersPane);
    const open = btn(filterTitle, () => {
      dialog.replaceChildren(btn(t('完成', 'Done', '完了'), () => dialog.close()), filtersPane);
      dialog.showModal();
    }, 'pc-btn pc-open');
    dialog.onclose = () => { host.append(filtersPane); open.focus(); };
    const grid = el('section', { class: 'pc-browse' }, host, el('div', {}, tools, counts, results));
    body.replaceChildren(el('div', { class: 'pc-lead' }, el('span', {}, Pc.label(ctx.area)), form), dialog, grid);
    const clear = () => { search.value = ''; change(initial()); };
    function change(patch) {
      Object.assign(filters, patch);
      stack = [null];
      if (!patch.sort) filters.sort = 'relevance';
      load(true);
    }
    const categoryTitle = t('商品分类', 'Categories', 'カテゴリー');
    const choice = (key, ref, text) => {
      const node = btn(text, () => change({ [key]: ref, ...(key === 'category' ? { brand: '' } : {}) }), 'pc-choice');
      node.setAttribute('aria-pressed', String(filters[key] === ref));
      return node;
    };
    function tree(nodes) {
      return el('ul', { class: 'pc-tree' }, nodes.map(node => {
        const chosen = choice('category', node.ref, node.label);
        if (!node.children?.length) return el('li', {}, chosen);
        const child = tree(node.children);
        return el('li', {}, chosen, el('details', { open: !!child.querySelector('[aria-pressed=true]') || node.ref === filters.category },
          el('summary', {}, t('子分类', 'Subcategories', 'サブカテゴリー')), child));
      }));
    }
    function facets(seq, signal) {
      const ok = () => seq === sequence && at === Pc.epoch;
      const failure = (target, retry) => e => { if (ok()) target.replaceChildren(problem(e, retry)); };
      const cats = () => {
        category.replaceChildren(pending());
        request('categories/tree', { flow: filters.flow }, { signal }).then(data => {
          if (ok()) category.replaceChildren(el('h2', {}, categoryTitle), choice('category', '', all), tree(data.roots));
        }).catch(failure(category, cats));
      };
      function brands(cursor) {
        if (!cursor) brand.replaceChildren(el('h2', {}, t('品牌', 'Brands', 'ブランド')), choice('brand', '', all));
        const tail = el('div', {}, pending());
        brand.append(tail);
        request('brands', { category: filters.category, flow: filters.flow, cursor, limit: 48 }, { signal }).then(data => {
          if (!ok()) return;
          tail.remove();
          for (const item of data.items) brand.append(choice('brand', item.ref, item.label));
          if (data.next_cursor) {
            const more = btn(t('更多品牌', 'More brands', 'さらに表示'), () => { more.remove(); brands(data.next_cursor); });
            brand.append(more);
          }
        }).catch(failure(tail, () => { tail.remove(); brands(cursor); }));
      }
      cats();
      brands();
    }
    function toolbar(sorts) {
      const allowed = Object.fromEntries(Object.entries(sortLabels).filter(([key]) =>
        !key.startsWith('price_') || sorts?.includes(key)));
      tools.replaceChildren(open,
        el('label', {}, t('排序', 'Sort', '並べ替え'), select(allowed, filters.sort, sort => change({ sort }))),
        btn(reset, clear, 'pc-link'));
      services.replaceChildren(el('h2', {}, t('业务类型', 'Service', 'サービス')),
        select({ '': all, ...names }, filters.flow, flow => change({ flow, category: '', brand: '' })));
      services.querySelector('select').setAttribute('aria-label', services.firstChild.textContent);
    }
    async function load(refresh, hint) {
      const seq = ++sequence;
      active?.abort();
      active = new AbortController();
      const signal = active.signal;
      counts.textContent = '';
      results.replaceChildren(pending());
      toolbar();
      if (refresh) facets(seq, signal);
      try {
        const data = await request('products', { ...filters, area_ref: ctx.area.area_ref, limit: 24, cursor: stack.at(-1) }, { signal });
        if (seq !== sequence || at !== Pc.epoch) return;
        toolbar(data.sorts);
        const cards = data.items.map(item => card(item, save, filters.flow)).filter(Boolean);
        counts.textContent = (hint || '') + t('本页 ', 'On this page · ', 'このページ · ') + cards.length;
        const move = forward => {
          if (forward) stack.push(data.next_cursor); else stack.pop();
          load(true);
          heading.focus();
        };
        const pager = el('nav', { class: 'pc-pager', 'aria-label': t('分页', 'Pages', 'ページ') },
          stack.length > 1 && btn(t('上一页', 'Previous', '前へ'), () => move(false)),
          el('span', {}, String(stack.length)), data.next_cursor && btn(t('下一页', 'Next', '次へ'), () => move(true)));
        results.replaceChildren(cards.length ? el('div', { class: 'pc-cards' }, cards) :
          notice(el('p', {}, t('当前服务地和筛选条件下没有匹配的产品。', 'No products match these filters and service area.',
            'この地域と条件に一致する製品はありません。')), btn(reset, clear)), pager);
        if (first && back?.focus) {
          document.getElementById(back.focus)?.focus({ preventScroll: true });
          window.scrollTo(0, back.y);
        }
        first = false;
        save();
      } catch (e) {
        if (seq !== sequence || at !== Pc.epoch) return;
        if (e.code === 'CURSOR_STALE' && stack.length > 1) {
          stack = [null];
          return load(true, t('目录已更新。', 'Catalog updated. ', '一覧が更新されました。'));
        }
        results.replaceChildren(problem(e, () => load(true)), btn(reset, clear));
      }
    }
    load(true);
  }
  function result(value, flow, ref, next) {
    const choices = {
      ASK_LOCATION: t('请先选择服务地。', 'Select a service area.', '地域を選択してください。'),
      INFO_ONLY: t('仅供了解技术资料。', 'Technical information only.', '技術情報のみ提供しています。'),
      UNAVAILABLE: t('所选条件下暂不可用。', 'Unavailable for this selection.', 'この条件では提供できません。'),
      INQUIRY: t('需人工核实。', 'A specialist needs to confirm.', '担当者による確認が必要です。'),
      QUOTE: t('需要单独报价。', 'A quotation is required.', '個別の見積りが必要です。'),
      CHECKOUT: t('可继续核对订单。', 'Order preview available.', '注文内容を確認できます。')
    };
    const box = notice(el('strong', {}, choices[value.decision] || Pc.unavailable()));
    if (value.price) box.append(el('p', {}, price(value.price)));
    if (value.decision === 'ASK_LOCATION') box.append(Pc.regionButton());
    if (value.decision === 'UNAVAILABLE') box.append(link(catalog, listTitle));
    const until = Math.min(...[value.expires_at, value.price?.valid_until].filter(Boolean).map(Date.parse));
    const remaining = until - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) return notice(t('请重新核实', 'Check again', '再確認してください'));
    box.append(el('small', {}, t('核实有效至 ', 'Valid until ', '有効期限 '), new Date(until).toLocaleString(Pc.locale())));
    const action = next?.(value) || (!next && value.allowed_actions?.length && service(flow, ref));
    if (action) box.append(action);
    setTimeout(() => {
      if (box.isConnected) box.replaceChildren(t('结果已过期，请重新核实。', 'Result expired. Check again.', '結果の有効期限が切れました。再確認してください。'));
    }, Math.min(2147483647, remaining));
    return box;
  }
  async function detail(ctx) {
    const at = Pc.epoch;
    const ref = root.dataset.ref;
    const data = await request('products/' + ref, { area_ref: ctx.area.area_ref });
    if (at !== Pc.epoch || data.public_id !== ref) return;
    heading.textContent = data.title;
    const pictures = data.media || [];
    const picture = el('div', { class: 'pc-picture' }, media(pictures[0]));
    const gallery = el('div', { class: 'pc-gallery' }, picture);
    if (pictures.length > 1) gallery.append(el('div', { class: 'pc-tools' }, pictures.map((m, i) =>
      btn(m.alt || String(i + 1), () => picture.replaceChildren(media(m))))));
    const destination = el('div');
    const variants = el('div');
    let serial = 0;
    const quantity = el('input', { type: 'number', min: 1, max: 100000, step: 1, value: '1', required: true });
    const business = (data.flows || []).filter(f => Object.hasOwn(names, f));
    const desired = new URLSearchParams(location.search).get('flow');
    const flow = select(Object.fromEntries(business.map(f => [f, names[f]])),
      business.includes(desired) ? desired : business[0], chooseFlow);
    let sku, timeout;
    function invalidate() {
      serial++;
      clearTimeout(timeout);
      destination.replaceChildren(pending());
      if (!quantity.validity.valid) { destination.replaceChildren(); return; }
      timeout = setTimeout(check, 250);
    }
    quantity.addEventListener('input', invalidate);
    function chooseFlow() {
      const options = (data.variants || []).filter(x => x.flow === flow.value && x.mode === ctx.area.mode);
      sku = select(Object.fromEntries(options.map(x => [x.offer_ref, x.label])), options[0]?.offer_ref, invalidate);
      variants.replaceChildren(...(options.length ? [el('label', {}, t('规格', 'Variant', '仕様'), sku)] : []));
      invalidate();
    }
    async function check() {
      const id = ++serial;
      const choice = (data.variants || []).find(x => x.offer_ref === sku?.value && x.flow === flow.value);
      const plan = { area_ref: ctx.area.area_ref, quantity: quantity.valueAsNumber, flow: flow.value, mode: ctx.area.mode };
      const input = { public_id: ref, plan };
      if (!plan.flow || !quantity.validity.valid || at !== Pc.epoch) return;
      destination.replaceChildren(pending());
      try {
        if (choice) {
          const found = await request('offerings/' + choice.offer_ref, { area_ref: plan.area_ref, flow: plan.flow });
          if (id !== serial || at !== Pc.epoch) return;
          if (found.public_id !== ref || found.variant_ref !== choice.variant_ref || found.mode !== plan.mode) throw new Error('offer');
          input.offer_ref = choice.offer_ref;
          input.variant_ref = choice.variant_ref;
        }
        const decision = await request('availability', {}, { method: 'POST', body: input });
        if (id !== serial || at !== Pc.epoch) return;
        // 仅普通购买复用现有结算入口。租期、适配和许可仍由对应业务页采集校验。
        const direct = plan.flow === 'buy' && decision.decision === 'CHECKOUT' && choice &&
          available.includes('buy') && PcUI.has('checkout') && PcUI.has('account') &&
          ctx.checkout_flows?.includes('buy') && decision.allowed_actions?.includes('preview');
        const next = direct ? () => PcUI.flowAction({ ctx, flow: plan.flow, v: {}, input, selected: data, decision }) : null;
        destination.replaceChildren(result(decision, plan.flow, ref, next));
      } catch (e) {
        if (id === serial && at === Pc.epoch) destination.replaceChildren(problem(e, check));
      }
    }
    const summary = el('div', { class: 'pc-form pc-supply' }, el('h3', {}, t('当地供应', 'Local availability', '現地の提供状況')),
      el('p', {}, Pc.label(ctx.area)), el('label', {}, t('业务类型', 'Service', 'サービス'), flow), variants,
      el('label', {}, t('数量', 'Quantity', '数量'), quantity), btn(t('核实供应', 'Check availability', '提供状況を確認'), check),
      destination, contact());
    if (ctx.session_state === 'authenticated' && PcUI.has('account')) {
      const profile = await request('me').catch(() => null);
      if (at !== Pc.epoch) return;
      if (profile?.actions?.includes('favorite')) {
        const favorite = el('form', {}, PcUI.submit(t('加入收藏', 'Save product', 'お気に入りに追加')));
        summary.append(PcUI.command(favorite, async (_, key) => {
          await PcUI.send('me/favorites', { public_id: ref }, key);
          return link('/account/assets/?kind=favorites', t('已收藏，查看收藏', 'Saved. View favorites', '保存済み・一覧を見る'));
        }));
      }
    }
    const related = el('section');
    // 先展示获准的本地技术资料。供应判定或报价失败时也保留商品原文。
    const description = [data.description, data.summary].find(s => s?.trim() && s.trim() !== data.title.trim());
    const specs = data.specs || [];
    const properties = [
      { label: t('品牌', 'Brand', 'ブランド'), value: data.brand?.label },
      { label: t('相关业务', 'Services', '関連サービス'), value: business.map(f => names[f]).join(' · ') }
    ].filter(row => row.value && !specs.some(s => s.label === row.label && s.value === row.value));
    const fields = rows => el('dl', { class: 'pc-spec' }, rows.flatMap(row => [el('dt', {}, row.label), el('dd', {}, row.value)]));
    const info = el('section', { class: 'pc-product-info' },
      el('h2', {}, t('产品详情', 'Product details', '製品詳細')),
      description && el('p', { class: 'pc-description' }, description),
      properties.length ? fields(properties) : null,
      el('h3', {}, t('技术参数', 'Specifications', '技術仕様')),
      specs.length ? fields(specs) : el('p', { class: 'pc-sub' },
        t('技术参数暂未发布，可联系团队索取。', 'Specifications have not been published. Contact us for details.', '仕様は未公開です。詳細はお問い合わせください。')),
      data.compatibility?.length ? el('h3', {}, t('兼容信息', 'Compatibility', '互換性')) : null,
      (data.compatibility || []).map(value => el('p', {}, value)),
      business.length ? summary : contact());
    body.replaceChildren(el('div', { class: 'pc-detail pc-product-view' }, gallery, info), related);
    if (business.length) chooseFlow();
    request('products/' + ref + '/related', { limit: 4 }).then(data => {
      if (at !== Pc.epoch || !data.items.length) return;
      related.append(el('h2', {}, t('相关产品', 'Related products', '関連製品')),
        el('div', { class: 'pc-cards' }, data.items.map(item => card(item))));
    }).catch(() => {});
  }
  PcUI.result = result;
  PcUI.card = card;
  if (root.dataset.page === 'catalog') bind(listing);
  if (root.dataset.page === 'detail') bind(detail);
})();
