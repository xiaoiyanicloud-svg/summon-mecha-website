(function () {
  'use strict';
  const { el, t, request, validRef, locale } = Pc;
  const { root, body, bind, link, requireCustomer, field, submit, command, send, notice, collection, evidence, has } = PcUI;
  const title = t('服务工单', 'Service tickets', '保守チケット');
  const path = '/account/tickets/';
  const labels = {
    inspection: t('现场检查', 'On-site inspection', '現地点検'), repair: t('故障报修', 'Repair', '修理'),
    maintenance: t('日常维护', 'Maintenance', '定期保守'), project_service: t('项目服务', 'Project service', '案件サポート'),
    open: t('已受理，待协调', 'Received, awaiting scheduling', '受付済み・日程調整中'),
    assigned: t('已派工', 'Assigned', '担当者決定'), resolved: t('已处理', 'Resolved', '対応済み')
  };
  function summary(row, detail = false) {
    const item = el('article', { class: 'pc-panel' }, el('strong', {}, labels[row.purpose] || title),
      el('p', {}, labels[row.status] || row.status), el('small', {}, row.ticket_ref));
    const time = value => new Date(value).toLocaleString(locale(), { timeZone: row.timezone });
    if (row.requested_time) item.append(el('p', {}, t('期望时间', 'Requested', '希望日時'), ' · ', time(row.requested_time), ' ', row.timezone));
    if (row.starts_at) item.append(el('p', {}, t('安排时间', 'Scheduled', '予定日時'), ' · ',
      time(row.starts_at), ' — ', time(row.ends_at), ' ', row.timezone));
    if (!detail) item.append(link(path + row.ticket_ref + '/', t('跟进工单', 'Track service', '詳細を見る')));
    else {
      item.append(el('p', {}, row.description), el('p', {}, row.resolution || ''));
      if (row.project_ref && has('projects')) item.append(link('/account/projects/' + row.project_ref + '/',
        t('原项目', 'Project', '元の案件')));
    }
    return item;
  }

  function create(ctx, ref, project) {
    if (ctx.area.mode !== 'onsite') return notice(t('请选择现场服务地。', 'Select an on-site service area.', '現地サービス地域を選択してください。'), Pc.regionButton());
    const purpose = project ? 'project_service' : 'device_service';
    const panel = el('section', { class: 'pc-panel' }, el('strong', {}, Pc.label(ctx.area)), el('p', {}, ref),
      el('p', {}, t('申请需要人工确认。不会远程操作设备，也不会自动扣款。',
        'Staff must confirm the request. No remote control or automatic charge.',
        '担当者による確認が必要です。機器の遠隔操作・自動課金は行いません。')));
    const upload = evidence(ctx, purpose, ref);
    if (upload) panel.append(upload);
    const form = el('form', { class: 'pc-form' },
      !project && field(t('服务类型', 'Service', '保守種別'), 'purpose', 'select', {
        options: { inspection: labels.inspection, repair: labels.repair, maintenance: labels.maintenance } }),
      field(t('现场情况与需求', 'Describe the site and request', '現場の状況とご要望'), 'description', 'textarea', { required: true, maxlength: 3000 }),
      field(t('期望时间（按本机时区）', 'Preferred time (your time zone)', '希望日時（端末の時刻）'), 'requested_time', 'datetime-local'),
      upload && field(t('附上最近上传的材料', 'Attach latest upload', '直近のファイルを添付'), 'include', 'checkbox'),
      submit(t('提交工单', 'Request service', '依頼する')));
    panel.append(command(form, async (v, key) => {
      const refs = v.include ? [Pc.recall('proof.' + ref + '.' + purpose)] : [];
      if (!refs.every(validRef)) return t('请先上传材料。', 'Upload a file first.', '先に資料を添付してください。');
      const data = { purpose: project ? purpose : v.purpose, [project ? 'project_ref' : 'device_ref']: ref,
        description: v.description, area_ref: ctx.area.area_ref, evidence_refs: refs };
      if (v.requested_time) data.requested_time = new Date(v.requested_time).toISOString().replace('.000Z', 'Z');
      const ack = await send('service-tickets', data, key);
      if (Pc.context === ctx) panel.replaceChildren(notice(labels.open, link(path + ack.ticket_ref + '/', ack.ticket_ref)));
    }));
    return panel;
  }

  bind(async ctx => {
    if (!requireCustomer(ctx, path)) return;
    const { page, ref } = root.dataset;
    const nav = el('nav', { class: 'pc-account-nav' }, link('/account/', t('客户中心', 'Account', 'マイページ')), link(path, title),
      link('/account/assets/?kind=devices', t('从已确权设备发起', 'Select a verified device', '登録済み機器から依頼')),
      has('projects') && link('/account/requests/', t('从项目发起', 'Select a project', 'プロジェクトから依頼')),
      has('orders') && link('/account/orders/', t('实物订单售后', 'Order support', '注文サポート')));
    let main;
    if (page === 'ticket') main = summary(await request('service-tickets/' + ref), true);
    else if (validRef(ref)) main = create(ctx, ref, page === 'ticket-project');
    else main = collection('service-tickets', {}, row => summary(row));
    if (ctx === Pc.context) body.replaceChildren(el('div', { class: 'pc-browse' }, nav, main));
  });
})();
