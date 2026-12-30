(function () {
  'use strict';
  const { el, t, money, request, validRef } = Pc;
  const { notice, contact, btn, field, command, send, submit, link, evidence, errorText } = PcUI;
  const words = {
    deposit: t('另付押金', 'Separate deposit', '別途保証金'),
    payment: t('订单应付', 'Order payment', '注文金額'),
    unknown: t('银行结果待核对，请勿重复付款。', 'Checking the payment. Do not pay again.', '結果を確認中です。再度支払わないでください。'),
    failed: t('未收款，请刷新订单。', 'Not collected. Refresh your order.', '未入金です。注文を更新してください。'),
    corporate: t('对公转账', 'Bank transfer', '法人振込'),
    awaiting_transfer: t('等待转账登记', 'Awaiting transfer notice', '振込情報の登録待ち'),
    reviewing: t('正在复核到账', 'Under review', '入金確認中'),
    confirmed: t('已确认到账', 'Payment confirmed', '入金済み'),
    rejected: t('凭证未获批准，请联系顾问核实。', 'Notice not approved. Contact us.', '振込報告が承認されませんでした。お問い合わせください。'),
    canceled: t('订单已取消', 'Order cancelled', 'キャンセル済み'),
    reconciling: t('正在核对，请勿重复付款。', 'Reconciling. Do not pay again.', '照合中です。重複して支払わないでください。')
  };
  function noticeForm(ctx, order, result, destination, refresh) {
    const attachment = evidence(ctx, 'corporate', order.ref);
    if (attachment) destination.append(attachment);
    const report = el('form', { class: 'pc-form pc-panel', autocomplete: 'off' },
      field(t('汇款人或单位', 'Payer', '振込名義'), 'payer_name', 'text', { required: true, maxlength: 120 }),
      field(t('银行流水号', 'Bank reference', '銀行取引番号'), 'bank_reference', 'text', { required: true, maxlength: 120 }),
      field(t('汇款时间（本机时区）', 'Transfer time (your time zone)', '送金日時（端末の時間帯）'),
        'transferred_at', 'datetime-local', { step: 1, required: true }),
      field(t('附上已上传并通过扫描的凭证', 'Include the uploaded, scanned receipt', '検査済みの振込証明を添付'),
        'include', 'checkbox', { disabled: !attachment }),
      field(t('确认已按此金额汇款', 'I transferred this amount', 'この金額を振り込みました') + ' · ' + money(result.amount),
        'confirmed', 'checkbox', { required: true }), submit(t('登记转账凭证', 'Submit transfer notice', '振込情報を登録')));
    destination.append(command(report, async (v, key) => {
      const data = { version: order.version, payer_name: v.payer_name.trim(), bank_reference: v.bank_reference.trim(),
        transferred_at: new Date(v.transferred_at).toISOString().replace(/\.\d{3}Z$/, 'Z'), amount: result.amount };
      if (v.include) {
        data.proof_ref = Pc.recall('proof.' + order.ref + '.corporate');
        if (!validRef(data.proof_ref)) return t('请先上传凭证。', 'Upload a receipt first.', '先に証明書をアップロードしてください。');
      }
      const ack = await send('orders/' + order.ref + '/corporate-notices', data, key);
      report.replaceWith(notice(el('p', {}, t('已登记，仍需财务复核。', 'Notice submitted for finance review.', '登録済みです。経理が確認します。')),
        el('small', {}, ack.notice_ref), btn(t('查询', 'Check', '照会'), refresh)));
    }));
  }

  PcUI.orderPayments = (ctx, order) => {
    const target = el('section', { class: 'pc-stack' });
    let ref = order.payment_attempt, version = 0, polls = 0;
    const path = 'orders/' + order.ref + '/payment-attempts';
    const again = t('刷新到账状态', 'Check payment', '入金状況を確認');
    async function refresh() {
      if (ctx !== Pc.context || !validRef(ref)) return;
      const id = ++version;
      try {
        const result = await request(path + '/' + ref);
        if (id === version && target.isConnected) show(result);
      } catch (e) {
        if (id === version && target.isConnected) target.replaceChildren(notice(errorText(e), btn(again, refresh)));
      }
    }
    function show(result) {
      if (!validRef(result.attempt_ref) || ctx !== Pc.context) return;
      ref = result.attempt_ref;
      const current = ++version;
      const status = result.state || result.status;
      target.replaceChildren(el('h3', {}, words[status] || status), el('strong', {}, money(result.amount)),
        el('div', { class: 'pc-tools' }, btn(again, refresh), link('/account/orders/' + order.ref + '/',
          t('刷新订单', 'Refresh order', '注文を更新'))));
      if (result.part) target.prepend(el('p', {}, words[result.part]));
      if (result.part === 'payment' && status === 'confirmed' && order.deposits.length) {
        target.append(notice(t('货款已确认。请刷新订单核对另付押金。', 'Payment confirmed. Refresh the order to review the separate deposit.',
          '入金を確認しました。注文を更新して別途保証金をご確認ください。')));
      }
      const action = result.next_action;
      if (status === 'awaiting_transfer' && action?.type === 'transfer' && action.order_ref === order.ref) {
        const account = action.account;
        const card = el('div', { class: 'pc-panel' },
          el('h4', {}, t('核对收款账户', 'Check the payee', '振込先の確認')),
          el('p', {}, account.account_name), el('p', {}, account.bank_name), el('strong', {}, account.account_no),
          el('p', {}, t('请备注订单号', 'Include order number', '注文番号を記載'), ' · ', order.display_no),
          el('p', {}, t('有效至', 'Valid until', '有効期限'), ' ', new Date(result.expires_at).toLocaleString(Pc.locale())));
        const left = Date.parse(result.expires_at) - Date.now();
        if (left > 0 && left <= 3600000) {
          target.append(card);
          setTimeout(() => { if (current === version) card.replaceWith(notice(words.reconciling, btn(again, refresh))); }, left);
        }
      }
      if (result.can_report) noticeForm(ctx, order, result, target, refresh);
      else if (['reviewing', 'reconciling', 'pending', 'processing'].includes(status) && polls++ < 5) {
        setTimeout(() => { if (current === version && target.isConnected && !document.hidden) refresh(); }, 12000);
      } else if (status === 'rejected') target.append(contact());
    }
    if (validRef(ref)) refresh();
    else if (order.allowed_actions.includes('payment')) {
      if (order.payment_part) {
        const due = order.payment_part === 'deposit' ? order.totals.deposit_separate_minor : order.totals.order_due_minor;
        target.append(el('p', {}, words[order.payment_part], ' · ', money({ ...order.totals, amount_minor: due })));
      }
      for (const method of order.payment_methods || []) {
        const form = el('form', {}, submit(words[method] || method));
        target.append(command(form, async (_, key) => {
          const result = await send(path, { version: order.version, method, return_key: 'order' }, key);
          if (target.isConnected) show(result);
        }));
      }
    }
    return target;
  };
})();
