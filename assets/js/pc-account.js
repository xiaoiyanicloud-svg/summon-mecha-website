(function () {
  'use strict';

  const { t, el, request, label } = Pc;
  const { root, body, btn, link, field, submit, notice, bind, command, send, money, requireCustomer, collection, has } = PcUI;
  const types = {
    orders: t('订单', 'Orders', '注文'), addresses: t('地址簿', 'Addresses', '住所録'),
    favorites: t('商品收藏', 'Saved products', 'お気に入り製品'), devices: t('设备登记', 'Registered devices', '登録機器'),
    entitlements: t('技能权益', 'Skill entitlements', 'スキル利用権'), after_sales: t('售后', 'After-sales', 'アフターサービス')
  };
  const defaultLabel = t('默认地址', 'Default address', '既定の住所');
  function editor(ctx, item, done) {
    const area = ctx.area;
    const form = el('form', { class: 'pc-form pc-panel' });
    if (area.mode !== 'shipping') return notice(t('请选择配送服务地。', 'Choose a shipping area.', '配送地域を選択してください。'), Pc.regionButton());
    const entry = (key, name, required = true) => field(name, key, key === 'phone' ? 'tel' : 'text',
      { required, value: item?.[key] || '', maxlength: key === 'line' ? 250 : 100 });
    form.append(el('strong', {}, label(area)), entry('recipient', t('收件人', 'Recipient', '受取人')),
      entry('phone', t('联系电话', 'Phone', '電話番号')), entry('line', t('详细地址', 'Street address', '番地・建物')),
      entry('postcode', t('邮编', 'Postal code', '郵便番号'), false),
      item?.default ? el('strong', {}, defaultLabel)
        : field(t('设为默认地址', 'Use as default address', '既定の住所に設定'), 'default', 'checkbox', { value: 'yes' }),
      submit(t('保存到地址簿', 'Save address', '住所を保存')));
    if (item) form.append(btn(t('取消', 'Cancel', 'キャンセル'), () => form.remove(), 'pc-link'));
    return command(form, async (v, key) => {
      const data = { ...v, area_ref: area.area_ref, country: area.country, subdivision: area.subdivision || '', city: area.city };
      if (item) data.version = item.version;
      if (data.default === 'yes') data.default = true;
      await send('me/addresses' + (item ? '/' + item.ref : ''), data, key, item ? 'PUT' : 'POST');
      done();
    });
  }
  const buckets = {
    total: t('全部', 'All', 'すべて'), pending: t('待付款', 'Awaiting payment', '支払待ち'),
    confirm: t('待确认', 'Awaiting confirmation', '確認待ち'), active: t('履约中', 'In progress', '履行中'),
    completed: t('已完成', 'Completed', '完了'), cancelled: t('已取消', 'Cancelled', 'キャンセル済み'),
    scene: t('场景项目', 'Projects', 'プロジェクト')
  };
  const paid = {
    confirmed: t('已核实到账', 'Payment confirmed', '入金確認済み'),
    reviewing: t('到账审核中', 'Reviewing payment', '入金確認中'),
    unconfirmed: t('未确认到账', 'Payment unconfirmed', '入金未確認')
  };
  function orderList() {
    const filters = el('form', { class: 'pc-tools' },
      field(t('业务', 'Service', 'サービス'), 'flow', 'select', { options: { '': buckets.total, ...PcUI.names } }),
      field(t('起始日期', 'From', '開始日'), 'from', 'date'), field(t('截止日期', 'Through', '終了日'), 'to', 'date'),
      submit(t('查询', 'Search', '検索')));
    const tabs = el('div', { class: 'pc-tools' });
    const results = el('div');
    let selected = 'total', revision = 0;
    function refresh() {
      const id = ++revision;
      const params = Object.fromEntries([...new FormData(filters)].filter(([, value]) => value));
      params.bucket = selected;
      results.replaceChildren(collection('orders', params, orderCard, null, page => {
        if (id !== revision) return;
        tabs.replaceChildren(...Object.entries(page.counts).map(([k, count]) => {
          const choice = btn((buckets[k] || k) + ' · ' + count, () => { selected = k; refresh(); });
          choice.setAttribute('aria-pressed', String(selected === k));
          choice.disabled = k === selected;
          return choice;
        }));
      }));
    }
    filters.onsubmit = event => { event.preventDefault(); selected = 'total'; refresh(); };
    refresh();
    return el('div', { class: 'pc-stack' }, filters, tabs, results);
  }
  const claims = {
    return_refund: t('退货退款', 'Return and refund', '返品・返金'), refund: t('退款', 'Refund', '返金'),
    repair: t('维修', 'Repair', '修理'), exchange: t('换货', 'Exchange', '交換'), complaint: t('反馈', 'Complaint', 'ご意見')
  };
  const refundLabels = {
    refunded: t('已核实退款', 'Refund verified', '返金確認済み'), pending: t('退款待核', 'Refund pending', '返金確認中'),
    failed: t('退款失败', 'Refund failed', '返金失敗'), none: t('暂无退款记录', 'No refund recorded', '返金記録なし')
  };
  function trackCase(ref, title) {
    const out = el('div', { role: 'status' });
    const refresh = btn(title, async () => {
      refresh.disabled = true;
      try {
        const row = await request('after-sales/' + ref);
        out.replaceChildren(el('p', {}, row.ticket_ref), el('p', {}, claims[row.type] || row.type, ' × ', String(row.quantity),
          ' · ', row.status, ' · ', refundLabels[row.refund_state] || row.refund_state, ' ', money(row.refunded)),
        link('/account/orders/' + row.order_ref + '/', t('关联订单', 'Related order', '関連注文')));
      } catch (e) { out.replaceChildren(PcUI.errorText(e)); }
      finally { refresh.disabled = false; }
    });
    return el('div', { class: 'pc-panel' }, refresh, out);
  }
  function caseForms(ctx, order) {
    const group = el('section', { class: 'pc-stack' });
    const rows = order.lines.filter(item => item.claimable > 0 && item.claim_types?.length);
    if (rows.length) {
      const details = el('details', {}, el('summary', {}, t('申请售后', 'Request support', 'アフターサービスの申請')));
      const upload = PcUI.evidence(ctx, 'after_sale', order.ref);
      if (upload) details.append(upload);
      for (const row of rows) {
        const form = el('form', { class: 'pc-form pc-panel' }, el('strong', {}, row.title),
          field(types.after_sales, 'type', 'select', { options: Object.fromEntries(row.claim_types.map(k => [k, claims[k] || k])) }),
          field(t('申请数量', 'Quantity', '申請数量') + ' ≤ ' + row.claimable, 'quantity', 'number',
            { required: true, min: 1, max: row.claimable, step: 1, value: 1 }),
          field(t('具体原因', 'Details', '詳しい理由'), 'reason', 'textarea', { required: true, minlength: 4, maxlength: 1900 }),
          field(t('附上最近上传的已扫描材料', 'Include the last scanned document', '直近の検査済み資料を添付'), 'proof',
            'checkbox', { disabled: !upload }), submit(t('提交售后申请', 'Submit request', '申請を送信')));
        details.append(command(form, async (v, key) => {
          const data = { version: order.version, line_ref: row.line_ref, quantity: Number(v.quantity), type: v.type, reason: v.reason.trim() };
          if (v.proof) {
            const proof = Pc.recall('proof.' + order.ref + '.after_sale');
            if (!Pc.validRef(proof)) return t('请先上传材料。', 'Upload a document first.', '先に資料をアップロードしてください。');
            data.evidence_refs = [proof];
          }
          const ack = await send('orders/' + order.ref + '/after-sales', data, key);
          form.replaceWith(notice(el('p', {}, t('申请已受理，退款以实际核验为准。', 'Request received. Refunds require verification.',
            '申請を受け付けました。返金には別途確認が必要です。')), el('small', {}, ack.ticket_ref),
          trackCase(ack.ticket_ref, t('查询处理进度', 'Check progress', '進捗を確認'))));
        }));
      }
      group.append(details);
    }
    for (const row of order.after_sales || []) group.append(trackCase(row.ticket_ref,
      [claims[row.type] || row.type, row.status, refundLabels[row.refund_state] || row.refund_state].join(' · ')));
    return group;
  }
  function orderCard(order) {
    return el('article', { class: 'pc-panel' }, el('div', { class: 'pc-lead' },
      el('strong', {}, order.display_no), el('span', {}, buckets[order.bucket] || order.bucket, ' · ', order.status), el('span', {}, money(order.totals?.grand_total))),
    el('p', {}, order.placed_at, ' · ', PcUI.names[order.flow] || order.flow, ' × ', String(order.quantity), ' ', paid[order.payment_state] || order.payment_state), link('/account/orders/' + order.ref + '/', t('查看订单', 'View order', '注文を見る'), 'pc-link'));
  }
  function licensePanel(item) {
    const ctx = Pc.context;
    const pane = el('details', { class: 'pc-stack' },
      el('summary', {}, t('授权与人工安装', 'License and manual installation', '利用権と手動インストール')));
    const content = el('section', { class: 'pc-stack' });
    pane.append(content);
    let loaded = false, sequence = 0;
    const endpoint = 'entitlements/' + item.ref;
    async function show(device) {
      const n = ++sequence;
      content.replaceChildren(PcUI.pending());
      try {
        const q = await request(endpoint, { device_ref: device });
        if (ctx !== Pc.context || n !== sequence) return;
        content.replaceChildren(el('p', {}, q.region, ' · ', q.market, ' · ', q.status, q.expires_at && ' · ' + q.expires_at));
        const history = el('details', {}, el('summary', {}, t('购买与交付记录', 'Purchase and delivery history', '購入・提供履歴')));
        if (q.order_ref) history.append(link('/account/orders/' + q.order_ref + '/', t('订单和售后', 'Order and support', '注文・サポート')));
        if (q.project_ref && has('projects')) history.append(link('/account/projects/' + q.project_ref + '/',
          t('项目申请与申诉', 'Project requests and appeals', '案件申請・異議申立')));
        history.append(el('p', {}, [q.order_status, q.granted_at, q.after_sale_status, q.suspension].filter(Boolean).join(' · ')));
        for (const row of q.history || []) history.append(el('p', {}, row.issued_at, ' · ', row.status,
          row.customer_report && ' · ' + t('客户自报', 'Customer report', 'お客様の申告') + ' ' + row.customer_report));
        history.append(el('small', {}, t('临时出境保留原归属。永久转区暂未开放，已下载的文件不会自动卸载。',
          'Travel does not transfer ownership. Permanent transfers are unavailable. Downloads cannot be uninstalled automatically.',
          '一時出国で所有権は変わりません。恒久移管は未対応です。取得済みのファイルは自動削除されません。')));
        content.append(history);
        if (!q.device_ref) {
          content.append(el('p', {}, t('请选择一台已核实归属的设备。', 'Choose a device with confirmed ownership.', '所有権確認済みの機器を選択してください。')),
            collection('me/assets', { kind: 'devices' }, entry => entry.ownership === 'confirmed' ?
              btn([entry.title, entry.model, entry.firmware, entry.ref.slice(0, 8)].filter(Boolean).join(' · '), () => show(entry.ref)) :
              el('span', {}, t('设备待确权', 'Ownership pending', '所有権確認待ち'))));
          return;
        }
        const previous = q.last_delivery;
        if (previous) {
          content.append(el('p', {}, t('最近交付记录', 'Latest delivery', '最新の提供記録'), ' · ', previous.status,
            previous.served_at && ' · ' + previous.served_at));
          if (previous.customer_report) content.append(el('p', {}, t('客户自报', 'Customer report', 'お客様の申告'), ' · ', previous.customer_report));
          else if (previous.status === 'served') {
            const proof = PcUI.evidence(ctx, 'installation', q.ref);
            if (proof) content.append(proof);
            const form = el('form', { class: 'pc-form' }, field(t('人工安装结果', 'Manual installation result', '手動インストール結果'),
              'result', 'select', { required: true, options: { '': '—', installed: t('已安装', 'Installed', '完了'),
                failed: t('安装失败', 'Failed', '失敗'), not_installed: t('尚未安装', 'Not installed', '未実施') } }),
            proof && field(t('附上最新材料', 'Attach latest file', '最新資料を添付'), 'include', 'checkbox'),
            submit(t('提交自报结果', 'Submit report', '申告を送信')));
            content.append(command(form, async (v, key) => {
              const evidence_refs = v.include ? [Pc.recall('proof.' + q.ref + '.installation')] : [];
              if (!evidence_refs.every(Pc.validRef)) return t('请先上传材料。', 'Upload a file first.', '資料をアップロードしてください。');
              await send(endpoint + '/installation-report', { version: q.version, delivery_ref: previous.delivery_ref,
                device_ref: q.device_ref, result: v.result, evidence_refs }, key);
              if (ctx === Pc.context) show(q.device_ref);
            }));
          }
        }
        if (q.reason || !q.allowed_actions.includes('acknowledge')) {
          content.append(notice(t('当前无法交付，请核实付款、退款、设备归属及版本许可。',
            'Delivery is unavailable. Check payment, refunds, ownership and version rights.',
            '提供できません。入金、返金、所有権、バージョンの許可をご確認ください。'), PcUI.contact()));
          return;
        }
        const risk = q.disclosure;
        const copy = el('p', {}, q.manual);
        copy.style.whiteSpace = 'pre-line';
        const form = el('form', { class: 'pc-form' },
          el('p', {}, q.model, ' · ', q.firmware, ' · v', q.skill_version, ' · ', q.license_until),
          copy, el('h3', {}, risk.label), el('p', {}, risk.summary));
        for (const [i, point] of risk.items.entries()) form.append(field(point.text, 'check_' + i, 'checkbox', { required: true }));
        form.append(field(t('已阅读上述风险与人工安装要求', 'I have reviewed the risks and manual installation requirements',
          'リスクと手動インストールの要件を確認しました'), 'confirm', 'checkbox', { required: true }),
        submit(t('确认并申请下载', 'Confirm and request download', '確認してダウンロードを申請')));
        content.append(command(form, async (v, key) => {
          const identity = { version: q.version, device_ref: q.device_ref };
          const checked = risk.items.filter((_, i) => v['check_' + i]).map(point => point.key);
          const a = await send(endpoint + '/risk-acknowledgments', { ...identity, confirmed: !!v.confirm,
            digest: q.digest, checked }, key);
          if (ctx !== Pc.context) return;
          const d = await send(endpoint + '/delivery', { ...identity, asset_ref: q.asset_ref, risk_ack_ref: a.risk_ack_ref,
            delivery_channel: 'app' }, key);
          if (ctx !== Pc.context || !Pc.validRef(d.download_ref)) return;
          const download = el('a', { class: 'pc-btn pc-primary', rel: 'noreferrer',
            href: '/pc-api/v1/' + ctx.market + '/' + endpoint + '/downloads/' + d.download_ref },
          t('下载一次性安装包', 'Download package once', 'パッケージを一度ダウンロード'));
          form.replaceWith(notice(download, el('small', {}, t('有效至', 'Valid until', '有効期限'), ' ', d.expires_at),
            btn(t('刷新或重新申请', 'Refresh or request again', '再読み込み・再申請'), () => show(q.device_ref))));
        }));
      } catch (e) {
        if (ctx === Pc.context && n === sequence) content.replaceChildren(PcUI.problem(e, () => show(device)));
      }
    }
    pane.ontoggle = () => { if (pane.open && !loaded) { loaded = true; show(); } };
    return pane;
  }
  function assetCard(item, reload) {
    const card = el('article', { class: 'pc-panel' }, el('strong', {}, item.title || types[item.kind]), el('p', {}, item.status));
    if (item.kind === 'entitlements' && has('entitlements')) card.append(licensePanel(item));
    if (item.kind === 'after_sales') card.append(trackCase(item.ref, t('查看售后详情', 'View case', '申請詳細')));
    if (item.kind === 'devices' && item.ownership === 'confirmed') {
      card.append(el('p', {}, t('已核实归属', 'Ownership confirmed', '所有権確認済み'), ' · ', item.region, ' · ', item.model,
        ' · ', item.firmware, ' · ', item.valid_to));
      if (has('tickets')) card.append(link('/account/tickets/device/' + item.ref + '/',
        t('申请设备运维', 'Request device service', '機器保守を依頼')));
      if (has('entitlements')) card.append(link('/account/assets/?kind=entitlements', types.entitlements));
    } else if (item.kind === 'devices' && item.ownership === 'review_required') {
      card.append(el('p', {}, t('需人工复核归属，新授权暂停。', 'Ownership review required. New grants paused.', '所有権を要確認。新規許可を停止中です。')));
    } else if (item.kind === 'devices') card.append(el('small', {}, t('登记记录不代表设备所有权。', 'Registration alone does not establish ownership.', '登録記録は所有権の証明にはなりません。')));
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
    if (has('tickets')) nav.append(link('/account/tickets/', t('服务工单', 'Service tickets', '保守チケット')));
    if (has('projects')) nav.append(link('/account/requests/', t('需求与项目', 'Requests and projects', '依頼とプロジェクト')));
    if (has('inquiries')) nav.append(link('/account/inquiries/', t('我的询盘', 'Inquiries', 'お問い合わせ')));
    if (ctx.account.methods.includes('link')) nav.append(link('/account/link/', t('验证新邮箱', 'Verify new email', '新しいメールを認証')));
    const pane = el('section', { class: 'pc-stack' });
    body.replaceChildren(el('div', { class: 'pc-browse' }, nav, pane));
    const kind = new URLSearchParams(location.search).get('kind');
    if (root.dataset.page === 'order') {
      const order = await request('orders/' + root.dataset.ref);
      pane.append(el('h2', {}, order.display_no), el('p', {}, order.status, ' · ', order.placed_at));
      pane.append(el('p', {}, buckets[order.bucket] || order.bucket, ' · ', paid[order.payment_state] || order.payment_state,
        order.fulfillment_state && ' · ' + order.fulfillment_state));
      if (order.project_ref && has('projects')) pane.append(link('/account/projects/' + order.project_ref + '/',
        t('查看关联项目', 'Related project', '関連案件を確認')));
      if (order.contract) {
        pane.append(PcUI.contractTerms(order.contract));
        const parts = { tax_extra_minor: t('另计税费', 'Additional tax', '別途税金'), delivery_minor: t('运费', 'Delivery', '送料'),
          service_minor: t('服务费', 'Service', 'サービス料'), deposit_separate_minor: t('另付押金', 'Separate deposit', '別途保証金'),
          funds_required_minor: t('所需资金合计', 'Funds required', '必要資金合計') };
        for (const [field, label] of Object.entries(parts)) pane.append(el('p', {}, label, ' · ',
          money({ ...order.totals, amount_minor: order.totals[field] })));
      }
      if (order.shipment) {
        const { carrier, tracking_no, schedule } = order.shipment;
        const start = new Date(schedule.start_at), end = new Date(schedule.end_at);
        const block = el('section', { class: 'pc-panel' }, el('h3', {}, t('交付安排', 'Delivery', 'お届け予定')),
          el('p', {}, start.toLocaleString(Pc.locale()), ' — ', end.toLocaleString(Pc.locale()), ' · ',
            t('浏览器当地时间', 'Browser local time', 'ブラウザーの現地時間')));
        if (tracking_no) block.append(el('p', {}, carrier, ' · ', tracking_no));
        pane.append(block);
      }
      if (order.delivery) pane.append(el('p', {}, [order.delivery.country, order.delivery.city, order.delivery.phone].filter(Boolean).join(' · ')));
      for (const line of order.lines) {
        pane.append(el('div', { class: 'pc-panel' }, line.title, ' × ', String(line.quantity), ' · ', money(line.total),
          el('p', {}, t('已发货', 'Shipped', '発送済み'), ' ', String(line.shipped), ' · ',
            t('已取消', 'Cancelled', 'キャンセル'), ' ', String(line.canceled), ' · ',
            t('已退数量', 'Refunded units', '返金数量'), ' ', String(line.refunded))));
      }
      if (order.rental_units?.length) {
        const states = { booked: t('已排期', 'Reserved', '予約済み'), shipped: t('已出库', 'Dispatched', '出荷済み'),
          inspection: t('待验机', 'Inspection pending', '検査待ち'), maintenance: t('维修中', 'In repair', '修理中'),
          released: t('已返库', 'Returned to stock', '返庫済み'), canceled: buckets.cancelled };
        for (const [i, unit] of order.rental_units.entries()) {
          const value = key => money({ ...order.totals, amount_minor: unit[key] });
          pane.append(el('article', { class: 'pc-panel' },
            el('strong', {}, t('设备', 'Unit', '機体'), ' ', String(i + 1), ' · ', states[unit.status] || unit.status),
            unit.overdue && el('p', {}, t('已超过预计归还时间，请联系顾问核实。', 'Return is overdue. Contact us.', '返却期限を過ぎています。担当者にご連絡ください。')),
            unit.inspection && el('p', {}, t('验机结果', 'Inspection', '検査結果'), ' · ', unit.inspection,
              ' · ', t('损坏费用', 'Damage charges', '破損費用'), ' ', value('damage_minor'),
              ' · ', t('逾期费用', 'Late fee', '延滞料'), ' ', value('overdue_minor'))));
        }
      }
      if (order.invoice_preference === 'registered') pane.append(notice(t('已登记发票需求，开具情况待核实。',
        'Invoice request recorded. Issuance is pending verification.', '請求書の希望を登録しました。発行状況は確認中です。')));
      for (const d of order.deposits) {
        const settlement = d.settlement;
        const state = settlement?.state === 'reconciling' ? t('押金核对中', 'Deposit under review', '保証金確認中')
          : settlement?.state === 'settled' ? t('押金已结清', 'Deposit settled', '保証金精算済み')
          : d.returned ? t('退还已核实', 'Return confirmed', '返金確認済み') : paid[d.confirmed ? 'confirmed' : 'unconfirmed'];
        pane.append(el('p', {}, t('另付押金', 'Separate deposit', '別途保証金'), ' ', money(d.amount), ' · ', state));
        if (settlement?.balance) pane.append(el('dl', { class: 'pc-spec' },
          el('dt', {}, t('已扣押金', 'Deductions', '保証金からの控除額')), el('dd', {}, money(settlement.deducted)),
          el('dt', {}, t('已退押金', 'Deposit refunded', '返金済み保証金')), el('dd', {}, money(settlement.refunded)),
          el('dt', {}, t('押金余额', 'Deposit balance', '保証金残高')), el('dd', {}, money(settlement.balance))));
      }
      pane.append(el('strong', {}, money(order.totals.grand_total)), link('/account/orders/', types.orders));
      pane.append(caseForms(ctx, order));
      if (has('checkout') || order.payment_attempt) pane.append(PcUI.orderPayments(ctx, order));
      if (order.cancel_request === 'pending_review') pane.append(notice(t('取消正在复核，库存尚未释放。', 'Cancellation is under review. Stock remains reserved.', '取消申請を確認中です。在庫は確保されています。')));
      if (order.allowed_actions.includes('cancel')) {
        const cancel = el('form', { class: 'pc-form' },
          el('p', {}, t('整单取消将申请释放库存和排期。已转账、押金或其他在途资金须先核实，申请不会自动退款。',
            'Cancellation requests release of stock and bookings. Transfers and deposits require review. No automatic refund.',
            '取消で在庫・日程の解放を申請します。振込・保証金は照合が必要で、自動返金は行われません。')),
          field(t('取消原因', 'Reason for cancellation', '取消理由'), 'reason', 'textarea', { required: true, maxlength: 500 }),
          field(t('确认申请取消整单', 'Request cancellation of the entire order', '注文全体の取消を申請'), 'agree', 'checkbox', { required: true }),
          submit(t('申请取消', 'Request cancellation', '取消を申請')));
        pane.append(command(cancel, async (v, key) => {
          const ack = await send('orders/' + order.ref + '/cancel', { version: order.version, reason: v.reason.trim() }, key);
          if (!cancel.isConnected) return;
          cancel.replaceWith(notice(ack.inventory_released
            ? t('订单已取消，库存已释放。', 'Order cancelled and stock released.', '注文を取り消し、在庫を戻しました。')
            : t('已受理，待核对到账情况。', 'Request received. Payment review is pending.', '申請を受け付けました。入金を確認中です。'),
          link('/account/orders/' + order.ref + '/', t('查看最新状态', 'Refresh status', '状態を更新'))));
        }));
      }
    } else if (root.dataset.page === 'assets' && Object.hasOwn(types, kind) && kind !== 'orders') {
      pane.append(el('h2', {}, types[kind]));
      if (kind === 'addresses') {
        const holder = el('div');
        const refresh = () => holder.replaceChildren(collection('me/addresses', {}, item => {
          const card = el('article', { class: 'pc-panel' }, el('strong', {}, item.recipient + ' · ' + (item.phone || '')),
            el('p', {}, [item.country, item.subdivision, item.city, item.line, item.postcode].filter(Boolean).join(' ')));
          if (item.default) card.append(el('strong', {}, defaultLabel));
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
      pane.append(el('h2', {}, types.orders), orderList());
    }
  });
})();
