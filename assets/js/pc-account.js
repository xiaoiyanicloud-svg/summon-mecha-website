(function () {
  'use strict';

  const { t, el, request, label } = Pc;
  const { root, body, btn, link, field, submit, notice, bind, command, send, money, requireCustomer, collection, has } = PcUI;
  const types = {
    orders: t('订单', 'Orders', '注文'), addresses: t('地址簿', 'Addresses', '住所録'),
    favorites: t('商品收藏', 'Saved products', 'お気に入り製品'), devices: t('设备登记', 'Registered devices', '登録機器'),
    entitlements: t('技能权益', 'Skill entitlements', 'スキル利用権'), after_sales: t('售后', 'After-sales', 'アフターサービス')
  };
  function editor(ctx, item, done) {
    const area = ctx.area;
    const form = el('form', { class: 'pc-form pc-panel' });
    if (area.mode !== 'shipping') return notice(t('请选择配送服务地。', 'Choose a shipping area.', '配送地域を選択してください。'), Pc.regionButton());
    const entry = (key, name, required = true) => field(name, key, key === 'phone' ? 'tel' : 'text',
      { required, value: item?.[key] || '', maxlength: key === 'line' ? 250 : 100 });
    form.append(el('strong', {}, label(area)), entry('recipient', t('收件人', 'Recipient', '受取人')),
      entry('phone', t('联系电话', 'Phone', '電話番号')), entry('line', t('详细地址', 'Street address', '番地・建物')),
      entry('postcode', t('邮编', 'Postal code', '郵便番号'), false),
      submit(t('保存到地址簿', 'Save address', '住所を保存')));
    if (item) form.append(btn(t('取消', 'Cancel', 'キャンセル'), () => form.remove(), 'pc-link'));
    return command(form, async (v, key) => {
      const data = { ...v, area_ref: area.area_ref, country: area.country, subdivision: area.subdivision || '', city: area.city };
      if (item) data.version = item.version;
      await send('me/addresses' + (item ? '/' + item.ref : ''), data, key, item ? 'PUT' : 'POST');
      done();
    });
  }
  function orderCard(order) {
    return el('article', { class: 'pc-panel' }, el('div', { class: 'pc-lead' },
      el('strong', {}, order.display_no), el('span', {}, order.status), el('span', {}, money(order.totals?.grand_total))),
    el('p', {}, order.placed_at), link('/account/orders/' + order.ref + '/', t('查看订单', 'View order', '注文を見る'), 'pc-link'));
  }
  function assetCard(item, reload) {
    const card = el('article', { class: 'pc-panel' }, el('strong', {}, item.title || types[item.kind]), el('p', {}, item.status));
    if (item.kind === 'devices') card.append(el('small', {}, t('登记记录不代表设备所有权。', 'Registration alone does not establish ownership.', '登録記録は所有権の証明にはなりません。')));
    if (item.actions.includes('remove')) {
      const form = el('form', {}, submit(t('移出收藏', 'Remove from saved', 'お気に入りから削除')));
      card.append(command(form, async (_, key) => { await send('me/favorites/' + item.ref, {}, key, 'DELETE'); reload(); }));
    }
    return card;
  }
  bind(async ctx => {
    if (!requireCustomer(ctx)) return;
    const me = await request('me');
    const nav = el('nav', { class: 'pc-account-nav', 'aria-label': t('客户中心', 'My account', 'マイページ') },
      el('strong', {}, me.display_name), el('small', {}, Object.values(me.masked_contacts).filter(Boolean).join(' · ')));
    for (const [key, name] of Object.entries(types)) {
      const href = key === 'orders' ? '/account/orders/' : '/account/assets/?kind=' + key;
      nav.append(link(href, name + ' · ' + me.asset_counts[key]));
    }
    if (has('inquiries')) nav.append(link('/account/inquiries/', t('我的询盘', 'Inquiries', 'お問い合わせ')));
    if (ctx.account.methods.includes('link')) nav.append(link('/account/link/', t('验证新邮箱', 'Verify new email', '新しいメールを認証')));
    const pane = el('section', { class: 'pc-stack' });
    body.replaceChildren(el('div', { class: 'pc-browse' }, nav, pane));
    const kind = new URLSearchParams(location.search).get('kind');
    if (root.dataset.page === 'order') {
      const order = await request('orders/' + root.dataset.ref);
      pane.append(el('h2', {}, order.display_no), el('p', {}, order.status, ' · ', order.placed_at));
      for (const line of order.lines) pane.append(el('div', { class: 'pc-panel' }, line.title, ' × ', String(line.quantity), ' · ', money(line.total)));
      pane.append(el('strong', {}, money(order.totals.grand_total)), link('/account/orders/', types.orders));
    } else if (root.dataset.page === 'assets' && Object.hasOwn(types, kind) && kind !== 'orders') {
      pane.append(el('h2', {}, types[kind]));
      if (kind === 'addresses') {
        const holder = el('div');
        const refresh = () => holder.replaceChildren(collection('me/addresses', {}, item => {
          const card = el('article', { class: 'pc-panel' }, el('strong', {}, item.recipient + ' · ' + (item.phone || '')),
            el('p', {}, [item.country, item.subdivision, item.city, item.line, item.postcode].filter(Boolean).join(' ')));
          if (me.actions.includes('address')) card.append(btn(t('编辑', 'Edit', '編集'), () => {
            card.querySelector('form')?.remove();
            card.append(editor(ctx, item, refresh));
          }));
          return card;
        }));
        refresh();
        pane.append(holder);
        if (me.actions.includes('address')) pane.append(el('h2', {}, t('新增地址', 'New address', '住所を追加')),
          editor(ctx, null, () => { pane.querySelector(':scope > form')?.reset(); refresh(); }));
      } else pane.append(collection('me/assets', { kind }, assetCard));
    } else {
      pane.append(el('h2', {}, types.orders), collection('orders', {}, orderCard));
    }
  });
})();
