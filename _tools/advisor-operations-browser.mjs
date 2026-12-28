/* Chrome journey against the browser gate's isolated server and empty catalog. */
async function operationsJourney(full) {
  const q = selector => document.querySelector(selector);
  async function until(fn, message) {
    for (let attempt = 0; attempt < 140; attempt++) {
      if (fn()) return;
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    throw Error(message);
  }
  function requireThat(ok, message) { if (!ok) throw Error(message); }
  async function clickReady(selector) {
    await until(() => {
      const target = q(selector);
      if (!target) return false;
      target.click();
      return true;
    }, '未出现可用控件 ' + selector);
  }
  const get = async url => {
    const r = await fetch(url);
    if (!r.ok) throw Error(url + ' ' + r.status);
    return r.json();
  };
  const kPath = '/api/admin/advisor/knowledge';
  const productId = 'SM-SCRUBBER-TEST';
  const alternate = 'SM-SCRUBBER-ALT';
  const expires = new Date(Date.now() + 60 * 86400000).toISOString();
  const date = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const info = () => q('[data-ev-feedback]')?.textContent || '';
  const verified = async (extra = {}) => {
    const facts = { model: productId, firmware: '1.2', sdkAccess: 'yes', hardwareTest: 'available',
      taskGoal: 'clean-floor', city: 'Chicago', state: 'IL', country: 'US', ownership: 'rent',
      quantity: 2, durationDays: 3, rawDate: date(7), ...extra };
    const r = await fetch('/api/advisor/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ v: 1, lang: 'en', flow: 'cleaning', market: 'US', facts }) });
    requireThat(r.ok, '公开咨询失败 ' + r.status);
    const data = await r.json();
    requireThat(!/PRIVATE-OPS|\"trace\"|providerContact/.test(JSON.stringify(data)), '公开咨询泄露内部证据');
    return data;
  };
  const field = key => q('[data-ev-field="' + key + '"]');
  const scene = key => q('[data-scene-field="' + key + '"]');
  const act = key => q('[data-ev-action="' + key + '"]');
  function edit(values, lookup = field) {
    for (const [key, value] of Object.entries(values)) {
      const element = lookup(key);
      requireThat(element, '缺编辑字段 ' + key);
      if (element.type === 'checkbox') element.checked = value;
      else element.value = String(value);
    }
  }
  const selectRow = id => {
    q('[data-ev-select]').value = id;
    q('[data-ev-select]').dispatchEvent(new Event('change'));
  };
  async function save(action, expected = '在线证据已更新。') {
    act(action).click();
    await until(() => info() === expected, action + ' 未完成，当前反馈 ' + info());
  }
  async function group(key) {
    await until(() => q('[data-ev-group]'), '证据编辑器未加载');
    const choice = q('[data-ev-group]');
    choice.value = key;
    choice.dispatchEvent(new Event('change'));
  }
  async function openEvidence() {
    q('#advEvidenceLoad').click();
    await until(() => q('[data-ev-group]'), '证据编辑器未加载');
  }
  async function makeModel(id, label, publishProfile = false) {
    q('#madd').click();
    q('[data-mf="id"]').value = id;
    q('[data-mf="sku"]').value = id + '-SKU';
    q('[data-mf="scenarios"]').value = 'cleaning, 清洁, 清掃';
    const translated = { zh: label + ' 中文', en: label + ' English', ja: label + ' 日本語' };
    for (const lang of ['zh', 'en', 'ja']) {
      q('[data-mf="i18n"][data-f="name"][data-lg="' + lang + '"]').value = translated[lang];
      q('[data-mf="i18n"][data-f="scene"][data-lg="' + lang + '"]').value = 'Fixture ' + lang;
    }
    if (publishProfile) {
      const profile = key => q('[data-commercial="' + key + '"]');
      profile('enabled').checked = true;
      profile('spuId').value = 'SM-CLEANING-FAMILY';
      profile('model').value = id + '-Model';
      profile('brand').value = 'Fixture Brand';
      profile('supplier').value = 'PRIVATE-OPS-SUPPLIER';
      profile('images').value = '/assets/img/eco-service.webp';
      profile('documents').value = 'https://example.test/manual.pdf';
      profile('rent').checked = true;
      profile('buy').checked = true;
      const classifications = { zh: '清洁 / 洗地', en: 'Cleaning / Floor scrubbers', ja: '清掃 / 床洗浄' };
      for (const lang of ['zh', 'en', 'ja']) {
        profile('categories-' + lang).value = classifications[lang];
        profile('specification-' + lang).value = 'Trial specification ' + lang;
        profile('rentTerms-' + lang).value = 'Rental review ' + lang;
        profile('buyTerms-' + lang).value = 'Purchase review ' + lang;
      }
    }
    q('#msave').click();
    await until(() => q('#tab-products')?.innerText.includes(translated.zh) && /已保存/.test(q('#toast')?.textContent || ''), '新机型没有保存');
    const refs = (await get(kPath)).references.products;
    requireThat(refs.find(p => p.id === id)?.name.ja === translated.ja, '三语机型未进入生效目录');
  }
  async function recordScene(candidates) {
    q('#advKnowledgeLoad').click();
    await until(() => scene('id'), '场景编辑器未加载');
    const root = q('#advKnowledge');
    await until(() => root.querySelector('[data-scene-field="candidate"]'), '设备候选未加载');
    if (candidates.length) {
      scene('pick').value = 'ops-cleaning-study';
      scene('pick').dispatchEvent(new Event('change'));
    }
    edit({ id: 'ops-cleaning-study', flow: 'cleaning', cardId: 'cleaning',
      tasks: 'clean-floor', questions: 'venueArea' }, scene);
    Array.from(scene('candidate').options).forEach(option => { option.selected = candidates.includes(option.value); });
    for (const lang of ['zh', 'en', 'ja']) {
      edit({ ['goal-' + lang]: 'Trial cleaning ' + lang, ['steps-' + lang]: 'Inspect and trial ' + lang,
        ['acceptance-' + lang]: 'Check trial area ' + lang }, scene);
    }
    q('[data-scene-action="publish"]').click();
    await until(() => (q('[data-scene-feedback]')?.textContent || '') === '在线场景已更新。', '场景未发布');
  }

  const nativeConfirm = window.confirm;
  window.confirm = () => true;
  try {
    q('[data-tab="products"]').click();
    await until(() => q('#madd'), '机型目录未出现');
    requireThat((await get(kPath)).references.products.length === 0, '运营测试需从空目录开始');
    q('[data-prsub="kb"]').click();
    q('#openEvidenceWorkspace').click();
    await until(() => q('[data-ev-group]'), '机型页没有跳到证据工作台');
    if (full) {
      await recordScene([]);
      const initial = await verified({ model: undefined });
      requireThat(initial.draft.options.length === 0 && initial.draft.steps[0] === 'Inspect and trial en',
        '只有场景时应有步骤但无候选');
    }
    q('[data-tab="products"]').click();
    await clickReady('[data-prsub="models"]');
    await until(() => q('#madd'), '返回自建机型失败');
    await makeModel(productId, 'Ops scrubber', full);
    await clickReady('[data-prsub="kb"]');
    await clickReady('#openEvidenceWorkspace');
    await until(() => field('productId'), '新设备没有进入证据表单');
    if (full) {
      await recordScene([productId]);
      requireThat((await verified({ model: undefined })).draft.options[0]?.id === productId, '场景关联后没有候选');
      const contrast = await (await fetch('/api/advisor/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ v: 1, lang: 'en', flow: 'events', facts: { ownership: 'rent' } }) })).json();
      requireThat(contrast.draft.options.length === 0, '清洁设备串入展会');
      q('[data-tab="products"]').click();
      await clickReady('[data-prsub="models"]');
      await until(() => q('#madd'), '机型表单未就绪');
      await makeModel(alternate, 'Ops alternate', true);
      await clickReady('[data-prsub="kb"]');
      await clickReady('#openEvidenceWorkspace');
      await until(() => field('productId'), '第二台机型未进入资料界面');
      await recordScene([productId, alternate]);
      requireThat((await verified({ model: undefined })).draft.options.length === 2, '两台上架候选不完整');
      const publicCatalog = await get('/api/content/catalog');
      requireThat(publicCatalog.items.length === 2 && !JSON.stringify(publicCatalog).includes('PRIVATE-OPS') &&
        publicCatalog.items.some(p => p.spuId === 'SM-CLEANING-FAMILY' && p.categories.en.length === 2),
        '公开商品投影不一致或泄露供方');
    }
    const common = { productId, task: 'clean-floor', evidence: 'PRIVATE-OPS-SOURCE', validUntil: expires };
    const skill = { ...common, id: 'ops-skill', model: productId, firmwareMin: '1.0', firmwareMax: '1.9',
      verifiedBy: 'PRIVATE-OPS-REVIEWER', testEnvironment: 'Lab', interfaceAuthorized: true };
    await openEvidence();
    await group('skills');
    edit({ ...skill, validUntil: 'invalid' });
    act('publish').click();
    await until(() => field('validUntil')?.getAttribute('aria-invalid') === 'true', '无效日期未定位到字段')
      .catch(error => { throw Error(error.message + ' · ' + info()); });
    requireThat(document.activeElement === field('validUntil'), '无效字段无键盘焦点');
    edit(skill);
    await save('draft', '草稿已保存。');
    requireThat(!(await verified()).verification.skillVerified, '草稿技能提前生效');
    selectRow(skill.id);
    await save('publish');
    requireThat((await verified()).verification.skillVerified, '发布后技能未核验');
    const region = { providerId: 'ops-provider', city: 'Chicago', state: 'IL', country: 'US', market: 'US', timeZone: 'America/Chicago' };
    const coverage = { ...common, ...region, id: 'ops-coverage', providerName: 'PRIVATE-OPS-PROVIDER', serviceMode: 'onsite' };
    await group('coverage');
    edit(coverage);
    await save('publish');
    requireThat((await verified()).verification.coverageVerified, '发布后覆盖未核验');
    if (full) {
      const rate = { ...common, ...region, id: 'ops-rate', currency: 'USD', label: 'Equipment fee', scope: 'Device only',
        flow: 'cleaning', amountMinor: 50000, unit: 'unit_day', taxIncluded: false };
      const malformed = [rate, { ...rate, id: 'ops-rate-2' }, { ...rate, id: 'ops-rate-3', currency: 'XYZ' }];
      const correct = malformed.map(value => ({ ...value, currency: 'USD' }));
      await group('rates');
      const before = (await get(kPath)).knowledge.version;
      q('[data-ev-batch]').value = JSON.stringify(malformed);
      act('preview').click();
      await until(() => q('[data-ev-batch]').getAttribute('aria-invalid') === 'true', '错币种未定位到批量输入');
      requireThat((await get(kPath)).knowledge.version === before, '失败预演写盘');
      q('[data-ev-batch]').value = JSON.stringify(correct);
      await save('preview', '3 条资料通过预演。');
      requireThat((await get(kPath)).knowledge.version === before, '通过预演写盘');
      await save('batch', '草稿已保存。');
      requireThat((await verified()).draft.referenceEstimate === null, '未发布费率提前生效');
      selectRow(rate.id);
      requireThat(field('amountMinor').value === '50000' && field('unit').value === 'unit_day', '重载费率单位变化');
      await save('publish');
      requireThat((await verified()).draft.referenceEstimate?.amountMinor === 300000, '单价乘台数天数不一致');
      await group('schedules');
      const schedule = { ...common, ...region, id: 'ops-schedule', resourceId: 'ops-resource', availableUnits: 2,
        startsOn: date(7), endsBefore: date(10), checkedAt: new Date(Date.now() - 3600000).toISOString(), verified: true };
      edit(schedule);
      await save('publish');
      requireThat((await verified()).verification.scheduleVerified && !(await verified({ durationDays: 4 })).verification.scheduleVerified,
        '档期未按时区和完整天数判断');
      selectRow(schedule.id);
      await save('revoke');
      requireThat(!(await verified()).verification.scheduleVerified, '档期撤回后仍核验');
      await group('rates');
      selectRow(rate.id);
      await save('revoke');
      requireThat((await verified()).draft.referenceEstimate === null, '费率撤回后仍报价');
    }
    await group('skills');
    selectRow(skill.id);
    await save('revoke');
    requireThat(!(await verified()).verification.skillVerified && (await verified()).verification.coverageVerified,
      '撤回技能应只影响技能证据');
    await group('coverage');
    selectRow(coverage.id);
    await save('revoke');
    requireThat(!(await verified()).verification.coverageVerified, '撤回覆盖后仍核验现场能力');
    return full ? '空目录→机型→场景→技能、覆盖、费率、整段档期→撤回，全程走后台表单'
      : '商品页入口、字段定位、技能和覆盖各自发布及撤回、公开数据隔离';
  } finally { window.confirm = nativeConfirm; }
}

async function publicCatalogJourney(lang) {
  const selector = '[data-catalog-id="SM-SCRUBBER-TEST"]';
  let card;
  for (let i = 0; i < 120; i++) {
    card = document.querySelector(selector);
    if (card) break;
    await new Promise(resolve => setTimeout(resolve, 45));
  }
  if (!card) throw Error('首页没有上架商品');
  const titles = { zh: 'Ops scrubber 中文', en: 'Ops scrubber English', ja: 'Ops scrubber 日本語' };
  const categories = { zh: '清洁 / 洗地', en: 'Cleaning / Floor scrubbers', ja: '清掃 / 床洗浄' };
  const image = card.querySelector('img');
  card.scrollIntoView({ block: 'center', behavior: 'instant' });
  for (let i = 0; i < 80 && !image?.complete; i++) await new Promise(resolve => setTimeout(resolve, 35));
  if (card.querySelector('h3')?.textContent !== titles[lang] ||
      card.querySelector('a')?.href !== 'https://example.test/manual.pdf' ||
      !image?.naturalWidth || !image.src.endsWith('/assets/img/eco-service.webp') ||
      !card.textContent.includes(categories[lang]) || !card.textContent.includes('Fixture Brand') ||
      !card.textContent.includes('SM-SCRUBBER-TEST-Model') ||
      !card.textContent.includes('Trial specification ' + lang) ||
      !card.textContent.includes('Rental review ' + lang) || !card.textContent.includes('Purchase review ' + lang) ||
      card.textContent.includes('PRIVATE-OPS')) throw Error('商品详情、三语或租购字段不正确');
  if (lang === 'en') {
    const real = window.fetch.bind(window);
    let payload, receipt;
    window.fetch = async (url, init) => {
      if (url === '/api/advisor/turn') payload = JSON.parse(init.body);
      const response = await real(url, init);
      if (url === '/api/contact' && response.status === 202) receipt = await response.clone().json();
      return response;
    };
    const q = selector => document.querySelector(selector);
    const projectIds = [];
    for (const mode of ['rent', 'buy']) {
      receipt = null;
      q(selector + ' [data-flow="' + mode + '"]').click();
      const input = q('#summonInput');
      input.value = 'Chicago field trial';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      q('#summonBtn').click();
      const option = () => q('#advisorBox input[value="SM-SCRUBBER-TEST"]');
      for (let i = 0; i < 120 && !option(); i++) await new Promise(resolve => setTimeout(resolve, 45));
      if (payload?.facts.model !== 'SM-SCRUBBER-TEST' || payload?.facts.ownership !== mode || !option()) {
        throw Error('小召未收到实际商品编号及租购方式 ' + mode);
      }
      option().click();
      q('#advisorReviewConfirm').click();
      q('.advisor-btn--primary').click();
      const form = q('#contactForm');
      form.elements.name.value = 'Catalog fixture';
      form.elements.email.value = 'catalog-project@example.test';
      await new Promise(resolve => setTimeout(resolve, 2700));
      form.requestSubmit();
      for (let i = 0; i < 120 && (!receipt || !q('#modal').hidden); i++) await new Promise(resolve => setTimeout(resolve, 45));
      if (receipt?.projectVersion !== 1 || !receipt.id) throw Error('商品询盘未成功 ' + mode);
      const leads = await (await real('/api/admin/leads?filter=project&q=' + encodeURIComponent(receipt.id))).json();
      const lead = leads.leads?.find(row => row.id === receipt.id);
      if (!lead || lead.spam || lead.project.facts.model !== 'SM-SCRUBBER-TEST' ||
          lead.project.facts.ownership !== mode || lead.project.selectedIds[0] !== 'SM-SCRUBBER-TEST' ||
          !lead.serverSnapshot.optionIds.includes('SM-SCRUBBER-TEST')) {
        throw Error('前台商品选型与后台项目记录不一致 ' + mode + ' ' + JSON.stringify({
          found: !!lead, spam: lead?.spam, model: lead?.project?.facts?.model,
          ownership: lead?.project?.facts?.ownership, selected: lead?.project?.selectedIds,
          resolved: lead?.serverSnapshot?.optionIds, error: leads.error,
        }));
      }
      projectIds.push(receipt.id);
    }
    if (projectIds[0] === projectIds[1]) throw Error('同邮箱的租赁和采购项目被合并');
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) throw Error('手机端商品卡产生横向溢出');
  return '名称、图片加载、资料、品牌、型号、分类和租售一致' + (lang === 'en' ? '，两个独立租购询盘与后台一致' : '');
}

async function productLifecycleJourney() {
  const q = selector => document.querySelector(selector);
  async function until(fn, message) {
    for (let i = 0; i < 120; i++) {
      if (await fn()) return;
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    throw Error(message);
  }
  const active = async () => (await (await fetch('/api/content/catalog')).json()).items;
  function filter(key, value) {
    const input = q('[data-model-filter="' + key + '"]');
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }
  function shown() { return Array.from(document.querySelectorAll('[data-model-row]:not([hidden]):not(.detail-row)')); }
  function getRow(id) { return shown().find(row => row.querySelector('code')?.textContent === id); }
  const main = 'SM-SCRUBBER-TEST';
  const other = 'SM-SCRUBBER-ALT';
  q('[data-tab="products"]').click();
  await until(() => q('[data-model-filter="text"]'), '缺商品搜索');
  filter('text', 'SM-SCRUBBER-TEST-SKU');
  filter('category', '洗地');
  filter('mode', 'rent');
  if (shown().length !== 1 || !getRow(main)) throw Error('SKU、分类和租售联合筛选失败');
  getRow(main).querySelector('[data-mact="edit"]').click();
  q('[data-commercial="brand"]').value = 'Edited Brand';
  q('#msave').click();
  await until(async () => (await active()).some(p => p.id === main && p.brand === 'Edited Brand'), '品牌修改未生效');
  await until(() => getRow(main)?.querySelector('[data-mact="vis"]'), '商品编辑后列表未刷新');
  getRow(main).querySelector('[data-mact="vis"]').click();
  q('#msave').click();
  await until(async () => !(await active()).some(p => p.id === main), '下架后仍公开');
  await until(() => q('[data-model-filter="state"]'), '下架后列表未刷新');
  filter('state', 'hidden');
  if (shown().length !== 1 || !getRow(main)) throw Error('下架筛选失败');
  const result = await fetch('/api/advisor/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ v: 1, flow: 'cleaning', lang: 'en', facts: { city: 'Chicago', ownership: 'rent' } }) });
  const plan = await result.json();
  if (plan.draft.options.length !== 1 || plan.draft.options[0].id !== other) throw Error('已下架机型仍被小召选中');
  getRow(main).querySelector('[data-mact="vis"]').click();
  q('#msave').click();
  await until(async () => (await active()).some(p => p.id === main && p.brand === 'Edited Brand'), '重新上架未恢复官网目录');
  const restored = await (await fetch('/api/advisor/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ v: 1, flow: 'cleaning', lang: 'en', facts: { city: 'Chicago', ownership: 'rent' } }) })).json();
  if (!restored.draft.options.some(option => option.id === main)) throw Error('重新上架未恢复小召选型');
  await until(() => q('[data-model-filter="state"]'), '上架后列表未刷新');
  filter('state', 'all');
  filter('text', 'SM-SCRUBBER-ALT-SKU');
  const confirm = window.confirm;
  window.confirm = () => true;
  try {
    getRow(other).querySelector('[data-mact="del"]').click();
    q('#msave').click();
    await until(() => q('#merr').textContent.includes('在线资料'), '删除有引用机型时缺少保护');
    if (!(await active()).some(p => p.id === other)) throw Error('关联保护后机型仍被删除');
    const kPath = '/api/admin/advisor/knowledge';
    const kb = await (await fetch(kPath)).json();
    const sceneId = 'ops-cleaning-study';
    const saved = await fetch(kPath, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedVersion: kb.knowledge.version, sceneId, publish: true, knowledge: { ...kb.knowledge,
        scenes: kb.knowledge.scenes.map(row => row.id === sceneId ? { ...row, status: 'revoked' } : row) } }) });
    if (!saved.ok) throw Error('撤回场景失败');
    q('#msave').click();
    await until(async () => !(await active()).some(p => p.id === other), '撤回关联后不能删除');
    const again = await (await fetch('/api/admin/products')).json();
    if (again.localProducts.some(p => p.id === other)) throw Error('删除未持久化');
  } finally { window.confirm = confirm; }
  return '筛选、编辑、下架与重新上架、关联删除保护和解除后删除均通过';
}

export async function checkOperations({ send, check, full, base }) {
  const r = await send('Runtime.evaluate', {
    expression: '(' + operationsJourney.toString() + ')(' + full + ')',
    awaitPromise: true, returnByValue: true,
  });
  const detail = r.result?.result?.value;
  check('运营后台证据验收', typeof detail === 'string' && !r.result?.exceptionDetails,
    r.result?.exceptionDetails?.exception?.description || detail);
  if (full && typeof detail === 'string') {
    for (const [lang, route] of [['zh', '/'], ['en', '/en/'], ['ja', '/ja/']]) {
      await send('Emulation.setDeviceMetricsOverride', { width: lang === 'zh' ? 1280 : 390,
        height: 840, deviceScaleFactor: 1, mobile: lang !== 'zh' });
      await send('Page.navigate', { url: base + route + '?catalog-journey=1' });
      await new Promise(resolve => setTimeout(resolve, 1000));
      const result = await send('Runtime.evaluate', {
        expression: '(' + publicCatalogJourney.toString() + ')(' + JSON.stringify(lang) + ')',
        awaitPromise: true, returnByValue: true,
      });
      check('真实目录前台 ' + lang, typeof result.result?.result?.value === 'string',
        result.result?.exceptionDetails?.exception?.description || result.result?.result?.value);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 840, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: base + '/admin' });
    await new Promise(resolve => setTimeout(resolve, 1300));
    const result = await send('Runtime.evaluate', {
      expression: '(' + productLifecycleJourney.toString() + ')()',
      awaitPromise: true, returnByValue: true,
    });
    check('商品维护与小召即时联动', typeof result.result?.result?.value === 'string',
      result.result?.exceptionDetails?.exception?.description || result.result?.result?.value);
  }
}
