/* 由 admin-browser 在同一个临时服务上运行。正常路径走真实 HTTP，故障只在当前标签页注入。 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';

async function journey(lang, offlineFile) {
  const q = s => document.querySelector(s);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (fn, desc, timeout = 4500) => {
    const start = Date.now();
    while (!fn()) {
      if (Date.now() - start > timeout) throw Error(desc);
      await wait(35);
    }
  };
  const ok = (test, msg) => { if (!test) throw Error(msg); };
  ok(window.I18N?.lang === lang, '页面语言与路径不符 ' + location.pathname);
  const input = q('#summonInput'), button = q('#summonBtn');
  const ask = text => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    button.click();
  };
  const ready = () => !button.disabled && !!q('.advisor-btn--primary');
  const failed = () => !button.disabled && !!q('#summonResult.is-unavailable');
  const realFetch = window.fetch.bind(window);
  const turns = [];
  let fault = '', oldRequest, legacy = 0;
  window.fetch = async (url, init) => {
    if (url === '/api/recommend') legacy++;
    if (url !== '/api/advisor/turn') return realFetch(url, init);
    const b = JSON.parse(init.body);
    turns.push(b);
    if (fault === 'late') return new Promise(resolve => { oldRequest = resolve; });
    if (fault === 'offline') throw Error('offline');
    if (fault === 'timeout') return new Promise(() => {});
    if (fault === 'json') return new Response('not JSON');
    if (fault) return new Response('{}', { status: Number(fault) });
    return realFetch(url, init);
  };
  try {
    const text = { zh: '纽约商场开业需要10台机器人，租3天', en: 'I own a G1. English narration only.', ja: '所有するG1に二言語案内を追加。' }[lang];
    ask(text);
    if (offlineFile) {
      await until(failed, '静态页无提示');
      ok(!turns.length && !legacy && q('#advisorBox a[href^="mailto:"]'), '静态页使用假方案或缺少联系渠道');
      return '静态页保留人工联系，0 请求';
    }
    await until(ready, '未生成初案');
    ok(turns.length === 1 && legacy === 0 && turns[0].remoteAllowed === false && turns[0].lang === lang, '首轮请求数、语言或模式错误');
    const grid = q('.result__grid').innerText;
    if (lang === 'zh') {
      ok(/10 台/.test(grid) && /3 天/.test(grid) && !/×2/.test(grid), '数量或周期冲突 ' + grid);
    } else {
      ok(/G1/.test(grid) && !/Robot rental \/ hardware|機材レンタル／購入/.test(q('#advisorBox').innerText), '自有设备被推租赁');
    }
    ok(document.documentElement.scrollWidth <= innerWidth + 1, '视口横向溢出');
    q('.advisor-btn--ghost').click();
    ok(q('#contactForm textarea').value.includes(text), '转人工丢原话');
    q('.modal__x').click();
    await wait(400);
    if (lang !== 'zh') return lang + ' · 自有 G1 不推租购，转人工成功';
    // 两个可见问题在同一帧作答，第二个回答必须带上前一个事实。
    q('.directory [data-flow="rent"]').click();
    ask('需要租赁机器人');
    await until(ready, '目录首问');
    const fields = document.querySelectorAll('.advisor-q .advisor-input');
    ok(fields.length === 2, '租赁首问不完整');
    fields[0].value = 'Chicago';
    fields[0].nextElementSibling.click();
    fields[0].nextElementSibling.click();
    fields[1].value = '2030-04-01';
    fields[1].nextElementSibling.click();
    await until(ready, '连续回答丢失');
    ok(turns.length === 4 && turns[3].facts.city === 'Chicago' && turns[3].revision === 2, '重复答复或未串行');
    ok(/Chicago/.test(q('.result__grid').innerText) && /2030-04-01/.test(q('.result__grid').innerText), '摘要没更新');
    fault = 'late';
    ask('纽约需要10台');
    const old = turns.at(-1);
    fault = '';
    ask('芝加哥租用6台');
    await until(ready, '改口后未恢复');
    const ref = q('#resultId').innerText;
    oldRequest(await realFetch('/api/advisor/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(old) }));
    await wait(120);
    ok(q('#resultId').innerText === ref && /6 台/.test(q('.result__grid').innerText), '旧结果覆盖新结果');
    fault = 'late';
    ask('纽约需要5台');
    const market = q('#projectMarket');
    market.value = 'US';
    market.dispatchEvent(new Event('change', { bubbles: true }));
    oldRequest(new Response('{}', { status: 500 }));
    await wait(80);
    ok(!q('#summonResult.is-shown') && !button.disabled, '切换地区后旧错误回填');
    for (const failure of ['offline', '429', '500', 'json', 'timeout']) {
      fault = failure;
      const start = Date.now();
      ask('上海租用2台');
      await until(failed, '失败路径未提示 ' + fault, 8750);
      ok(Date.now() - start < 8650 && input.value === '上海租用2台' &&
        !q('.result__grid').offsetWidth && !q('.advisor-btn--primary') && q('#advisorBox a[href^="mailto:"]'), '失败时显示假方案 ' + fault);
    }
    fault = '';
    const before = turns.length;
    q('#advisorBox button').click();
    await until(ready, '重试未成功');
    ok(legacy === 0 && turns.length === before + 1 && turns.at(-1).market === 'US', '重试次数或地区不正确');
    return '10 台 × 3 天、连续作答、改口、地区切换、离线/429/500/坏 JSON/超时及重试通过';
  } finally {
    window.fetch = realFetch;
  }
}

async function projectProtocolJourney(legacy) {
  const q = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, msg) => {
    for (let i = 0; i < 120; i++) { if (fn()) return; await wait(50); }
    throw Error(msg);
  };
  const ok = (test, msg) => { if (!test) throw Error(msg); };
  const input = q('#summonInput');
  input.value = '纽约需要租3台机器人，三天';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  q('#summonBtn').click();
  await until(() => q('.advisor-btn--primary'), '小召未返回方案');
  q('.advisor-btn--primary').click();
  ok(document.activeElement === q('#advisorReviewConfirm'), '未确认时应聚焦确认控件');
  q('#advisorReviewConfirm').click();
  q('.advisor-btn--primary').click();
  q('#contactForm [name="name"]').value = 'Project protocol';
  q('#contactForm [name="email"]').value = legacy ? 'legacy-protocol@example.test' : 'new-protocol@example.test';
  const submit = q('#contactForm button[type="submit"]');
  const summary = q('#contactForm textarea').value;
  const requests = [];
  const fetcher = window.fetch.bind(window);
  let stripReceipt = !legacy;
  window.fetch = async (url, init) => {
    if (url !== '/api/contact') return fetcher(url, init);
    requests.push(JSON.parse(init.body));
    if (stripReceipt) {
      stripReceipt = false;
      return new Response(JSON.stringify({ ok: true, id: 'ordinary' }), { status: 202 });
    }
    const r = await fetcher(url, init);
    window.projectTestReceipt = await r.clone().json();
    return r;
  };
  submit.click();
  if (legacy) {
    ok(requests.length === 0 && q('[data-project-fallback]'), '不支持时不得发送项目');
    q('[data-project-fallback]').click();
  } else {
    await until(() => !q('#formErr').hidden && /项目编号/.test(q('#formErr').textContent), '普通回执被当成项目成功');
  }
  ok(q('#contactForm textarea').value === summary, '原摘要丢失');
  submit.click();
  await until(() => window.projectTestReceipt?.ok, '未收到有效回执');
  if (legacy) {
    ok(requests.length === 1 && !requests[0].project, '主动切换后应使用普通联系');
  } else {
    ok(window.projectTestReceipt.projectVersion === 1 && requests.length === 2 &&
      requests[0].submissionId === requests[1].submissionId && !!requests[1].project,
    '新接口没有建项目或换了提交编号');
  }
  return legacy ? '不支持结构化项目时可主动改走普通联系' : '拒绝旧回执，接受新版项目回执';
}

async function projectRetryJourney(resume) {
  const q = s => document.querySelector(s);
  const wait = async (fn, msg) => {
    for (let i = 0; i < 120; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 50));
    }
    throw Error(msg);
  };
  const realFetch = window.fetch.bind(window);
  let sent = 0, outcome, status = 0;
  window.fetch = async (url, init) => {
    if (url !== '/api/contact') return realFetch(url, init);
    sent++;
    if (status) return new Response('{}', { status });
    const r = await realFetch(url, init);
    outcome = await r.clone().json();
    if (!resume) {
      sessionStorage.setItem('sm-test-project-id', outcome.id);
      throw Error('Connection lost after commit');
    }
    return r;
  };
  if (resume) {
    q('#smProjectRetry button').click();
    if (q('#contactForm [name="email"]').value !== 'lost-project@example.test') throw Error('恢复项目未恢复原草稿');
  } else {
    const input = q('#summonInput');
    input.value = '洛杉矶需要租3台机器人';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('#summonBtn').click();
    await wait(() => q('.advisor-btn--primary'), '没有方案');
    q('#advisorReviewConfirm').click();
    q('.advisor-btn--primary').click();
    q('#contactForm [name="name"]').value = 'Lost project';
    q('#contactForm [name="email"]').value = 'lost-project@example.test';
  }
  const submit = q('#contactForm button[type="submit"]');
  if (resume) {
    const keys = ['modal.projectBad', 'modal.projectConflict', 'modal.errTooLong', 'modal.projectRate', 'modal.fail'];
    for (const [i, code] of [400, 409, 413, 429, 500].entries()) {
      status = code;
      submit.click();
      await wait(() => !submit.disabled && !q('#formErr').hidden &&
        q('#formErr').textContent === window.I18N.t(keys[i]).replace('{email}', q('#formErr a')?.textContent || ''), '错误提示不正确 ' + code);
    }
    status = 0;
  }
  submit.click();
  submit.click();
  await wait(() => !!outcome && !submit.disabled, '项目请求未完成');
  if (!resume) {
    if (sent !== 1 || !outcome.projectVersion || !q('#smProjectRetry')) throw Error('落库后断线场景没有保留重试');
    return '首次写入，回包丢失';
  }
  if (sent !== 6 || outcome.id !== sessionStorage.getItem('sm-test-project-id') || !outcome.replayed || q('#smProjectRetry')) {
    throw Error('刷新后重试未复用原编号');
  }
  return '刷新后原编号重试，5 类失败可恢复';
}

async function secondProjectJourney() {
  const q = s => document.querySelector(s);
  const until = async (fn, msg) => {
    for (let i = 0; i < 100; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 50));
    }
    throw Error(msg);
  };
  const firstId = sessionStorage.getItem('sm-test-project-id');
  if (!firstId) throw Error('缺首单回执');
  q('.directory [data-flow="rent"]').click();
  const input = q('#summonInput');
  input.value = '芝加哥需要租赁10台机器人';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  q('#summonBtn').click();
  await until(() => q('.advisor-btn--primary'), '第二个城市的方案缺失');
  q('[data-edit-fact="quantity"]').click();
  const edit = q('.advisor-fact-edit [data-fact="quantity"]');
  if (!edit || edit.value !== '10') throw Error('已确认台数没有进入编辑');
  edit.value = '6';
  edit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await until(() => !q('#summonBtn').disabled && /6 台/.test(q('.result__grid').innerText), '编辑后未重算台数');
  q('#advisorReviewConfirm').click();
  q('.advisor-btn--primary').click();
  q('#contactForm [name="name"]').value = 'Lost project';
  q('#contactForm [name="email"]').value = 'lost-project@example.test';
  const real = window.fetch.bind(window);
  let result;
  window.fetch = async (url, init) => {
    const response = await real(url, init);
    if (url === '/api/contact') result = await response.clone().json();
    return response;
  };
  q('#contactForm button[type="submit"]').click();
  await until(() => result?.ok, '第二单未提交');
  await until(() => q('#toast').textContent.includes(result.id), '未显示项目编号');
  if (!result.id || result.id === firstId || result.replayed) throw Error('两单发生串单');
  const list = await (await real('/api/admin/leads?filter=project&q=lost-project@example.test')).json();
  if (list.total !== 2 || list.leads[0]?.project?.facts?.quantity !== 6 ||
      list.leads[1]?.project?.facts?.quantity !== 3) throw Error('后台项目记录不一致');
  sessionStorage.setItem('sm-test-second-project-id', result.id);
  return '同邮箱两城各一单，客户原话及台数独立';
}

async function projectDetailsJourney() {
  const q = s => document.querySelector(s);
  const id = sessionStorage.getItem('sm-test-second-project-id');
  q('[data-tab="leads"]').click();
  for (let i = 0; i < 100 && !q('[data-lead-expand="' + id + '"]'); i++) await new Promise(r => setTimeout(r, 50));
  q('[data-lead-expand="' + id + '"]').click();
  const text = document.getElementById('det-' + id)?.innerText;
  if (!text || !text.includes(id) || !text.includes('芝加哥需要租赁10台机器人') ||
      !text.includes('台数：6') || !text.includes('待核实') || !text.includes('advisor:rent:')) {
    throw Error('后台详情缺字段 ' + text);
  }
  sessionStorage.removeItem('sm-test-project-id');
  sessionStorage.removeItem('sm-test-second-project-id');
  return '编号、来源、原话、台数和待核实可见';
}

async function consultDraftJourney(step) {
  const q = s => document.querySelector(s);
  async function until(fn, msg) {
    for (let i = 0; i < 100; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 45));
    }
    throw Error(msg);
  }
  const input = q('#summonInput');
  function drafts() { return JSON.parse(sessionStorage.getItem('sm-advisor-drafts') || '[]'); }
  function button(id, action) { return q('[data-consult-id="' + id + '"] [data-consult-action="' + action + '"]'); }
  async function ask(text, city) {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('#summonBtn').click();
    await until(() => !q('#summonBtn').disabled && q('.result__grid').innerText.includes(city), '未生成' + city);
  }
  if (step === 'zh') {
    await ask('拉斯维加斯展位，两台，总预算八千美元', 'Las Vegas');
    const first = drafts()[0].id;
    q('[data-consult-action="new"]').click();
    if (input.value || !button(first, 'resume')) throw Error('另建项目带入旧信息或丢首场草稿');
    await ask('纽约展会，六台', 'New York');
    const second = drafts()[0].id;
    if (first === second || drafts().find(d => d.id === first)?.facts?.quantity !== 2 ||
        drafts().find(d => d.id === second)?.facts?.quantity !== 6) throw Error('两份草稿串单');
    sessionStorage.setItem('sm-test-draft-ids', JSON.stringify([first, second]));
    return '另建第二场时不复制首场条件';
  }
  const [first, second] = JSON.parse(sessionStorage.getItem('sm-test-draft-ids'));
  const realFetch = window.fetch.bind(window);
  let body;
  window.fetch = (url, init) => { if (url === '/api/advisor/turn') body = JSON.parse(init.body); return realFetch(url, init); };
  const target = step === 'en' ? first : second;
  await until(() => button(target, 'resume'), '草稿按钮缺失');
  button(target, 'resume').click();
  await until(() => body && !q('#summonBtn').disabled && q('#advisorReviewConfirm'), '未重新生成');
  const expectedCity = target === first ? 'Las Vegas' : 'New York';
  if (body.lang !== window.I18N.lang || body.utterance !== '' || body.facts.city !== expectedCity ||
      !q('.result__grid').innerText.includes(expectedCity) || document.documentElement.scrollWidth > innerWidth + 1) {
    throw Error('草稿恢复后未用当前语言重算或页面溢出');
  }
  if (target === first && body.facts.budget.amountMinor !== 800000) throw Error('预算结构丢失');
  if (step === 'reload') {
    button(second, 'clear').click();
    if (drafts().some(d => d.id === second)) throw Error('清除草稿仍残留');
    sessionStorage.removeItem('sm-test-draft-ids');
  }
  return '本地草稿按语言重新核验，城市、台数和预算保持';
}

async function businessProjectJourney(sample) {
  const q = s => document.querySelector(s);
  async function until(fn, msg) {
    for (let i = 0; i < 120; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 45));
    }
    throw Error(msg);
  }
  const input = q('#summonInput');
  let response, receipt;
  const real = window.fetch.bind(window);
  window.fetch = async (url, init) => {
    const r = await real(url, init);
    if (url === '/api/advisor/turn') response = await r.clone().json();
    if (url === '/api/contact') receipt = await r.clone().json();
    return r;
  };
  q('.directory [data-flow="' + sample.flow + '"]').click();
  input.value = sample.text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  q('#summonBtn').click();
  await until(() => response && q('#advisorReviewConfirm'), '咨询未返回可确认摘要');
  const { confirmed, mode, draft } = response;
  if (mode !== 'local' || confirmed[sample.field] !== sample.expected || draft.referenceEstimate) {
    throw Error('本地方案与合成样本不一致');
  }
  q('#advisorReviewConfirm').click();
  q('.advisor-btn--primary').click();
  q('#contactForm [name="name"]').value = 'Business test';
  q('#contactForm [name="email"]').value = 'c08-' + sample.flow + '@example.test';
  q('#contactForm button[type="submit"]').click();
  await until(() => receipt?.id, '项目无回执');
  const rows = await (await real('/api/admin/leads?filter=project&q=' + encodeURIComponent(receipt.id))).json();
  const saved = rows.leads?.[0];
  if (receipt.projectVersion !== 1 || rows.total !== 1 || saved.project.flow !== sample.flow ||
      !saved.project.original.includes(sample.text) || saved.project.facts[sample.field] !== sample.expected ||
      document.documentElement.scrollWidth > innerWidth + 1) throw Error('项目落盘、字段或移动端布局不一致');
  return '从方案确认到后台项目一致';
}

async function versionedPlanJourney() {
  const q = s => document.querySelector(s);
  async function until(fn, msg) {
    for (let i = 0; i < 120; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 45));
    }
    throw Error(msg);
  }
  const originalFetch = window.fetch.bind(window);
  const kPath = '/api/admin/advisor/knowledge';
  async function publish(update) {
    const original = await (await originalFetch(kPath)).json();
    const choices = original.references?.products?.slice(0, 2).map(p => p.id);
    if (choices?.length !== 2) throw Error('缺两款临时商品');
    const localized = value => ({ zh: value, en: value, ja: value });
    const scene = { id: 'selection-fixture', schema: 1, flow: 'cleaning', cardId: 'cleaning', status: 'published',
      goal: localized('Trial cleaning'), candidateIds: choices, questions: [], tasks: [],
      steps: localized([update ? 'Updated steps' : 'Original steps']), acceptance: localized(['Test first']),
      exclusions: localized([]), costItems: localized([]) };
    const payload = { expectedVersion: original.knowledge.version, publish: true, sceneId: scene.id,
      knowledge: { ...original.knowledge, scenes: original.knowledge.scenes.filter(x => x.id !== scene.id).concat(scene) } };
    const r = await originalFetch(kPath, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) throw Error('发布测试场景失败 ' + r.status);
    return choices[1];
  }
  const chosen = await publish(false);
  const input = q('#summonInput');
  q('.directory [data-flow="cleaning"]').click();
  input.value = '芝加哥希望租赁清洁机器人';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  q('#summonBtn').click();
  const radios = () => Array.from(document.querySelectorAll('input[name="advisor-plan-choice"]'));
  await until(() => radios().length === 3, '缺两套候选和人工选项');
  function choose() {
    radios().find(r => r.value === chosen).click();
    q('#advisorReviewConfirm').click();
    q('.advisor-btn--primary').click();
  }
  choose();
  q('#contactForm [name="name"]').value = 'Versioned selection';
  q('#contactForm [name="email"]').value = 'versioned-plan@example.test';
  await publish(true);
  q('#contactForm button[type="submit"]').click();
  await until(() => q('#formErr button'), '资料变化没有要求重新确认');
  const empty = await (await originalFetch('/api/admin/leads?filter=project&q=versioned-plan@example.test')).json();
  if (empty.total) throw Error('过期资料仍然写入');
  q('#formErr button').click();
  await until(() => radios().length === 3 && q('#advisorBox').innerText.includes('Updated steps'), '未复核最新方案');
  choose();
  if (q('#contactForm [name="email"]').value !== 'versioned-plan@example.test') throw Error('联系方式草稿丢失');
  q('#contactForm button[type="submit"]').click();
  await until(() => /LD-/.test(q('#toast').textContent), '没有新项目回执');
  const rows = await (await originalFetch('/api/admin/leads?filter=project&q=versioned-plan@example.test')).json();
  if (rows.total !== 1 || rows.leads[0].project.selectedIds[0] !== chosen ||
      rows.leads[0].serverSnapshot.optionIds[0] !== chosen) throw Error('选中的设备和快照不一致');
  return '两选一、拒绝旧版、复核后保留草稿与设备编号';
}

export async function checkAdvisor({ send, check, base, root }) {
  for (const [lang, width, route] of [
    ['zh', 1366, '/'], ['en', 320, '/en/'], ['ja', 390, '/ja/'],
    ['zh', 360, null], ['en', 360, null], ['ja', 360, null],
  ]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 830, deviceScaleFactor: 1, mobile: width < 700 });
    const url = route ? base + route : pathToFileURL(path.join(root, lang === 'zh' ? '' : lang, 'index.html')).href;
    await send('Page.navigate', { url });
    for (let n = 0; n < 60; n++) {
      await new Promise(r => setTimeout(r, 100));
      const loaded = await send('Runtime.evaluate', { expression: 'location.href === ' + JSON.stringify(url) + ' && document.readyState !== "loading" && !!window.I18N', returnByValue: true });
      if (loaded.result?.result?.value) break;
    }
    const r = await send('Runtime.evaluate', {
      expression: '(' + journey.toString() + ')(' + JSON.stringify(lang) + ',' + !route + ')',
      awaitPromise: true, returnByValue: true,
    });
    const message = r.result?.result?.value;
    check('小召 ' + lang + ' / ' + width, !r.result?.exceptionDetails && typeof message === 'string' && !!message,
      r.result?.exceptionDetails?.exception?.description || message || '页面未加载');
  }
  for (const legacy of [true, false]) {
    let script;
    if (legacy) {
      const result = await send('Page.addScriptToEvaluateOnNewDocument', {
        source: String.raw`const fetchOriginal = window.fetch.bind(window);
window.fetch = (url, init) => url === '/api/settings'
  ? Promise.resolve(new Response(JSON.stringify({ settings: {} })))
  : fetchOriginal(url, init);`,
      });
      script = result.result.identifier;
    }
    try {
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 920, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: base + '/?project-protocol=' + (legacy ? 'legacy' : 'v1') });
      await new Promise(r => setTimeout(r, 1400));
      const r = await send('Runtime.evaluate', { expression: '(' + projectProtocolJourney.toString() + ')(' + legacy + ')',
        awaitPromise: true, returnByValue: true });
      const detail = r.result?.result?.value;
      check('项目协议兼容 ' + (legacy ? '旧版' : '新版'), typeof detail === 'string' && !r.result?.exceptionDetails,
        r.result?.exceptionDetails?.exception?.description || detail);
    } finally {
      if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    }
  }
  for (const resume of [false, true]) {
    await send('Page.navigate', { url: base + '/?project-retry=' + (resume ? 'resume' : 'first') });
    await new Promise(r => setTimeout(r, 1200));
    const r = await send('Runtime.evaluate', { expression: '(' + projectRetryJourney.toString() + ')(' + resume + ')',
      awaitPromise: true, returnByValue: true });
    const detail = r.result?.result?.value;
    check('项目刷新重试 ' + (resume ? '恢复' : '首次'), typeof detail === 'string' && !r.result?.exceptionDetails,
      r.result?.exceptionDetails?.exception?.description || detail);
  }
  for (const [route, name, run] of [
    ['/?two-projects=1', '同一客户第二个独立项目', secondProjectJourney],
    ['/admin', '后台项目详情', projectDetailsJourney],
  ]) {
    await send('Page.navigate', { url: base + route });
    await new Promise(r => setTimeout(r, 1400));
    const r = await send('Runtime.evaluate', { expression: '(' + run.toString() + ')()', awaitPromise: true, returnByValue: true });
    const detail = r.result?.result?.value;
    check(name, typeof detail === 'string' && !r.result?.exceptionDetails,
      r.result?.exceptionDetails?.exception?.description || detail);
  }
  for (const [step, route] of [['zh', '/?draft-test=1'], ['en', '/en/'], ['ja', '/ja/'], ['reload', '/ja/?draft-reload=1']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: step === 'zh' ? 1280 : 320, height: 900,
      mobile: step !== 'zh', deviceScaleFactor: 1 });
    await send('Page.navigate', { url: base + route });
    await new Promise(r => setTimeout(r, 1200));
    const r = await send('Runtime.evaluate', { expression: '(' + consultDraftJourney.toString() + ')(' + JSON.stringify(step) + ')',
      awaitPromise: true, returnByValue: true });
    const detail = r.result?.result?.value;
    check('多城市草稿 ' + step, typeof detail === 'string' && !r.result?.exceptionDetails,
      r.result?.exceptionDetails?.exception?.description || detail);
  }
  const samples = [
    { route: '/', width: 1280, flow: 'events', text: '拉斯维加斯展会需要两台机器人，三天', field: 'quantity', expected: 2 },
    { route: '/en/', width: 320, flow: 'enterprise', text: 'Five-minute stage act at a Chicago launch.', field: 'actMinutes', expected: 5 },
    { route: '/ja/', width: 390, flow: 'skills', text: '所有するG1に二言語案内を追加。', field: 'model', expected: 'G1' },
    { route: '/en/', width: 375, flow: 'education', text: 'Fall class for 30, with two Go2s already owned.', field: 'attendees', expected: 30 },
    { route: '/', width: 360, flow: 'retail', text: '纽约商场开业需要10台机器人，租3天', field: 'quantity', expected: 10 },
  ];
  for (const sample of samples) {
    await send('Emulation.setDeviceMetricsOverride', { width: sample.width, height: 900,
      deviceScaleFactor: 1, mobile: sample.width < 700 });
    await send('Page.navigate', { url: base + sample.route + '?business=' + sample.flow });
    await new Promise(r => setTimeout(r, 1100));
    const r = await send('Runtime.evaluate', { expression: '(' + businessProjectJourney.toString() + ')(' + JSON.stringify(sample) + ')',
      awaitPromise: true, returnByValue: true });
    const detail = r.result?.result?.value;
    check('本地接单 ' + sample.flow + ' ' + sample.width, typeof detail === 'string' && !r.result?.exceptionDetails,
      r.result?.exceptionDetails?.exception?.description || detail);
  }
}

export async function checkVersionedPlans({ send, check, base }) {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: base + '/?versioned-plan=1' });
  await new Promise(r => setTimeout(r, 1200));
  const r = await send('Runtime.evaluate', { expression: '(' + versionedPlanJourney.toString() + ')()',
    awaitPromise: true, returnByValue: true });
  const detail = r.result?.result?.value;
  check('方案选型与变更确认', typeof detail === 'string' && !r.result?.exceptionDetails,
    r.result?.exceptionDetails?.exception?.description || detail);
}
