(function () {
  'use strict';

  const { t, el, request, stage, recall, locale, validRef } = Pc;
  const { root, body, btn, link, notice, contact, field, submit, command, collection, bind, requireCustomer, evidence } = PcUI;
  const kinds = { client: t('普通咨询', 'General inquiry', '一般相談'), partner: t('合作意向', 'Partnership', '提携の相談'),
    project: t('项目咨询', 'Project inquiry', 'プロジェクト相談') };
  function partnerForm(out, ctx, item) {
    const settings = item.cooperation;
    if (!settings?.types?.length) return out.append(notice(t('请联系当地团队核对申请条件。', 'Contact the local team about eligibility.', '現地窓口に条件をご確認ください。'), contact()));
    const labels = {
      manufacturer: t('机器人厂商', 'Manufacturer', 'ロボットメーカー'),
      raas: t('RaaS 合作', 'RaaS partner', 'RaaS パートナー'),
      influencer: t('内容创作者', 'Creator', 'クリエイター'),
      supplier_invite: t('供应商申请', 'Supplier invitation', 'サプライヤー申請'),
      partner_referral: t('合作推荐', 'Referral', 'パートナー紹介'),
      provider: t('服务商', 'Provider', 'サービス事業者'),
      integrator: t('系统集成', 'Integration', 'システム統合'),
      distributor: t('经销合作', 'Distribution', '販売代理店')
    };
    const form = el('form', { class: 'pc-form pc-panel', autocomplete: 'off' });
    const types = field(t('申请类型', 'Application type', '申請の種類'), 'type', 'select', {
      options: Object.fromEntries(settings.types.map(k => [k, labels[k]])), required: true });
    const more = el('section', { class: 'pc-stack' });
    const required = (title, name, maxlength) => field(title, name, 'text', { required: true, maxlength });
    const domestic = ctx.region === 'CN';
    const change = () => {
      more.replaceChildren();
      if (!domestic) return;
      const kind = types.querySelector('select').value;
      if (['manufacturer', 'raas'].includes(kind)) more.append(required(t('主营或适配机型', 'Robot models', '主な機種'), 'robot_models', 200));
      if (kind === 'raas') more.append(field(t('主体类型', 'Entity', '事業形態'), 'entity_type', 'select', {
        options: { individual: t('个人', 'Individual', '個人'), company: t('企业', 'Company', '法人') }, required: true }));
      if (kind === 'influencer') more.append(required(t('平台', 'Platform', 'プラットフォーム'), 'platform', 60),
        required(t('粉丝规模', 'Audience size', 'フォロワー数'), 'followers_tier', 60));
      if (kind === 'supplier_invite') more.append(required(t('供应内容', 'Supplies', '供給品目'), 'supply_items', 200),
        required(t('供货能力', 'Capacity', '供給能力'), 'capacity_scale', 120),
        required(t('质保承诺', 'Warranty', '保証内容'), 'warranty_commitment', 120));
      if (['raas', 'supplier_invite', 'partner_referral'].includes(kind)) {
        more.append(field(t('邀请码（如有）', 'Invitation code, if any', '招待コード（任意）'), 'invite_code', 'text', { maxlength: 40 }));
      }
    };
    types.addEventListener('change', change);
    change();
    form.append(el('strong', {}, Pc.label(ctx.area)), types,
      required(t('主体名称', 'Organization', '組織名'), 'company', 120), required(t('联系人', 'Contact person', '担当者名'), 'name', 60),
      field(t('受理邮箱', 'Original email', '受付時のメールアドレス'), 'email', 'email', { required: true, maxlength: 254 }),
      field(domestic ? t('国内手机号', 'Mainland China mobile', '中国本土の携帯電話番号') : t('当地电话', 'Local phone', '現地の電話番号'),
        'phone', 'tel', { required: true, maxlength: domestic ? 11 : 40, pattern: domestic ? '1[0-9]{10}' : null }),
      required(t('合作方向', 'Scope', '提携分野'), 'direction', 120), more,
      field(t('合作说明', 'Description', '提携内容'), 'summary', 'textarea', { maxlength: 1000 }),
      field(t('我确认资料并同意提交合作审核，受理不代表获批。', 'I consent to review. Submission does not imply approval.',
        '審査に同意します。申請後に審査が必要です。') + ' · ' + settings.consent_rev, 'confirmation', 'checkbox', { required: true }),
      submit(t('提交合作申请', 'Apply for partnership', '提携を申請')));
    out.append(command(form, async (values, key) => {
      const { name, phone, company, email, confirmation, ...facts } = values;
      const ack = await PcUI.send('inquiries/' + item.ref + '/convert', { target_kind: 'cooperation', version: item.version,
        contact: { name, phone, company, email }, area_ref: ctx.area.area_ref, facts, confirmation: !!confirmation, consent_rev: settings.consent_rev }, key);
      form.replaceWith(notice(t('申请已送审', 'Submitted for review', '審査中'), ack.target_ref,
        link('/account/inquiries/' + item.ref + '/', t('查询进度', 'Track status', '進捗を確認'))));
    }));
  }
  PcUI.partnerForm = partnerForm;
  function nextStep(out, ctx, item) {
    const url = 'inquiries/' + item.ref;
    if (item.links?.length) {
      for (const record of item.links) {
        const dest = record.target_kind === 'scene_request' && PcUI.has('projects')
          ? link('/account/requests/' + record.target_ref + '/', record.target_ref) : record.target_ref;
        out.append(notice(t('已关联', 'Linked', '連携済み'), dest, record.status, record.linked_at));
      }
      return;
    }
    if (item.area_ref && item.area_ref !== ctx.area.area_ref) {
      out.append(notice(t('请切换至原受理服务地。', 'Please select the original service area.', '元の受付地域を選択してください。'), Pc.regionButton()));
      return;
    }
    const claiming = !item.claimed;
    const enabled = ctx.inquiries;
    if (claiming && !enabled?.claim || !claiming && !enabled?.convert) return;
    const form = el('form', { class: 'pc-form pc-panel', autocomplete: 'off' });
    if (claiming && ctx.session_state !== 'authenticated') {
      if (!PcUI.has('account') || !ctx.account?.methods?.includes('email_password')) return;
      form.append(field(t('登录后只核对本次受理，十分钟内有效', 'Review only this receipt after sign-in, valid for ten minutes',
        'ログイン後にこの受付のみを確認します。10分間有効です'), 'confirmation', 'checkbox', { required: true }),
      submit(t('登录并核对', 'Sign in to review', 'ログインして確認')));
      out.append(command(form, async (v, key) => {
        await PcUI.send(url + '/claim-intent', { confirmation: !!v.confirmation, version: item.version }, key);
        location.assign(PcUI.login('/account/inquiries/').href);
      }));
      return;
    }
    if (claiming && !item.ownership_proof) return;
    if (!claiming && item.kind === 'partner') return PcUI.partnerForm?.(out, ctx, item);
    if (!claiming && !item.requests?.length) {
      out.append(notice(t('正式需求暂需人工核实。', 'Formal requests need a manual review here.', '正式な依頼には担当者の確認が必要です。'), contact()));
      return;
    }
    const caption = claiming ? t('认领本次咨询', 'Claim this inquiry', 'この相談を引き継ぐ')
      : t('提交正式需求', 'Submit formal request', '正式な依頼を送信');
    form.append(el('strong', {}, caption + ' · ' + Pc.label(ctx.area)),
      field(t('姓名', 'Name', 'お名前'), 'name', 'text', { required: true, maxlength: 100 }),
      field(t('受理邮箱', 'Original email', '受付時のメールアドレス'), 'email', 'email', { required: true, maxlength: 254 }),
      field(t('联系电话', 'Phone', '電話番号'), 'phone', 'tel', { required: true, maxlength: 25 }),
      field(t('公司', 'Company', '会社名'), 'company', 'text', { maxlength: 160 }));
    if (!claiming) {
      form.append(field(t('正式需求所属业务', 'Service', 'サービス'), 'flow', 'select', { required: true,
        options: Object.fromEntries(item.requests.map(r => [r.flow, PcUI.names[r.flow]])) }),
      field(t('现场或交付地址', 'Site or delivery address', '現場または納入先'), 'site', 'text', { maxlength: 500 }),
      field(t('核对后提交的原始需求', 'Confirmed original request', '確認した依頼内容'), 'original_text', 'textarea',
        { required: true, maxlength: 20000 }));
    }
    if (!claiming || item.kind === 'project') {
      form.append(field(t('技术目标与边界', 'Technical goal and limits', '技術目標と範囲'), 'task_goal', 'textarea', { required: true, maxlength: 2000 }));
    }
    const rev = claiming ? enabled.consent_rev : item.requests[0].consent_version;
    form.append(field((claiming ? t('我确认这是我的咨询，并同意绑定当前账号', 'I confirm this inquiry belongs to me and agree to link it',
      '自分の相談であることを確認し、アカウント連携に同意します') : t('我确认正式需求并同意就此联系我',
      'I confirm this request and agree to be contacted', '依頼内容を確認し、連絡に同意します')) + ' · ' + rev,
    'confirmation', 'checkbox', { required: true }), submit(caption));
    out.append(command(form, async (v, key) => {
      const data = { version: item.version, area_ref: ctx.area.area_ref, consent_rev: rev, confirmation: !!v.confirmation,
        facts: v.task_goal ? { task_goal: v.task_goal } : {}, contact: { name: v.name, phone: v.phone, company: v.company, email: v.email } };
      if (claiming) data.ownership_proof = item.ownership_proof;
      else {
        const mapping = item.requests.find(r => r.flow === v.flow);
        if (v.site?.trim()) data.facts.site = v.site.trim();
        Object.assign(data, { flow: v.flow, scene_ref: mapping.scene_ref, scene_revision_ref: mapping.scene_revision_ref,
          target_kind: 'scene_request', original_text: v.original_text });
      }
      let ack;
      if (!claiming && PcUI.has('projects')) {
        const { confirmation: confirmed, consent_rev: consent_version, target_kind, ...fields } = data;
        ack = await PcUI.send('requests', { ...fields, confirmed, consent_version, inquiry_ref: item.ref }, key);
      } else {
        ack = await PcUI.send(url + (claiming ? '/claim' : '/convert'), data, key);
      }
      const confirmation = notice(claiming ? t('已绑定', 'Linked', '連携しました') : t('正式需求已受理', 'Request received', '依頼を受け付けました'),
        ack.target_ref || ack.ref, link('/account/inquiries/' + item.ref + '/', t('查看受理详情', 'View receipt', '詳細を表示')));
      if (ack.request_ref && PcUI.has('projects')) confirmation.append(link('/account/requests/' + ack.request_ref + '/',
        t('查看正式需求', 'View request', '正式依頼を確認')));
      form.replaceWith(confirmation);
    }));
  }
  PcUI.inquiryNext = nextStep;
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
    const options = Object.fromEntries(allowed.filter(k => prepared ? k === 'project' : k !== 'project').map(k => [k, kinds[k]]));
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
      if (prepared.missing?.length) note.append(el('h3', {}, t('待补充', 'Missing information', '追加情報')),
        el('p', {}, prepared.missing.join(' · ')));
      if (prepared.advisor) note.append(el('p', {}, t('会话版本', 'Session revision', '会話の版') + ' · ' + prepared.advisor.version),
        el('p', {}, prepared.message), btn(t('放弃此草稿', 'Discard draft', '下書きを破棄'), () => {
          stage('inquiry_intent', null);
          create(ctx);
        }));
      for (const [name, value] of Object.entries(prepared.facts)) {
        const entry = field(prepared.labels[name] || name, 'fact_' + name, 'text', { value, maxlength: 2000 });
        form.append(entry);
      }
    }
    const interest = field(t('意向角色', 'Partnership role', '希望する役割'), 'partner_role', 'text', { maxlength: 80 });
    const changeKind = () => {
      interest.hidden = kind.querySelector('select').value !== 'partner';
      interest.querySelector('input').disabled = interest.hidden;
      interest.querySelector('input').required = !interest.hidden;
    };
    kind.addEventListener('change', changeKind);
    changeKind();
    form.append(kind, interest, field(t('姓名', 'Name', 'お名前'), 'name', 'text', { required: true, maxlength: 100 }),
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
      if (v.kind === 'partner') data.partner_role = v.partner_role;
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
        const facts = Object.fromEntries(Object.keys(prepared.facts).map(name => [name, v['fact_' + name]]));
        data.project = { v: 1, revision: 1, original: data.message, facts,
          selected_ids: prepared.input ? [prepared.input.public_id] : [], customer_confirmed: true };
        if (prepared.advisor) {
          data.source = 'pc.advisor';
          data.advisor = prepared.advisor;
          data.project.revision = prepared.advisor.version;
          data.project.selected_ids = prepared.selected_ids;
        }
        data.submission_id = prepared.submission_id;
      }
      let ack;
      try {
        ack = await Pc.accept(data);
      } catch (e) {
        if (!prepared?.advisor || e.code !== 'PROJECT_REVIEW_REQUIRED') throw e;
        form.elements.consent.checked = false;
        const summary = notice(PcUI.errorText(e), contact());
        const next = await request('advisor/sessions/' + prepared.advisor.session_ref, { area_ref: ctx.area.area_ref });
        summary.append(el('p', {}, 'v' + prepared.advisor.version + ' → v' + next.version),
          el('p', {}, t('待补充', 'Missing information', '追加情報') + ' · ' + next.missing.join(' · ')));
        for (const [name, value] of Object.entries(next.confirmed)) {
          if (name === 'city') continue;
          const fresh = Array.isArray(value) ? value.join(' · ') : typeof value === 'object' ? value?.original : String(value);
          if (fresh !== prepared.facts[name]) summary.append(el('p', {}, prepared.labels[name] || name,
            ' · ', prepared.facts[name] || '—', ' → ', fresh || '—'));
        }
        if (window.PcAdvisor) {
          stage('advisor.session', next.session_ref);
          summary.append(btn(t('返回小召重新确认', 'Review with Xiaozhao', '小召で再確認'), () => PcAdvisor.start({ resume: true })));
        }
        return summary;
      }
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
      body.replaceChildren(collection('inquiries', {}, row => receipt(row, ctx, false), null, page =>
        validRef(page.pending_ref) && notice(link('/account/inquiries/' + page.pending_ref + '/',
          t('继续核对刚才的回执', 'Review the pending receipt', '引き継ぐ受付を確認')))));
    }
  });
})();
