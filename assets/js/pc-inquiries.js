(function () {
  'use strict';

  const { t, el, request, stage, recall, locale, validRef } = Pc;
  const { root, body, btn, link, notice, contact, field, submit, command, collection, bind, requireCustomer, evidence } = PcUI;
  const kinds = { client: t('普通咨询', 'General inquiry', '一般相談'), partner: t('合作意向', 'Partnership', '提携の相談'),
    project: t('项目咨询', 'Project inquiry', 'プロジェクト相談') };
  function receipt(item, ctx, guest) {
    const out = el('article', { class: 'pc-panel' },
      el('strong', {}, kinds[item.kind], ' · ', item.status), el('p', {}, item.ref),
      el('p', {}, [item.received_at, item.stage, PcUI.names[item.flow]].filter(Boolean).join(' · ')));
    if (item.missing?.includes('phone')) out.append(el('p', {}, t('正式申请还需电话', 'Phone required for a formal request', '正式申請には電話番号が必要です')));
    if (item.reply) out.append(el('p', {}, item.reply));
    if (!guest && root.dataset.page === 'inquiries') out.append(link('/account/inquiries/' + item.ref + '/', t('查看', 'View', '詳細')));
    else {
      const uploads = evidence(ctx, 'inquiry', item.ref);
      if (uploads) out.append(uploads);
      PcUI.inquiryNext?.(out, ctx, item);
    }
    return out;
  }
  function create(ctx) {
    const allowed = ctx.inquiries?.kinds || [];
    const prepared = recall('inquiry_intent');
    if (!allowed.length || (prepared && !allowed.includes('project'))) {
      body.replaceChildren(notice(t('此地区暂未开放在线受理。', 'Online intake is unavailable here.', 'この地域ではオンライン受付を行っていません。'), contact()));
      return;
    }
    const latest = recall('last_receipt');
    const initial = new URLSearchParams(location.search).get('kind');
    const options = Object.fromEntries(allowed.filter(k => k !== 'project' || prepared).map(k => [k, kinds[k]]));
    if (!Object.keys(options).length) {
      body.replaceChildren(notice(link('/products/', t('请先选择产品', 'Select a product first', '先に製品を選択してください'))));
      return;
    }
    const form = el('form', { class: 'pc-form', autocomplete: 'off' });
    const kind = field(t('咨询类型', 'Inquiry type', 'お問い合わせ種別'), 'kind', 'select', { options });
    if (prepared || Object.hasOwn(options, initial)) kind.querySelector('select').value = prepared ? 'project' : initial;
    const need = field(t('需求说明', 'Request', 'ご相談内容'), 'message', 'textarea', { maxlength: 2000 });
    need.querySelector('textarea').value = prepared?.message || '';
    const note = el('aside', { class: 'pc-aside' }, el('strong', {}, Pc.label(ctx.area)), el('p', {},
      t('仅提交咨询，报价与交付需另行核实。', 'This is an inquiry. Pricing and delivery need separate confirmation.',
        '相談のみを受け付けます。価格と提供条件は別途確認が必要です。')));
    if (validRef(latest)) note.append(link('/account/inquiries/' + latest + '/', t('最近一次回执', 'Latest receipt', '前回の受付票')));
    if (prepared) {
      note.append(el('strong', {}, prepared.title), el('p', {}, PcUI.names[prepared.flow]));
      for (const [name, value] of Object.entries(prepared.facts)) if (value) note.append(el('p', {}, prepared.labels[name] || name, ' · ', String(value)));
    }
    form.append(kind, field(t('姓名', 'Name', 'お名前'), 'name', 'text', { required: true, maxlength: 100 }),
      field(t('邮箱', 'Email', 'メールアドレス'), 'email', 'email', { required: true, maxlength: 254 }),
      field(t('电话', 'Phone', '電話番号'), 'phone', 'tel', { maxlength: 40 }),
      field(t('公司', 'Company', '会社名'), 'company', 'text', { maxlength: 160 }), need,
      el('input', { type: 'text', tabindex: '-1', hidden: true, name: 'website', autocomplete: 'off' }),
      link('/privacy.html', t('隐私政策', 'Privacy policy', 'プライバシー')),
      field(t('确认需求并同意按所选地区处理本次资料', 'I confirm these details and agree to processing in this area',
        '内容を確認し、選択した地域での情報処理に同意します') + ' · ' + ctx.inquiries.consent_rev, 'consent', 'checkbox', { required: true }),
      submit(t('提交咨询', 'Submit inquiry', '相談を送信')));
    const result = el('div', { role: 'status' });
    body.replaceChildren(el('div', { class: 'pc-split' }, form, note), result);
    command(form, async v => {
      const data = { kind: v.kind, source: 'pc.inquiry', area_ref: ctx.area.area_ref, locale: locale(),
        consent_rev: ctx.inquiries.consent_rev, website: v.website, message: v.message.trim(),
        contact: { name: v.name, email: v.email, phone: v.phone, company: v.company } };
      if (v.kind === 'project') {
        if (!prepared || !data.message) return t('请补充需求说明', 'Please describe your request', '相談内容を入力してください');
        if (prepared.input) {
          const decision = await request('availability', {}, { method: 'POST', body: prepared.input });
          if (decision.evidence_rev !== prepared.revision || !decision.allowed_actions?.length) {
            return notice(t('当地条件已变化，请返回核对。', 'Local terms changed. Please review.', '条件が変更されました。再確認してください。'),
              el('p', {}, prepared.title, ' · ', prepared.revision.slice(0, 12), ' → ', decision.evidence_rev.slice(0, 12)),
              decision.price ? PcUI.price(decision.price) : t('重新询价', 'Request a new quote', '再見積り'),
              link('/services/' + prepared.flow + '/?product=' + prepared.input.public_id, PcUI.names[prepared.flow]));
          }
        }
        data.flow = prepared.flow;
        data.project = { v: 1, revision: 1, original: data.message, facts: prepared.facts,
          selected_ids: prepared.input ? [prepared.input.public_id] : [], customer_confirmed: true };
        data.submission_id = prepared.submission_id;
      }
      const ack = await Pc.accept(data);
      stage('last_receipt', ack.ref, 86400000);
      stage('inquiry_intent', null);
      const display = el('section', { class: 'pc-stack' });
      const read = async () => {
        try {
          const item = await request('inquiries/' + ack.ref);
          display.replaceChildren(receipt(item, ctx, !item.claimed));
        } catch (e) { display.replaceChildren(PcUI.problem(e, read)); }
      };
      body.replaceChildren(notice(el('p', {}, t('已收到咨询', 'Inquiry received', '相談を受け付けました'), ' · ', ack.ref),
        btn(t('查询受理状态', 'Check status', '受付状況を確認'), read)), display);
      if (!ack.merged) read();
    }, result);
  }
  bind(async ctx => {
    if (root.dataset.page === 'inquiry-new') return create(ctx);
    if (!validRef(root.dataset.ref) && !requireCustomer(ctx, '/account/inquiries/')) return;
    if (validRef(root.dataset.ref)) {
      const item = await request('inquiries/' + root.dataset.ref);
      body.replaceChildren(receipt(item, ctx, !item.claimed));
    } else {
      body.replaceChildren(collection('inquiries', {}, row => receipt(row, ctx, false)));
    }
  });
})();
