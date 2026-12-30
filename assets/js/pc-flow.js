(function () {
  'use strict';

  const { el, t, request, validRef } = Pc;
  const { root, body, btn, problem, contact, link, notice, bind, price, pending, money } = PcUI;
  const flow = root.dataset.ref;
  const unknown = t('有待确认', 'To be confirmed', '要確認');
  const descriptions = {
    rent: t('按现场日期核实机型、人员、运输与布撤场条件。查询不会锁定档期。',
      'Check equipment, staffing, transport and setup for your dates. A check does not reserve a slot.',
      '日程に合わせて機種、人員、搬入・撤収を確認します。照会だけでは予約されません。'),
    buy: t('按规格与数量核实当地供应。交期、税费、运输和售后以订单或正式报价为准。',
      'Check local supply by variant and quantity. Lead time, tax, freight and support depend on the final order or quote.',
      '仕様と数量から供給を確認します。納期・税・送料・保守は正式な注文または見積りによります。'),
    skills: t('核对版本、固件和许可。需适配的技能由人工复核，交付仅限授权设备和人工安装。',
      'Check versions, firmware and licensing. Adaptations require review. Installation is manual on licensed devices only.',
      'バージョン、ファームウェア、ライセンスを確認します。調整は審査、導入は許諾済み機器への手動作業に限ります。'),
    develop: t('描述目标与验收方式。不确定的条件可稍后补充。提交意向不会生成项目或订单。',
      'Describe your goals and acceptance criteria. Add details later. An initial enquiry does not create a project or order.',
      '目標と検収方法をご記入ください。未定事項は後から補足できます。相談だけでは案件や注文は作成されません。'),
    parts: t('核对硬件与接口。套件须逐项确认适配和供应，不会自动拆包或收费。',
      'Check hardware and interfaces. All kit components must be verified. No automatic split or charge.',
      'ハードウェアと接続条件を確認します。セットは全品の適合と供給の確認が必要です。自動分割や課金はありません。'),
    support: t('区分售前、订单售后、设备与新项目。预约请求需要另行确认，不会远程操作设备。',
      'Choose presales, after-sales, device service or a new project. Requests require confirmation and do not control devices.',
      '購入相談、注文後、機器保守、新規案件を選択できます。予約には確認が必要です。機器の遠隔操作は行いません。')
  };
  const field = (key, title, type = 'text', attrs = {}) => [key, title, type, attrs];
  const model = field('model', t('适配机型', 'Robot model', '対応機種'));
  const firmware = field('firmware', t('固件版本', 'Firmware', 'ファームウェア'));
  const site = field('site', t('现场条件与安装要求', 'Site and installation needs', '現場・設置条件'), 'textarea');
  const requirements = {
    rent: [field('start_on', t('起租日期', 'Start date', '開始日'), 'date', { required: true }),
      field('duration_days', t('租期（天）', 'Rental days', '日数'), 'number', { min: 1, max: 366, value: 1, required: true }),
      field('crew', t('人员、运装与布撤场', 'Staff, transport and setup', '人員・搬入・設営撤収'), 'textarea'), site],
    buy: [field('requested_by', t('期望送达日', 'Requested delivery date', '希望納品日'), 'date'), site],
    skills: [model, firmware, field('version', t('目标版本', 'Target version', '希望バージョン')),
      field('license', t('许可需求', 'License requirements', 'ライセンス条件'), 'textarea')],
    develop: [field('task_goal', t('目标任务', 'Task or goal', '目標'), 'textarea', { required: true }), model, site,
      field('interfaces', t('已有接口', 'Existing interfaces', '既存の接続仕様')),
      field('acceptance', t('验证和验收方式', 'Verification and acceptance', '検証と検収方法'), 'textarea'),
      field('deadline', t('期望交期', 'Delivery target', '希望納期')), field('budget', t('预算及币种', 'Budget and currency', '予算と通貨'))],
    parts: [model, field('hardware', t('硬件版本', 'Hardware revision', 'ハードウェア版')),
      field('interfaces', t('接口规格', 'Interface', '接続仕様')),
      field('kit', t('单品或套件明细', 'Item or kit contents', '単品またはセットの明細'), 'textarea')],
    support: [field('route', t('服务类型', 'Type of help', 'お問い合わせ種別'), 'select', {
      presale: t('售前咨询', 'Presales', '購入前の相談'), order: t('订单售后', 'Order support', '注文後のサポート'),
      device: t('设备服务', 'Device service', '機器保守'), project: t('新项目', 'New project', '新規案件') }),
    model, firmware, field('window', t('可用时段', 'Preferred time', '希望時間帯')),
    field('task_goal', t('问题描述（请勿填写凭据）', 'Issue description (omit credentials)', '問題の内容（認証情報は記入不要）'), 'textarea')]
  };

  function control([key, title, type, attrs]) {
    const base = { name: key };
    const node = type === 'select' ? el('select', base, Object.entries(attrs).map(([k, v]) => new Option(v, k)))
      : type === 'textarea' ? el('textarea', { ...base, rows: 3, maxlength: 500, ...attrs })
        : el('input', { ...base, type, ...(type === 'text' ? { maxlength: 100 } : {}), ...attrs });
    return el('label', {}, title, node);
  }

  async function display(ctx, reason) {
    const at = Pc.epoch;
    const form = el('form', { class: 'pc-form', autocomplete: 'off' });
    const product = el('select', { name: 'product', required: true });
    const variant = el('select', { name: 'variant' });
    const more = btn(t('更多机型', 'More products', 'さらに表示'), () => loadProducts(cursor));
    const list = link('/products/?flow=' + flow, t('筛选机型', 'Browse products', '製品を絞り込む'), 'pc-link');
    const status = el('div');
    const spec = el('div');
    const check = el('button', { type: 'submit', class: 'pc-btn pc-primary', disabled: true },
      t('核实当地供应', 'Check local availability', '地域の供給状況を確認'));
    const summary = el('div');
    const answer = el('div', { 'aria-live': 'polite' });
    let revision = 0, selected, cursor, loading;
    const desired = reason === 'change' ? null : new URLSearchParams(location.search).get('product');
    const extra = el('div', { class: 'pc-form' });
    product.add(new Option(t('选择产品', 'Select a product', '製品を選択'), ''));
    more.hidden = true;
    form.append(el('p', {}, descriptions[flow]), el('div', { class: 'pc-tools' }, Pc.label(ctx.area), Pc.regionButton()),
      el('label', {}, t('产品', 'Product', '製品'), product), el('div', { class: 'pc-tools' }, list, more),
      status, spec, el('label', {}, t('规格与方式', 'Variant and method', '仕様・方法'), variant),
      control(field('quantity', t('数量', 'Quantity', '数量'), 'number', { min: 1, max: 100000, step: 1, value: 1, required: true })),
      ...requirements[flow].map(control), extra, check);
    body.replaceChildren(el('div', { class: 'pc-split' }, form, el('aside', { class: 'pc-aside' },
      el('h2', {}, t('需求摘要', 'Summary', '選択内容')), summary, answer, contact())));
    if (flow === 'support' && PcUI.has('account')) {
      const routes = el('nav', { class: 'pc-tools' });
      const follow = () => {
        const route = form.elements.route.value;
        routes.replaceChildren();
        if (route === 'order' && PcUI.has('orders')) routes.append(link('/account/orders/',
          t('从原订单发起售后', 'Get help with an order', '注文からサポートを依頼')));
        if (route === 'device' && PcUI.has('tickets')) routes.append(link('/account/tickets/',
          t('选择设备或跟进工单', 'Choose a device or track a ticket', '機器選択・保守状況')));
        if (route === 'project' && PcUI.has('projects')) routes.append(link('/account/requests/',
          t('查看已有项目', 'Existing projects', '既存プロジェクト')));
        if (route === 'project' && PcUI.has('inquiries')) routes.append(link('/inquiries/new/',
          t('提交新项目咨询', 'Ask about a new project', '新規案件を相談')));
        if (route === 'presale') routes.append(contact());
        check.hidden = routes.childElementCount > 0 && ['order', 'device'].includes(route);
      };
      form.elements.route.after(routes);
      form.elements.route.addEventListener('change', follow);
      follow();
    }
    if (flow === 'skills' && PcUI.has('entitlements')) {
      form.elements.quantity.readOnly = true;
      if (ctx.session_state === 'authenticated') {
        const devices = el('select', { name: 'device_ref' });
        devices.add(new Option(t('先查看适配范围', 'Check compatibility first', 'まず対応範囲を確認'), ''));
        const holder = el('label', {}, t('本人设备', 'My device', '登録機器'), devices);
        form.insertBefore(holder, extra);
        const moreDevices = btn(t('加载设备', 'Load devices', '機器を表示'), () => fetchDevices(moreDevices.dataset.cursor));
        holder.append(moreDevices);
        async function fetchDevices(cursor) {
          moreDevices.disabled = true;
          try {
            const page = await request('me/assets', { kind: 'devices', cursor });
            if (at !== Pc.epoch) return;
            for (const item of page.items) {
              const option = new Option([item.title, item.model, item.firmware, item.ref.slice(0, 8)].filter(Boolean).join(' · '), item.ref);
              if (item.ownership !== 'confirmed') {
                option.disabled = true;
                option.text += t('（待确权）', ' (unconfirmed)', '（未確認）');
              }
              devices.add(option);
            }
            moreDevices.hidden = !page.next_cursor;
            if (page.next_cursor) moreDevices.dataset.cursor = page.next_cursor;
          } catch (err) {
            status.replaceChildren(problem(err, () => fetchDevices(cursor)));
          } finally { moreDevices.disabled = false; }
        }
        fetchDevices();
      } else form.insertBefore(link('/account/login/', t('登录后核验设备与权益', 'Sign in to check device rights', 'ログインして機器と権利を確認')), extra);
    }
    const values = () => Object.fromEntries(new FormData(form));
    const row = (k, v) => [el('dt', {}, k), el('dd', {}, v || unknown)];
    function changed() {
      revision++;
      answer.replaceChildren();
      const v = values();
      const lines = [
        ...row(t('服务地', 'Area', '地域'), Pc.label(ctx.area)), ...row(t('时区', 'Time zone', 'タイムゾーン'), ctx.area.timezone),
        ...row(t('产品', 'Product', '製品'), selected?.title), ...row(t('数量', 'Quantity', '数量'), v.quantity)
      ];
      for (const [name, title, type, options] of requirements[flow]) {
        if (v[name]) lines.push(...row(title, type === 'select' ? options[v[name]] : v[name]));
      }
      summary.replaceChildren(el('dl', { class: 'pc-spec' }, lines));
      const variantInfo = selected?.variants?.find(row => row.offer_ref === v.variant);
      if (flow === 'parts' && variantInfo?.fit) summary.append(el('p', {},
        t('可核验的机型、硬件与接口', 'Verified model, hardware and interface', '確認対象の機種、ハードウェア、接続仕様'),
        ' · ', [variantInfo.fit.model, variantInfo.fit.hardware, variantInfo.fit.interfaces].join(' · ')));
      PcUI.flowInput?.({ flow, ctx, v, extra, selected });
    }
    form.oninput = changed;
    async function chooseProduct() {
      const id = product.value;
      check.disabled = true;
      selected = null;
      variant.replaceChildren();
      spec.replaceChildren();
      changed();
      if (!id) return;
      spec.append(pending());
      try {
        const item = await request('products/' + id, { area_ref: ctx.area.area_ref, flow });
        if (at !== Pc.epoch || product.value !== id || item.public_id !== id) return;
        selected = item;
        product.selectedOptions[0].textContent = item.title;
        const choices = item.variants.filter(v => v.flow === flow && v.mode === ctx.area.mode);
        variant.required = choices.length > 1;
        if (!choices.length) variant.add(new Option(unknown, ''));
        if (variant.required) variant.add(new Option(t('请选择规格', 'Select a variant', '仕様を選択'), ''));
        choices.forEach(v => variant.add(new Option(v.label, v.offer_ref)));
        spec.replaceChildren(el('p', {}, item.summary), link('/products/' + id + '/?view=market&flow=' + flow, t('查看规格', 'Specifications', '仕様を表示')),
          ...item.compatibility.map(s => el('p', {}, s)));
        check.disabled = false;
        changed();
      } catch (e) { if (at === Pc.epoch && product.value === id) spec.replaceChildren(problem(e, chooseProduct)); }
    }
    product.onchange = chooseProduct;
    async function loadProducts(after) {
      if (loading) return;
      loading = true;
      more.hidden = true;
      status.replaceChildren(pending());
      try {
        const data = await request('products', { flow, area_ref: ctx.area.area_ref, limit: 48, cursor: after });
        if (at !== Pc.epoch) return;
        const known = new Set(Array.from(product.options, o => o.value));
        for (const item of data.items) if (validRef(item.public_id) && !known.has(item.public_id)) product.add(new Option(item.title, item.public_id));
        cursor = data.next_cursor;
        more.hidden = !cursor;
        status.replaceChildren();
        if (product.options.length === 1) status.append(notice(t('当地暂无可核实的产品。', 'No verified products for this area.', 'この地域で確認済みの製品はありません。'), contact()));
      } catch (e) { if (at === Pc.epoch) status.replaceChildren(problem(e, () => loadProducts(after))); }
      finally { loading = false; }
    }
    form.onsubmit = async e => {
      e.preventDefault();
      if (check.hidden || !selected || check.disabled || product.value !== selected.public_id) return;
      const id = ++revision;
      const v = values();
      const plan = { flow, quantity: Number(v.quantity), area_ref: ctx.area.area_ref, mode: ctx.area.mode };
      if (flow === 'rent') Object.assign(plan, { start_on: v.start_on, duration_days: Number(v.duration_days) });
      for (const k of ['firmware', 'task_goal', 'device_ref']) if (v[k]) plan[k] = v[k];
      const input = { public_id: selected.public_id, plan };
      const choice = selected.variants.find(item => item.offer_ref === v.variant && item.flow === flow);
      if (flow === 'parts' && choice?.fit &&
          ['model', 'hardware', 'interfaces'].every(k => choice.fit[k] === v[k]?.trim())) plan.model_ref = choice.fit.model_ref;
      answer.replaceChildren(pending());
      try {
        if (choice) {
          const offer = await request('offerings/' + choice.offer_ref, { area_ref: plan.area_ref, flow });
          if (id !== revision || at !== Pc.epoch) return;
          if (offer.public_id !== selected.public_id || offer.variant_ref !== choice.variant_ref || offer.mode !== plan.mode) throw new Error('offer');
          Object.assign(input, { variant_ref: choice.variant_ref, offer_ref: choice.offer_ref });
        }
        const decision = await request('availability', {}, { method: 'POST', body: input });
        if (id !== revision || at !== Pc.epoch) return;
        const info = [];
        const amount = key => decision.totals && money({ ...decision.totals, amount_minor: decision.totals[key] });
        if (flow === 'rent') {
          info.push(...row(t('最后使用日', 'Last day of use', '最終利用日'), decision.last_on),
            ...row(t('归还边界', 'Return boundary', '返却期限'), decision.end_exclusive),
            ...row(t('押金', 'Deposit', '保証金'), amount('deposit_separate_minor')),
            ...row(t('租金小计', 'Rental subtotal', 'レンタル小計'), amount('goods_minor')),
            ...row(t('运输', 'Shipping', '運送'), amount('delivery_minor')),
            ...row(t('安装', 'Setup', '設置'), amount('service_minor')));
        }
        if (decision.price?.money) info.push(...row(t('计价单位', 'Rate', '単価'), price(decision.price)));
        if (flow === 'buy') info.push(...row(t('确认交期', 'Confirmed delivery', '確定納期'), null));
        if (flow === 'skills' && PcUI.has('entitlements')) {
          const rights = await request('skills/' + selected.public_id + '/eligibility', {
            device_ref: plan.device_ref, firmware: plan.firmware, area_ref: plan.area_ref, offer_ref: input.offer_ref
          });
          if (id !== revision || at !== Pc.epoch) return;
          const grades = { L1: t('已验证范围', 'Verified scope', '検証済み範囲'), L2: t('需适配', 'Adaptation required', '調整が必要'),
            L3: t('仅介绍', 'Information only', '紹介のみ') };
          info.push(...row(t('当前版本', 'Current version', '現行バージョン'), rights.version));
          for (const model of rights.models) info.push(...row(model.level + ' · ' + model.model,
            grades[model.level] + ' · ' + model.firmware.join(' / ') + ' · ' + model.expires_at));
          info.push(...row(t('单设备许可', 'Per-device license', '機器単位の許可'),
            rights.purchasable ? t('可购买，需人工安装', 'Eligible to buy. Manual installation', '購入可、手動インストール') :
              t('尚未开放购买或已有权益', 'Purchase unavailable or already owned', '購入不可または権利取得済み')));
          if (rights.entitlement_ref) info.push(el('dt', {}, t('已持有', 'Owned', '取得済み')), el('dd', {},
            link('/account/assets/?kind=entitlements', t('查看技能权益', 'View license', '利用権を確認'))));
          if (v.version && v.version.trim() !== rights.version) {
            answer.replaceChildren(notice(t('所选版本与在售版本不同，请重新核实。', 'Requested version differs. Check it again.',
              '指定バージョンと販売中の版が異なります。再確認してください。'), contact()));
            return;
          }
        }
        const action = () => PcUI.flowAction?.({ ctx, flow, v, input, selected, decision }) || contact();
        answer.replaceChildren(el('dl', { class: 'pc-spec' }, info), PcUI.result(decision, flow, selected.public_id, action));
      } catch (err) { if (id === revision && at === Pc.epoch) answer.replaceChildren(problem(err, () => form.requestSubmit())); }
    };
    changed();
    if (validRef(desired)) {
      product.add(new Option(unknown, desired, false, true));
      chooseProduct();
    }
    loadProducts();
  }
  bind(display);
})();
