(function () {
  'use strict';
  const { el, t, request, money } = Pc;
  const { body, bind, link, btn, contact, notice, field, command, submit, names } = PcUI;
  const fees = {
    goods_minor: t('商品小计', 'Items', '商品小計'),
    discount_minor: t('优惠', 'Discount', '割引'),
    tax_extra_minor: t('另计税费', 'Additional tax', '別途税金'),
    delivery_minor: t('运费', 'Delivery', '送料'),
    service_minor: t('安装服务', 'Installation', '設置費'),
    order_due_minor: t('订单应付', 'Order amount', 'ご注文金額'),
    deposit_separate_minor: t('另付押金', 'Separate deposit', '別途保証金'),
    funds_required_minor: t('合计所需资金', 'Funds required', '必要資金合計')
  };
  const amount = (totals, value) => money({ ...totals, amount_minor: value });
  function place(ctx, result, editor, target, interrupt) {
    const name = field(t('收货联系人', 'Recipient', '受取人'), 'name', 'text', { required: true, maxlength: 64 });
    const phone = field(t('联系电话', 'Phone', '電話番号'), 'phone', 'tel', { required: true, minlength: 6, maxlength: 32 });
    const submitOrder = submit(t('确认下单', 'Place order', '注文を確定'));
    const confirm = el('form', { class: 'pc-form', autocomplete: 'off' },
      el('p', {}, t('可用付款方式', 'Available payment methods', '利用できる支払い方法'), ' · ',
        result.allowed_methods.map(k => k === 'corporate' ? t('对公转账', 'Bank transfer', '法人振込') : k).join(' / ')),
      name, phone, field(t('登记发票需求', 'Request an invoice', '請求書を希望'), 'invoice', 'checkbox'),
      field(t('已核对交付条件、数量、应付及另付押金', 'I confirm delivery terms, quantities, amount and separate deposit.',
        '提供条件、数量、金額、別途保証金を確認しました'), 'confirmed', 'checkbox', { required: true }), submitOrder);
    let frozen;
    command(confirm, async (v, key) => {
      if (ctx !== Pc.context || !confirm.isConnected) return;
      if (!frozen) {
        if (!v.confirmed || (result.contract && !v.contractAccepted) || Date.now() >= Date.parse(result.expires_at)) return PcUI.errorText({ code: 'RECONFIRM_REQUIRED' });
        frozen = { key, data: { preview_ref: result.preview_ref, terms_hash: result.terms_hash, confirmation: true,
          contact: { name: v.name.trim(), phone: v.phone.trim() }, address_ref: result.address_ref,
          invoice_preference: !!v.invoice } };
        interrupt();
        for (const control of editor.elements) control.disabled = true;
      }
      try {
        const order = await PcUI.send('orders', frozen.data, frozen.key);
        if (Pc.context !== ctx || !Pc.validRef(order.ref)) return;
        PcUI.storeSelection(null);
        location.replace(Pc.prefix() + '/account/orders/' + order.ref + '/');
      } catch (e) {
        if (ctx !== Pc.context) return;
        if ([400, 403, 409, 422].includes(e.status) && !['PREVIEW_CONSUMED', 'IDEMPOTENCY_CONFLICT'].includes(e.code)) {
          for (const control of editor.elements) control.disabled = false;
          target.replaceChildren(notice(PcUI.errorText(e),
            btn(t('重新核对', 'Review again', '再確認'), () => editor.requestSubmit())));
          return;
        }
        // 断网或网关未确认时固定原始提交，超时后仍可按同键查询已入单结果。
        name.querySelector('input').readOnly = true;
        phone.querySelector('input').readOnly = true;
        confirm.querySelectorAll('input[type=checkbox]').forEach(item => { item.onclick = event => event.preventDefault(); });
        submitOrder.textContent = t('按原提交重试', 'Retry original request', '同じ内容で再試行');
        return notice(PcUI.errorText(e), link('/account/orders/', t('先查询我的订单', 'Check my orders first', '先に注文を確認')));
      }
    });
    if (result.contract) {
      const agree = field(t('已阅读并接受以上合同条款', 'I have read and accept the contract above.', '契約条件を読み、同意しました'),
        'contractAccepted', 'checkbox', { required: true });
      confirm.insertBefore(agree, submitOrder);
    }
    target.append(confirm);
  }
  function render(ctx) {
    const cart = PcUI.selection(ctx);
    if (!cart) return body.replaceChildren(notice(link('/products/', t('先选择当地可售产品', 'Choose a local product', '地域の製品を選択'))));
    const form = el('form', { class: 'pc-form', autocomplete: 'off' });
    const panel = el('aside', { class: 'pc-aside', 'aria-live': 'polite' });
    const scope = el('p', {}, Pc.label(ctx.area), ' · ', ctx.area.timezone);
    const totals = el('div'), feedback = el('div'), confirm = el('div');
    panel.append(scope, totals, feedback, confirm);
    let revision = 0, last, timer;
    function invalidate() {
      revision++;
      clearTimeout(timer);
      totals.replaceChildren();
      feedback.replaceChildren();
      confirm.replaceChildren();
    }
    form.addEventListener('input', invalidate);
    const again = link('/services/' + cart.flow + '/', names[cart.flow]);
    form.append(el('h2', {}, names[cart.flow]));
    cart.items.forEach((item, i) => {
      const line = el('article', { class: 'pc-stack' }, el('strong', {}, item.title), el('p', {}, item.label),
        field(t('数量', 'Quantity', '数量'), 'qty' + i, 'number', { min: 1, max: cart.flow === 'skills' ? 1 : 999, value: item.quantity, required: true }));
      if (item.compatibility) line.append(el('p', {}, [item.compatibility.model, item.compatibility.hardware,
        item.compatibility.interfaces].join(' · ')));
      if (item.plans.length) line.append(field(t('租赁方案', 'Rental plan', 'レンタルプラン'), 'plan' + i, 'select',
        { options: { '': t('标准日租', 'Standard daily rate', '標準日額'), ...Object.fromEntries(item.plans.map(x => [x.ref, x.label])) } }));
      line.append(btn(t('移除', 'Remove', '削除'), () => {
        cart.items.splice(i, 1);
        PcUI.storeSelection(cart);
        invalidate();
        render(ctx);
      }));
      form.append(line);
    });
    form.append(again);
    if (cart.flow === 'rent') form.append(field(t('起租日', 'Start', '開始日'), 'start_on', 'date', { required: true, value: cart.start_on }),
      field(t('计费日数', 'Billable days', '利用日数'), 'duration_days', 'number', { min: 1, max: 3650, required: true, value: cart.duration_days }));
    if (ctx.session_state === 'authenticated') {
      const holder = field(t('收货地址', 'Address', 'お届け先'), 'address_ref', 'select', {
        options: { '': t('暂不选择，仅试算', 'Preview without an address', '住所なしで試算') }
      });
      const more = btn(t('更多地址', 'More addresses', 'その他の住所'), () => load(cursor));
      let cursor;
      async function load(next) {
        more.disabled = true;
        try {
          const page = await request('me/addresses', { cursor: next });
          if (ctx !== Pc.context) return;
          for (const row of page.items) holder.querySelector('select').add(new Option(
            [row.recipient, row.city, row.line].join(' · '), row.ref));
          cursor = page.next_cursor;
          more.hidden = !cursor;
        } catch (e) { feedback.replaceChildren(PcUI.errorText(e)); }
        finally { more.disabled = false; }
      }
      form.append(holder, more, link('/account/assets/?kind=addresses', t('管理地址', 'Manage addresses', '住所を管理')));
      load();
      if (cart.items.length === 1 && cart.flow !== 'parts' && cart.flow !== 'skills') form.append(
        field(t('议价批准编号（可选）', 'Approved price reference (optional)', '承認済み価格番号（任意）'), 'approval_ref', 'text', { maxlength: 80 }));
    }
    const update = submit(t('重新核价', 'Get current totals', '再計算'));
    form.append(update);
    body.replaceChildren(el('div', { class: 'pc-split' }, form, panel));
    command(form, async v => {
      invalidate();
      const current = revision;
      const data = { flow: cart.flow, mode: ctx.area.mode, area_ref: ctx.area.area_ref, items: cart.items.map((item, i) => {
        const line = { offer_ref: item.offer_ref, variant_ref: item.variant_ref, quantity: Number(v['qty' + i]) };
        if (v['plan' + i]) line.rental_plan_ref = v['plan' + i];
        if (item.compatibility) line.compatibility = item.compatibility;
        item.quantity = line.quantity;
        return line;
      }) };
      if (cart.flow === 'skills') data.device_ref = cart.items[0].device_ref;
      if (cart.flow === 'rent') {
        data.start_on = cart.start_on = v.start_on;
        data.duration_days = cart.duration_days = Number(v.duration_days);
      }
      PcUI.storeSelection(cart);
      if (v.address_ref) data.address_ref = v.address_ref;
      if (v.approval_ref?.trim()) data.approval_ref = v.approval_ref.trim();
      const result = await request('orders/preview', {}, { method: 'POST', body: data });
      if (ctx !== Pc.context || revision !== current || !form.isConnected) return;
      const listing = el('dl', { class: 'pc-spec' });
      for (const item of result.items) {
        const source = cart.items.find(row => row.offer_ref === item.offer_ref);
        if (!source) throw new Error('offer');
        listing.append(el('dt', {}, source.label + ' × ' + item.quantity), el('dd', {}, amount(result.totals, item.line_minor)));
        if (item.approval_applied) listing.append(el('dt', {}, t('议价单价', 'Agreed price', '合意単価')),
          el('dd', {}, amount(result.totals, item.unit_minor)));
      }
      if (result.start_on) totals.append(el('p', {}, result.start_on, ' — ', result.last_on, ' · ',
        t('归还边界', 'Return by', '返却期限'), ' ', result.end_exclusive));
      for (const [key, label] of Object.entries(fees)) {
        const before = last?.totals[key];
        const now = result.totals[key];
        listing.append(el('dt', {}, label), el('dd', {}, before && before !== now ?
          amount(last.totals, before) + ' → ' + amount(result.totals, now) : amount(result.totals, now)));
      }
      if (last && JSON.stringify([last.items, last.price_versions, last.allowed_methods, last.address_ref, last.contract]) !==
          JSON.stringify([result.items, result.price_versions, result.allowed_methods, result.address_ref, result.contract])) {
        totals.append(notice(t('选项、价目或支付条件已变，请重新核对。', 'Selection, rates or payment terms changed. Review again.',
          '選択、料金または支払条件が変わりました。再確認してください。')));
      }
      last = result;
      totals.append(listing, el('p', {}, t('有效至', 'Valid until', '有効期限'), ' ', new Date(result.expires_at).toLocaleString(Pc.locale())),
        el('small', {}, t('试算不占库存，押金另行办理。', 'No stock is reserved. Deposits are handled separately.', '試算では在庫を確保しません。保証金は別途手続きします。')));
      if (result.contract) totals.append(PcUI.contractTerms(result.contract));
      if (result.requires_login) confirm.append(PcUI.login('/checkout/'));
      else if (!result.address_ref) confirm.append(notice(t('下单前请选择地址并重新核价。', 'Select an address and refresh totals to order.', '注文前に住所を選び再計算してください。')));
      else if (!result.allowed_methods.length) confirm.append(notice(PcUI.errorText({ code: 'PAYMENT_UNAVAILABLE' }), contact()));
      else if (result.can_submit) place(ctx, result, form, confirm, () => clearTimeout(timer));
      else confirm.append(contact());
      timer = setTimeout(() => {
        if (current === revision) confirm.replaceChildren(notice(PcUI.errorText({ code: 'RECONFIRM_REQUIRED' })));
      }, Math.max(0, Date.parse(result.expires_at) - Date.now()));
    }, feedback);
    form.requestSubmit();
  }
  bind(render);
})();
