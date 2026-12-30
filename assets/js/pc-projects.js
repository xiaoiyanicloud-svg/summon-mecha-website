(function () {
  'use strict';
  const { el, t, request, money, locale, validRef } = Pc;
  const { root, body, bind, requireCustomer, field, submit, link, notice, collection, evidence, command, send } = PcUI;
  const title = t('需求与项目', 'Requests and projects', '依頼とプロジェクト');
  const stages = {
    preparing: t('准备中', 'Preparing', '準備中'), delivering: t('交付中', 'Delivering', '納品中'),
    servicing: t('服务中', 'In service', '作業中'), awaiting_acceptance: t('待验收', 'Awaiting acceptance', '検収待ち'),
    pending: t('待处理', 'Pending', '処理待ち'), done: t('已完成', 'Done', '完了'), held: t('已预留', 'Held', '仮押さえ済み'),
    confirmed: t('已确认', 'Confirmed', '確認済み'), released: t('已释放', 'Released', '解除済み'),
    closed: t('已关闭', 'Closed', '終了'), cancelled: t('已取消', 'Cancelled', 'キャンセル済み'),
    unpaid: t('未收款', 'Unpaid', '未入金'), offline_verified: t('到账已核实', 'Payment verified', '入金確認済み'),
    offline_partial: t('部分到账', 'Partially paid', '一部入金済み'), unconfirmed: t('待核实', 'Unconfirmed', '未確認'),
    approved: t('已复核', 'Approved', '承認済み'), pass: t('通过', 'Pass', '合格'), fail: t('未通过', 'Fail', '不合格'),
    submitted: t('已提交', 'Submitted', '提出済み'), assessing: t('评估中', 'Assessing', '評価中'),
    feasible: t('方案准备中', 'Preparing a proposal', '提案作成中'), sent: t('待确认报价', 'Review quote', '見積確認待ち'),
    accepted: t('已接受，待商务与资源确认', 'Accepted, pending commercial and resource checks', '承諾済み、契約・リソース確認待ち'),
    rejected: t('已退回', 'Declined', '差し戻し'), converted: t('已建项目', 'Project created', '案件作成済み'),
    voided: t('已撤销', 'Withdrawn', '取消済み'), expired: t('已过期', 'Expired', '期限切れ')
  };
  const label = status => stages[status] || status;
  const path = ref => '/account/requests/' + ref + '/';
  const quotePath = ref => '/account/quotes/' + ref + '/';
  const back = () => link('/account/requests/', title);
  const time = iso => new Date(iso).toLocaleString(locale());
  function card(row) {
    return el('article', { class: 'pc-panel' }, el('h2', {}, row.display_no),
      el('p', {}, PcUI.names[row.flow], ' · ', label(row.status), ' · v' + row.revision),
      link(path(row.ref), t('查看需求和报价', 'View request and quotes', '依頼と見積を確認')));
  }
  function supplement(ctx, row) {
    const section = el('details', { class: 'pc-panel' },
      el('summary', {}, t('补充或修改需求', 'Update request', '依頼内容を更新')));
    const upload = evidence(ctx, 'supplement', row.ref);
    if (upload) section.append(upload);
    const form = el('form', { class: 'pc-form' },
      field(t('现场或交付地址', 'Site or delivery address', '現場または納入先'), 'site', 'text', { maxlength: 500 }),
      field(t('完整需求', 'Updated request', '依頼全文'), 'original_text', 'textarea', { required: true, maxlength: 20000 }),
      field(t('变更说明', 'Note', '変更点'), 'note', 'textarea', { maxlength: 1000 }),
      upload && field(t('附上刚上传的材料', 'Attach the latest file', '最新ファイルを添付'), 'include', 'checkbox'),
      field(t('我了解本次变更将使旧报价失效', 'I understand this invalidates previous quotes', '以前の見積が無効になることを確認しました'),
        'confirm', 'checkbox', { required: true }), submit(t('提交修订', 'Submit revision', '更新を提出')));
    form.elements.site.value = row.facts.site || '';
    form.elements.original_text.value = row.original_text;
    section.append(command(form, async (v, key) => {
      const refs = v.include ? [Pc.recall('proof.' + row.ref + '.supplement')] : [];
      if (!refs.every(validRef)) return t('请先上传文件。', 'Upload the file first.', '先にファイルをアップロードしてください。');
      const data = { version: row.version, original_text: v.original_text, facts: { ...row.facts, site: v.site.trim() }, evidence_refs: refs };
      if (v.note) data.note = v.note;
      const ack = await send('requests/' + row.ref + '/supplements', data, key);
      section.replaceWith(notice(label(ack.status), link(path(row.ref), t('查看新版本', 'Review revision', '最新版を確認'))));
    }));
    return section;
  }
  function detail(ctx, row) {
    const nav = el('nav', { class: 'pc-account-nav' }, back(), el('strong', {}, label(row.status)));
    const main = el('section', { class: 'pc-stack' }, el('h2', {}, row.display_no, ' · v' + row.revision), el('p', {}, row.original_text));
    for (const item of row.supplements) main.append(el('p', {}, 'v' + item.revision, ' · ', item.note || '',
      ' · ', t('附件', 'Files', '添付'), ' × ', String(item.evidence_refs.length)));
    if (row.can_supplement) main.append(supplement(ctx, row));
    for (const q of row.quotes) {
      nav.append(link(quotePath(q.ref), 'v' + q.revision + ' · ' + label(q.status)));
      main.append(el('article', { class: 'pc-panel' }, el('strong', {}, money(q.amount)),
        el('p', {}, label(q.status), ' · ', time(q.expires_at)),
        link(quotePath(q.ref), t('查看报价', 'View quote', '見積を見る') + ' v' + q.revision)));
    }
    if (!row.quotes.length) main.append(notice(t('暂无已发出的正式报价。', 'No formal quote has been issued yet.', '発行済みの見積はありません。')));
    for (const item of row.projects) main.append(link('/account/projects/' + item.ref + '/', item.display_no));
    return el('div', { class: 'pc-browse' }, nav, main);
  }
  function decisions(q) {
    const group = el('section', { class: 'pc-stack' });
    const deadline = Date.parse(q.expires_at);
    const pathToQuote = 'quotes/' + q.ref;
    const changed = () => notice(link(quotePath(q.ref), t('重新核对当前版本', 'Review current version', '最新版を確認')));
    for (const action of ['accept', 'reject']) {
      if (!q.allowed_actions.includes(action) || deadline <= Date.now()) continue;
      const accept = action === 'accept';
      const form = el('form', { class: 'pc-form pc-panel' },
        accept ? field(t('我已核对方案、排期、费用及条款', 'I have checked scope, schedule, charges and terms', '提案内容、日程、費用、条件を確認しました'),
          'confirmed', 'checkbox', { required: true }) :
          field(t('退回原因', 'Reason for declining', '差し戻し理由'), 'reason', 'textarea', { minlength: 3, maxlength: 2000, required: true }),
        submit(accept ? t('接受此版报价', 'Accept this version', 'この版を承諾') : t('退回报价', 'Decline quote', '見積を差し戻す')));
      group.append(command(form, async (v, key) => {
        if (deadline <= Date.now()) return changed();
        const payload = { version: q.version, terms_hash: q.terms_hash, content_hash: q.content_hash };
        if (accept) payload.confirmed = !!v.confirmed;
        else payload.reason = v.reason.trim();
        try {
          const result = await send(pathToQuote + '/' + action, payload, key);
          group.replaceChildren(notice(label(result.status), link(path(q.request_ref), title)));
        } catch (err) {
          if (err.status === 409) group.replaceChildren(changed());
          else throw err;
        }
      }));
    }
    function stop() {
      const left = deadline - Date.now();
      if (left > 0) { setTimeout(() => { if (group.isConnected) stop(); }, Math.min(left, 86400000)); return; }
      if (group.querySelector('form')) group.replaceChildren(changed());
    }
    if (group.childElementCount) stop();
    return group;
  }
  const projectPath = ref => '/account/projects/' + ref + '/';
  function conversion(q) {
    if (q.project_ref) return link(projectPath(q.project_ref), t('查看项目', 'View project', '案件を確認'));
    const item = q.commercial;
    if (!item) return null;
    const group = el('section', { class: 'pc-panel' },
      el('h3', {}, t('转单条件', 'Order requirements', '注文条件')),
      el('p', {}, t('合同', 'Contract', '契約'), ' · ', label(item.contract_status)),
      el('p', {}, t('已核实收款', 'Verified receipts', '確認済みの入金'), ' · ', money({ ...q.amount, amount_minor: item.paid_minor }),
        ' / ', money({ ...q.amount, amount_minor: item.due_minor }), ' · ', label(item.payment_status)));
    if (item.confirmation_deadline) group.append(el('p', {}, t('确认截止', 'Confirm by', '確認期限'), ' · ', time(item.confirmation_deadline)));
    const hold = item.hold;
    if (item.requires_hold) group.append(el('p', {}, t('资源', 'Resources', 'リソース'), ' · ',
      hold ? label(hold.status) : t('待安排', 'Pending', '手配中'), hold?.expires_at && ' · ' + time(hold.expires_at)));
    if (!item.can_convert || !q.allowed_actions.includes('convert')) return group;
    const valid = Math.min(...[q.expires_at, item.confirmation_deadline, item.requires_hold && hold?.expires_at].filter(Boolean).map(Date.parse));
    const form = el('form', { class: 'pc-form' }, field(t('确认以此版报价建立项目与订单', 'Create the project and orders for this quote',
      'この見積で案件と注文を作成することに同意します'), 'confirm', 'checkbox', { required: true }),
    submit(t('确认转单', 'Create orders', '注文を確定')));
    const refresh = () => link(quotePath(q.ref), t('状态已变化，请重新核对', 'Status changed. Review again', '状況が変わりました。再確認してください'));
    group.append(command(form, async (v, key) => {
      if (!v.confirm || !(valid > Date.now())) return refresh();
      const payload = { version: q.version, terms_hash: q.terms_hash, content_hash: q.content_hash };
      if (item.requires_hold) payload.hold_group = hold.hold_group;
      try {
        const ack = await send('quotes/' + q.ref + '/convert', payload, key);
        form.replaceWith(notice(link(projectPath(ack.project_ref), t('查看项目与订单', 'View project and orders', '案件と注文を確認'))));
      } catch (e) {
        if (e.status !== 409) throw e;
        form.replaceWith(refresh());
      }
    }));
    return group;
  }

  function project(ctx, row) {
    const nav = el('nav', { class: 'pc-account-nav' }, back(), link(path(row.request_ref), t('原始需求', 'Request', '依頼')),
      link(quotePath(row.quote_ref), t('正式报价', 'Quote', '見積')));
    if (PcUI.has('tickets')) nav.append(link('/account/tickets/project/' + row.ref + '/',
      t('项目现场服务', 'On-site project service', 'プロジェクト現地サービス')));
    for (const [index, ref] of row.order_refs.entries()) nav.append(link('/account/orders/' + ref + '/',
      t('订单', 'Order', '注文') + ' ' + (index + 1)));
    const main = el('section', { class: 'pc-stack' }, el('h2', {}, row.display_no),
      el('p', {}, label(row.status), ' · ', label(row.commercial_state), ' · ', label(row.payment_state)));
    if (row.schedule) main.append(el('p', {}, row.schedule.starts_at, ' — ', row.schedule.ends_at, ' · ', row.schedule.timezone));
    const done = row.tasks.filter(task => task.status === 'done').length;
    main.append(el('h3', {}, t('项目进度', 'Project progress', '進捗'), ' · ', String(done), ' / ', String(row.tasks.length)));
    if (row.tasks.length) main.append(el('progress', { max: row.tasks.length, value: done }));
    for (const task of row.tasks) main.append(el('article', { class: 'pc-panel' }, el('strong', {}, task.name), ' · ',
      label(task.status), task.occurred_at && ' · ' + time(task.occurred_at)));
    if (row.resource_attention) main.append(notice(t('存在待核实的资源事项。', 'A resource needs review.', 'リソースの確認が必要です。')));
    main.append(el('h3', {}, t('验收约定', 'Acceptance criteria', '検収条件')));
    for (const point of row.acceptance_template) {
      const section = el('article', { class: 'pc-panel' }, el('strong', {}, point.label));
      for (const a of row.acceptances.filter(a => a.key === point.key)) section.append(el('p', {}, '#' + a.attempt, ' · ', label(a.result)));
      main.append(section);
    }
    for (const item of [...row.changes, ...row.tickets]) main.append(el('p', {}, label(item.kind), ' · ', label(item.status),
      ' · ', time(item.created_at)));
    return el('div', { class: 'pc-browse' }, nav, main);
  }

  function quotation(q) {
    const amount = amount_minor => money({ ...q.amount, amount_minor });
    const panel = el('section', { class: 'pc-stack' }, el('h2', {}, q.quote_no, ' · v' + q.revision),
      el('p', {}, q.is_expired ? label('expired') : label(q.status), ' · ', t('有效至', 'Valid until', '有効期限'), ' ', time(q.expires_at)));
    panel.style.overflowWrap = 'anywhere';
    const p = q.proposal;
    if (p) {
      panel.append(el('h3', {}, p.title), el('p', {}, p.scope),
        el('p', {}, t('不包含', 'Exclusions', '対象外'), ' · ', p.exclusions));
      for (const item of p.acceptance || []) panel.append(el('p', {}, item.label || item.title || item.key));
    }
    const s = q.schedule;
    panel.append(el('p', {}, s.starts_at || s.service_starts_at, ' — ', s.ends_at || s.service_ends_at, ' · ', s.timezone));
    const costs = el('dl', { class: 'pc-panel' });
    for (const line of q.items) costs.append(el('dt', {}, line.name, ' · ', amount(line.unit_minor), ' × ', String(line.quantity),
      line.billing_units > 1 && ' × ' + line.billing_units, line.charge_type === 'deposit' && t('（押金）', ' (deposit)', '（保証金）')),
    el('dd', {}, amount(line.line_minor)));
    for (const [name, key] of [[t('小计', 'Subtotal', '小計'), 'subtotal_minor'], [t('优惠', 'Discount', '割引'), 'discount_minor'],
      [t('税费', 'Tax', '税金'), 'tax_minor'], [t('应付', 'Total due', 'お支払い'), 'total_minor'],
      [t('押金', 'Deposit', '保証金'), 'deposit_minor']]) costs.append(el('dt', {}, name), el('dd', {}, amount(q[key])));
    const terms = el('p', {}, q.terms.terms.text);
    terms.style.whiteSpace = 'pre-line';
    panel.append(costs, el('h3', {}, t('报价条款', 'Terms', '見積条件'), ' · ', q.terms.terms.version), terms,
      el('small', {}, t('正文与条款摘要', 'Content and terms digests', '本文と条件のハッシュ'), ' · ', q.content_hash, ' / ', q.terms_hash),
      decisions(q));
    const next = conversion(q);
    if (next) panel.append(next);
    return el('div', { class: 'pc-browse' }, el('nav', { class: 'pc-account-nav' }, back(),
      link(path(q.request_ref), t('查看所有版本', 'All revisions', 'すべての版'))), panel);
  }
  bind(async ctx => {
    if (!requireCustomer(ctx, '/account/requests/')) return;
    const ref = root.dataset.ref;
    if (!validRef(ref)) {
      body.replaceChildren(back(), collection('requests', {}, card, null, () => PcUI.has('inquiries') &&
        link('/account/inquiries/', t('从已受理的询盘建立正式需求', 'Create a request from an inquiry', 'お問い合わせから正式依頼を作成'))));
      return;
    }
    if (root.dataset.page === 'project') {
      const data = await request('projects/' + ref);
      if (ctx === Pc.context) body.replaceChildren(project(ctx, data));
      return;
    }
    const quote = root.dataset.page === 'quote';
    const row = await request((quote ? 'quotes/' : 'requests/') + ref);
    if (ctx === Pc.context) body.replaceChildren(quote ? quotation(row) : detail(ctx, row));
  });
})();
