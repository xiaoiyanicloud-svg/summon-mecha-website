(function () {
  'use strict';
  const { t, el, validRef, request, stage, recall, prefix, locale } = Pc;
  const labels = {
    rent: ['租赁','Rent','レンタル'],
    buy: ['购买','Purchase','購入'],
    skills: ['技能升级','Skills','スキル'],
    develop: ['定制开发','Development','開発'],
    parts: ['配件与套件','Parts','部品'],
    support: ['部署与运维','Support','運用保守'],
    events: ['活动','Events','イベント'],
    enterprise: ['企业','Enterprise','法人'],
    education: ['教育','Education','教育'],
    cleaning: ['清洁','Cleaning','清掃'],
    retail: ['零售','Retail','小売'],
    warehouse: ['仓储','Warehouse','倉庫'],
    hospitality: ['酒店','Hospitality','宿泊'],
    restaurant: ['餐饮','Restaurant','飲食'],
    automation: ['自动化','Automation','自動化'],
    healthcare: ['医疗','Healthcare','医療'],
    other: ['其他','Other','その他'],
    quantity: ['数量','Quantity','数量'],
    model: ['机型','Model','機種'],
    firmware: ['固件','Firmware','ファームウェア'],
    durationDays: ['天数','Days','日数'],
    city: ['服务地','Area','地域'],
    ownership: ['设备来源','Equipment','機材'],
    taskGoal: ['任务','Task','目標'],
    rawDate: ['日期','Date','日程'],
    budget: ['预算','Budget','予算'],
    hostCue: ['主持配合','Host cue','司会連携'],
    sdkAccess: ['开发权限','SDK access','SDK権限'],
    hardwareTest: ['真机条件','Hardware test','実機条件'],
    exclusions: ['排除项','Excluded','除外項目'],
    serviceOnly: ['服务','Services','サービス'],
    costEstimate: ['预计费用','Estimated cost','概算費用'],
    rateEstimate: ['费率','Rates','料金'],
    coverage: ['覆盖范围','Coverage','提供範囲'],
    schedule: ['档期','Availability','空き日程'],
    candidateOptions: ['候选项','Options','候補'],
    rentalOptions: ['租赁选项','Rentals','レンタル候補'],
    skillVerification: ['技能适配','Skill compatibility','スキル互換性'],
    owned: ['自有','Owned','所有'],
    unknown: ['待确认','Unknown','未確認'],
    dancing: ['舞蹈','Dancing','ダンス'],
    travel: ['差旅','Travel','出張'],
  };
  const word = key => Object.hasOwn(labels, key) ? t(...labels[key]) : String(key);
  const value = v => Array.isArray(v) ? v.map(word).join(' · ') : typeof v === 'object' ? v.original : word(v);
  const page = document.querySelector('main.pc');
  const entry = !page ? 'home' : page.dataset.page === 'detail' ? 'product' : page.dataset.page === 'service' ? 'service' : 'other';
  const button = (name, action, css = '') => el('button', { type: 'button', onclick: action, class: css }, name);
  const heading = () => t('小召 · 需求咨询', 'Xiaozhao · Consultation', '小召 · ご相談');
  const saveName = 'advisor.session';
  let dialog, flow, feed, facts, questions, message, input, form, tab, current, busy, epoch, attempt;
  function track(event, card) {
    if (!current || !Pc.context?.advisor?.metrics || navigator.doNotTrack === '1' || window.doNotTrack === '1'
        || navigator.globalPrivacyControl === true) return;
    const id = crypto.randomUUID();
    const body = { event_ref: id, event, session_ref: current.session_ref, flow: current.flow,
      entry, occurred_at: new Date().toISOString() };
    if (card) body.card_ref = card;
    request('advisor/events', {}, { method: 'POST', body, key: id }).catch(() => {});
  }
  function close() {
    ++serial;
    if (dialog) { dialog.close(); dialog.remove(); }
    dialog = current = attempt = null;
    busy = false;
  }
  let serial = 0;
  document.addEventListener('pc:reset', close);
  document.addEventListener('pc:logout', close);

  const active = id => id === serial && epoch === Pc.epoch && dialog?.open;
  function question(q) {
    const block = el('form', { class: 'pc-ask' });
    const control = q.options?.length ? el('select', { required: true }, new Option('—', ''),
      ...q.options.map((option, i) => new Option(option.label, String(i))))
      : el('input', { type: q.type, required: true, maxlength: 2000, min: q.type === 'number' ? 1 : null });
    if (q.type === 'location') {
      block.append(el('p', {}, q.label), button(t('重新选择服务地', 'Choose area', '地域を選択'), () => { close(); Pc.choose(); }));
      return block;
    }
    block.append(el('label', {}, q.label, control), el('button', { type: 'submit' }, t('确认', 'Confirm', '確認')));
    block.onsubmit = event => {
      event.preventDefault();
      const answer = q.options?.length ? q.options[Number(control.value)].value
        : q.type === 'number' ? Number(control.value) : control.value;
      send({ answer: { field: q.id, value: answer } });
    };
    if (q.skippable) block.append(button(t('跳过', 'Skip', 'スキップ'), () => send({ answer: { field: q.id, value: '__skip__' } })));
    return block;
  }
  function showSupply(data) {
    const card = data.verification?.cards?.[0];
    const ask = t('目前只能介绍机型，交付条件还需核实。', 'Delivery conditions still need to be checked.', '提供条件は別途確認が必要です。');
    if (!card) {
      if (data.reason_codes.includes('ASK_LOCATION') || data.order) return;
      const reasons = {
        DATES_REQUIRED: t('请补充开始日期（YYYY-MM-DD）与天数。', 'Please enter a start date (YYYY-MM-DD) and day count.', '開始日（YYYY-MM-DD）と日数を入力してください。'),
        QUANTITY_REQUIRED: t('请确认所需数量。', 'Confirm the quantity.', '必要台数をご確認ください。'),
        SELECT_PRODUCT: t('请选择具体产品。', 'Select a specific product.', '製品を選択してください。'),
        SELECT_OFFER: t('请先在业务页选择规格。', 'Choose a variant on the service page.', 'サービスページで仕様を選択してください。'),
        MODEL_MISMATCH: t('所选产品与机型不一致。', 'The selected product does not match the model.', '選択した製品と機種が一致しません。')
      };
      feed.append(el('p', { class: 'pc-bubble' }, reasons[data.reason_codes[0]] || ask));
      return;
    }
    const expires = Math.min(...[card.expires_at, card.price?.valid_until].filter(Boolean).map(Date.parse));
    const area = Pc.context.area;
    if (card.area_ref !== area.area_ref || card.mode !== area.mode || card.flow !== data.flow
        || !validRef(card.public_id) || !Number.isFinite(expires) || expires <= Date.now()) return;
    const section = el('article', { class: 'pc-bubble pc-supply' },
      el('strong', {}, card.title + ' · ' + word(card.flow)),
      el('p', {}, Pc.label(area), ' · ', word('quantity'), ' ', String(card.quantity)),
      el('p', {}, card.decision === 'QUOTE' ? t('需正式报价', 'Formal quotation required', '正式見積りが必要')
        : t('可继续核对订单', 'Continue to order review', 'ご注文内容の確認へ')));
    if (card.start_on) section.append(el('p', {}, card.start_on + ' – ' + card.last_on + ' · ' + card.timezone));
    if (card.price?.money) section.append(el('p', {}, Pc.price(card.price)));
    if (card.totals) for (const [key, name] of [
      ['order_due_minor', t('订单金额', 'Order total', '注文総額')],
      ['deposit_separate_minor', t('另付押金', 'Separate deposit', '別途保証金')]
    ]) section.append(el('p', {}, name + ' · ' + Pc.money({ ...card.totals, amount_minor: card.totals[key] })));
    const at = date => new Date(date).toLocaleTimeString(locale(), { timeZone: area.timezone });
    section.append(el('small', {}, t('当地供应已核对，尚未锁定', 'Local supply checked, no reservation', '現地の供給確認済み・未確保')
      + ' · ' + at(card.checked_at) + ' – ' + at(expires) + ' ' + area.timezone));
    const href = prefix() + '/products/' + card.public_id + '/?view=market&flow=' + card.flow;
    if (page?.dataset.features.split(',').includes('catalog') || !page) section.append(el('a', { href,
      onclick: () => track('view_card', card.public_id) }, t('核对产品', 'Review product', '製品を確認')));
    const refresh = () => run({ read: data.session_ref });
    section.append(button(t('重新核实', 'Recheck', '再確認'), refresh));
    feed.append(section);
    setTimeout(() => {
      if (section.isConnected) section.replaceChildren(t('核验结果已过期', 'Verification expired', '確認期限が切れました'),
        button(t('重新核实', 'Recheck', '再確認'), refresh));
    }, Math.max(0, expires - Date.now()));
  }
  function display(data) {
    current = data;
    stage(saveName, data.session_ref, Pc.context.advisor.expires_minutes * 60000);
    flow.value = data.flow;
    flow.disabled = true;
    const say = text => feed.append(el('p', { class: 'pc-bubble' }, text));
    feed.replaceChildren();
    for (const row of data.history) feed.append(el('p', { class: 'pc-bubble pc-user' }, row.utterance || word(row.answered)));
    say(data.reason_codes.includes('ASK_LOCATION')
      ? t('请先确认实际服务地。', 'Please confirm the service area.', 'サービス地域を確認してください。')
      : t('我已整理你的需求。交付条件和费用需按当地供给另行核实。', 'Your requirements are summarized. Local availability and charges need verification.',
        'ご希望を整理しました。提供条件や費用は現地での確認が必要です。'));
    if (data.mode === 'degraded') say(t('本轮已切回本地问答。', 'Using local rules for this turn.', 'この質問は地域内のルールで対応しています。'));
    if (data.order) say(t('本人订单状态', 'Your order status', 'ご注文の状態') + ' · ' + data.order.status);
    for (const source of data.knowledge || []) {
      const item = el('article', { class: 'pc-bubble' });
      item.append(el('strong', {}, source.domain === 'technical'
        ? t('获批技术资料', 'Approved specifications', '承認済み技術資料') : t('当地办理说明', 'Local guidance', '現地の手続き')));
      if (source.guide) item.append(el('p', {}, source.guide));
      if (source.title) item.append(el('p', {}, source.title));
      for (const [k, v] of Object.entries(source.technical || {})) {
        if (k === 'measurements') {
          for (const [unit, amount] of Object.entries(v)) item.append(el('p', {}, unit.replaceAll('_', ' ') + ' · ' + amount));
        } else item.append(el('p', {}, word(k) + ' · ' + v));
      }
      item.append(el('small', {}, 'v' + source.knowledge_version + ' · ' + new Date(source.valid_until).toLocaleString(locale())));
      feed.append(item);
    }
    showSupply(data);
    questions.replaceChildren(...data.next_questions.map(question));
    facts.replaceChildren(el('h3', {}, t('已确认的需求', 'Confirmed needs', '確認済み')));
    const list = el('dl');
    for (const [key, val] of Object.entries(data.confirmed)) list.append(el('dt', {}, word(key)), el('dd', {}, value(val)));
    facts.append(list);
    for (const [title, rows] of [[t('建议', 'Proposed', '提案'), data.proposed], [t('存在冲突', 'Conflicts', '相違点'), data.conflicts]]) {
      if (!rows.length) continue;
      facts.append(el('h4', {}, title));
      for (const row of rows) {
        const v = row.proposed ?? row.value;
        const label = row.confirmed == null ? value(v) : value(row.confirmed) + ' → ' + value(v);
        const choice = el('div', {}, el('p', {}, word(row.field) + ' · ' + label));
        if (row.field !== 'city') choice.append(
          button(t('采用', 'Accept', '採用'), () => send({ answer: { field: row.field, value: v?.original || v } })),
          button(t('不采用', 'Decline', '採用しない'), () => send({ answer: { field: row.field, value: row.confirmed ?? '__reject__' } })));
        facts.append(choice);
      }
    }
    for (const [title, keys] of [[t('已失效', 'Invalidated', '無効'), data.invalidated],
      [t('跳过', 'Skipped', 'スキップ済み'), data.skipped], [t('待补充', 'Missing information', '追加情報'), data.missing]]) {
      if (keys.length) facts.append(el('h4', {}, title), el('p', {}, keys.map(word).join(' · ')));
    }
    facts.append(el('h4', {}, t('咨询草稿', 'Draft inquiry', '相談の下書き')),
      el('p', {}, data.draft.original), !data.handoff?.submitted && el('p', {}, t('未提交，需本人核对。', 'Not submitted. Please review.', '未送信です。ご確認ください。')));
    const h = data.handoff;
    const ctx = Pc.context;
    if (h?.submitted) {
      facts.append(el('p', {}, t('本版咨询已提交，请查收回执。', 'This version has been submitted. Check your receipt.', 'この版は送信済みです。受付票をご確認ください。')));
    } else if (h && ctx.inquiries?.kinds?.includes('project') &&
        (page ? PcUI.has('inquiries') : document.documentElement.hasAttribute('data-pc-inquiries'))) {
      facts.append(button(t('核对并编辑咨询', 'Review and edit inquiry', '内容を確認・編集'), () => {
        if (ctx !== Pc.context || current !== data || busy) return;
        const copy = {}, captions = {};
        for (const [key, v] of Object.entries(data.confirmed)) {
          if (key === 'city' || v == null) continue;
          copy[key] = Array.isArray(v) ? v.join(' · ') : typeof v === 'object' ? v.original : String(v);
          captions[key] = word(key);
        }
        const stored = stage('inquiry_intent', { flow: h.flow, submission_id: ctx.market + '.' + crypto.randomUUID(),
          facts: copy, labels: captions, title: word(data.flow), message: data.draft.original,
          missing: data.missing.map(word), selected_ids: h.selected_ids, advisor: {
            session_ref: h.session_ref, version: h.version, review_digest: h.review_digest } });
        if (!stored) return alert(t('无法暂存，请联系顾问。', 'Cannot save. Contact a specialist.', '保存できません。担当者にご相談ください。'));
        track('edit_draft');
        location.assign(prefix() + '/inquiries/new/');
      }, 'pc-primary'));
    }
    facts.append(el('a', { href: prefix() + '/#pc-contact', onclick: () => { track('handoff'); close(); } },
      t('联系顾问', 'Contact a specialist', '担当者に相談')));
    feed.scrollTop = feed.scrollHeight;
  }
  async function run(job) {
    if (busy || !active(serial)) return;
    const id = serial;
    busy = true;
    attempt = job;
    const controls = Array.from(dialog.querySelectorAll('form :is(input,select,textarea,button),aside button')).filter(e => !e.disabled);
    controls.forEach(e => { e.disabled = true; });
    message.textContent = t('正在核对…', 'Checking…', '確認中…');
    try {
      const data = job.read
        ? await request('advisor/sessions/' + job.read, { area_ref: Pc.context.area.area_ref })
        : await request('advisor/turn', {}, { method: 'POST', body: job, key: job.turn_ref });
      if (!active(id)) return;
      if (!validRef(data.session_ref) || data.area_ref !== Pc.context.area.area_ref || !Array.isArray(data.next_questions)) throw new Error();
      attempt = null;
      if (!job.read && job.utterance === input.value.trim()) input.value = '';
      display(data);
      message.textContent = '';
      if (!job.read && !data.replayed && data.version === 1) track('start');
      if (!job.read && !data.replayed && data.stage === 'review') track('review');
    } catch (e) {
      if (!active(id)) return;
      const recover = e.status === 409 && current && e.code !== 'SESSION_LIMIT';
      const ended = [401, 403, 404, 410].includes(e.status) || e.code === 'SESSION_LIMIT';
      if (ended) {
        stage(saveName, null);
        current = attempt = null;
        feed.replaceChildren(); facts.replaceChildren(); questions.replaceChildren();
      }
      if (e.status === 422) attempt = null;
      message.replaceChildren(ended
        ? t('会话已失效，请重新开始。', 'Session unavailable. Start again.', 'セッションが無効です。最初からお試しください。')
        : recover ? t('有更新，请核对最新记录。', 'Please review the latest version.', '最新の記録を確認してください。')
        : e.status === 422 ? t('请核对输入。', 'Check your input.', '入力を確認してください。')
        : t('暂时无法核对，请稍后重试。', 'Unable to verify. Retry later.', '確認できません。再試行してください。'));
      if (attempt) message.append(button(recover ? t('重新读取', 'Reload', '再読込') : t('同次重试', 'Retry', '再試行'),
        () => run(recover ? { read: current.session_ref } : attempt)));
    } finally {
      if (active(id)) {
        controls.forEach(e => { e.disabled = false; });
        flow.disabled = !!current;
        busy = false;
      }
    }
  }
  function send(fields) {
    if (busy || !active(serial)) return;
    if (attempt) {
      message.firstChild.textContent = t('请先重试上一次请求或重新开始。', 'Retry the pending request or restart.', '再送信するか最初からお試しください。');
      return;
    }
    const turn = { turn_ref: crypto.randomUUID(), locale: locale(), flow: flow.value, area_ref: Pc.context.area.area_ref, ...fields };
    if (!current && page && ['product', 'service'].includes(entry)) {
      const product = entry === 'product' ? page.dataset.ref : page.querySelector('select[name=product]')?.value;
      const offer = entry === 'service' && flow.value === page.dataset.ref ? page.querySelector('select[name=variant]')?.value : null;
      if (validRef(product)) turn.selection = { public_id: product, ...(validRef(offer) ? { offer_ref: offer } : {}) };
    }
    if (current) Object.assign(turn, { session_ref: current.session_ref, version: current.version });
    const check = form.querySelector('[data-model-consent]');
    if (check && check.checked && turn.utterance) {
      turn.model_consent = { given: true, revision: Pc.context.advisor.model_consent_rev };
      check.checked = false;
    }
    run(turn);
  }
  function start({ utterance = '', selected, resume = false } = {}) {
    const ctx = Pc.context;
    if (!ctx) return Pc.choose();
    close();
    epoch = Pc.epoch;
    const available = ctx.advisor?.flows || [];
    dialog = el('dialog', { class: 'pc-advisor', 'aria-labelledby': 'pc-advisor-heading' });
    const header = el('header', {}, el('h2', { id: 'pc-advisor-heading' }, heading()), el('small', {}, Pc.label(ctx.area)),
      button(t('关闭', 'Close', '閉じる'), close));
    dialog.append(header);
    document.body.append(dialog);
    dialog.oncancel = event => { event.preventDefault(); close(); };
    dialog.showModal();
    if (!available.length) {
      dialog.append(el('p', {}, t('本地咨询暂未开放。', 'Consultation is unavailable here.', 'この地域では現在ご相談できません。')));
      return;
    }
    flow = el('select', { 'aria-label': t('业务', 'Service', 'サービス') },
      new Option(t('请选择服务', 'Choose a service', 'サービスを選択'), ''), ...available.map(k => new Option(word(k), k)));
    flow.required = true;
    if (available.includes(selected)) flow.value = selected;
    else if (entry === 'product' && available.includes(new URLSearchParams(location.search).get('flow'))) {
      flow.value = new URLSearchParams(location.search).get('flow');
    } else if (!selected && available.includes('other')) flow.value = 'other';
    feed = el('div', { class: 'pc-chat', role: 'log' });
    questions = el('section', { class: 'pc-followup' });
    facts = el('aside', {}, t('确认需求后可以查看摘要。', 'Review your summary here.', '確認済みの内容はこちらに表示されます。'));
    message = el('p', { role: 'status' });
    input = el('textarea', { required: true, maxlength: 2000, rows: 3,
      'aria-label': t('描述需求', 'Describe your needs', 'ご相談内容'), placeholder: t('描述需求或补充细节', 'Describe your needs or add details', 'ご要望や追加情報') });
    input.value = utterance;
    form = el('form', { class: 'pc-compose' }, input, el('button', { type: 'submit' }, t('发送', 'Send', '送信')));
    const revision = ctx.advisor.model_consent_rev;
    if (revision) form.append(el('label', { class: 'pc-consent-model' },
      el('input', { type: 'checkbox', 'data-model-consent': true }),
      t('同意仅本轮使用当地模型提取设备和数量信息', 'Allow local model extraction of equipment and counts for this turn',
        'この質問のみ現地のモデルで機種と数量を抽出することに同意します') + ' · ' + revision));
    input.onkeydown = e => {
      if (!e.isComposing && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
    };
    form.onsubmit = e => {
      e.preventDefault();
      if (!flow.value) { flow.focus(); return; }
      if (input.value.trim()) send({ utterance: input.value.trim() });
    };
    tab = button(t('查看需求', 'Summary', '概要'), () => {
      const back = dialog.classList.toggle('show-review');
      tab.textContent = back ? t('返回对话', 'Back to chat', '会話へ戻る') : t('查看需求', 'Summary', '概要');
    }, 'pc-review-tab');
    const tools = el('div', { class: 'pc-dialog-tools' }, flow, tab, button(t('重新开始', 'Restart', '最初から'), () => {
      if (busy || !confirm(t('清除本页对话和未发送的内容？', 'Clear this chat and unsent input?', '会話と未送信の内容を消去しますか？'))) return;
      stage(saveName, null);
      start({ selected: flow.value });
    }));
    const last = recall(saveName);
    if (validRef(last) && !resume) tools.append(button(t('继续上次对话', 'Resume chat', '会話を再開'), () => start({ resume: true })));
    dialog.append(tools, el('div', { class: 'pc-chat-layout' }, el('section', {}, feed, questions, form), facts), message);
    if (resume && validRef(last)) run({ read: last });
    else if (utterance && flow.value && utterance.length <= 2000) send({ utterance });
    else if (!flow.value) flow.focus();
    else input.focus();
  }
  function attach(ctx) {
    document.querySelector('[data-advisor-launch]')?.remove();
    const container = page?.querySelector('.pc-top .pc-tools') || document.querySelector('#summonForm')?.parentElement;
    if (!container || !ctx?.advisor?.flows?.length) return;
    const launch = button(t('询问小召', 'Ask Xiaozhao', '小召に相談'), () => start({
      selected: entry === 'service' ? page.dataset.ref : undefined, resume: !['product', 'service'].includes(entry) && validRef(recall(saveName))
    }), 'pc-area-button');
    launch.dataset.advisorLaunch = '1';
    if (page) container.append(launch);
    else document.querySelector('#summonForm').after(launch);
  }
  Pc.subscribe(attach);
  window.PcAdvisor = { start, close };
})();
