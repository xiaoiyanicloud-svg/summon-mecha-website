/* Render consent and candidate interactions while keeping every consultation local. */
function installFixture() {
  const real = window.fetch.bind(window);
  window.modelTestCalls = [];
  window.fetch = async function (url, init) {
    if (url === '/api/settings') {
      const response = await real(url, init);
      const data = await response.json();
      data.capabilities.advisor = { consentVersion: 'advisor-extraction-v1' };
      return new Response(JSON.stringify(data), { status: response.status });
    }
    if (url !== '/api/advisor/turn') return real(url, init);
    const body = JSON.parse(init.body);
    window.modelTestCalls.push(body);
    const response = await real(url, { ...init, body: JSON.stringify({ ...body, remoteAllowed: false }) });
    if (!body.remoteAllowed || !response.ok) return response;
    const data = await response.json();
    data.mode = 'assisted';
    const proposed = { field: 'city', evidence: 'Seattle', value: 'Seattle' };
    if (data.confirmed.city) data.conflicts.push({
      field: 'city', evidence: 'Seattle', confirmed: data.confirmed.city, proposed: 'Seattle',
    });
    else data.proposed.push(proposed);
    return new Response(JSON.stringify(data), { status: response.status });
  };
}

async function consentJourney(lang) {
  const q = selector => document.querySelector(selector);
  async function until(fn, message) {
    for (let i = 0; i < 100; i++) {
      if (fn()) return;
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    throw Error(message);
  }
  function requireThat(ok, message) { if (!ok) throw Error(message); }
  const calls = window.modelTestCalls;
  const model = () => q('#advisorModelConsent');
  const proposal = action => q('[data-model-candidate="' + action + '"]');
  await until(model, '缺增强选择控件');
  requireThat(window.I18N.lang === lang && !model().checked, '增强不能默认勾选');
  const copy = model().closest('label').textContent.trim();
  requireThat(copy === window.I18N.t('advisor.modelConsent') && copy !== 'advisor.modelConsent', '三语条款不正确');
  async function ask(text) {
    const before = calls.length;
    const input = q('#summonInput');
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('#summonBtn').click();
    await until(() => calls.length > before && !q('#summonBtn').disabled && q('#advisorReviewConfirm'), '未显示有效结果');
    return calls.at(-1);
  }
  const original = { zh: 'Seattle 展会', en: 'Seattle booth', ja: 'Seattle 展示会' }[lang];
  requireThat((await ask(original)).remoteAllowed === false && !proposal('accept'), '默认咨询不应出现增强结果');
  model().click();
  const allowed = await ask(original);
  requireThat(allowed.remoteAllowed === true && allowed.consentVersion === 'advisor-extraction-v1',
    '勾选后没有携带当前选择版本');
  requireThat(!q('.result__grid').textContent.includes('Seattle') && proposal('reject'), '候选被提前确认');
  proposal('reject').click();
  requireThat(!proposal('accept') && !q('.result__grid').textContent.includes('Seattle'), '拒绝后不应合并候选');

  const city = { zh: '芝加哥展会 Seattle', en: 'Chicago booth Seattle', ja: 'シカゴの展示会 Seattle' }[lang];
  await ask(city);
  requireThat(q('.result__grid').textContent.includes('Chicago') && proposal('accept'), '既有城市被模型覆盖');
  proposal('accept').click();
  await until(() => q('.result__grid').textContent.includes('Seattle') && !proposal('accept'), '接受后未更新城市');
  requireThat(calls.at(-1).remoteAllowed === false && calls.at(-1).answer.value === 'Seattle', '确认动作本身不得外发');
  model().click();
  const withdrawn = await ask(original);
  requireThat(withdrawn.remoteAllowed === false && !withdrawn.consentVersion, '撤销后仍携带授权');
  return '默认关闭、显式选择、候选拒绝、冲突确认与撤销';
}

export async function checkModelConsent({ send, check, base }) {
  const script = await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + installFixture.toString() + ')()' });
  try {
    for (const [lang, route] of [['zh', '/'], ['en', '/en/'], ['ja', '/ja/']]) {
      await send('Emulation.setDeviceMetricsOverride', { width: lang === 'zh' ? 1280 : 390,
        height: 850, deviceScaleFactor: 1, mobile: lang !== 'zh' });
      await send('Page.navigate', { url: base + route + '?model-browser=1' });
      await new Promise(resolve => setTimeout(resolve, 900));
      const result = await send('Runtime.evaluate', {
        expression: '(' + consentJourney.toString() + ')(' + JSON.stringify(lang) + ')',
        awaitPromise: true, returnByValue: true,
      });
      check('三语增强选择 ' + lang, typeof result.result?.result?.value === 'string',
        result.result?.exceptionDetails?.exception?.description || result.result?.result?.value);
    }
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.result.identifier });
  }
  await send('Page.navigate', { url: base + '/admin' });
  await new Promise(resolve => setTimeout(resolve, 1200));
  const diagnostics = await send('Runtime.evaluate', {
    expression: `(async () => {
      const q = selector => document.querySelector(selector);
      const wait = async fn => {
        for (let i = 0; i < 100; i++) {
          if (fn()) return true;
          await new Promise(resolve => setTimeout(resolve, 45));
        }
        return false;
      };
      q('[data-tab="rules"]').click();
      if (!await wait(() => q('[data-asub="agent"]'))) throw Error('缺小召工作台');
      q('[data-asub="agent"]').click();
      if (q('#advRemote').checked) throw Error('后台自检默认打开远程');
      q('#advInput').value = 'Synthetic Seattle trade show';
      q('#advSend').click();
      if (!await wait(() => q('#advOut').innerText.includes('模型未配置'))) throw Error('未标明没有真实模型联调');
      const text = q('#advOut').innerText;
      if (!text.includes('调用：0') || !text.includes('知识版') || !text.includes('目录版') ||
          !text.includes('待确认') || text.includes('Synthetic Seattle trade show')) throw Error('自检显示不完整或泄露原话');
      return '离线、未配置、零模型调用和版本信息可辨认';
    })()`, awaitPromise: true, returnByValue: true,
  });
  check('后台模型诊断', typeof diagnostics.result?.result?.value === 'string',
    diagnostics.result?.exceptionDetails?.exception?.description || diagnostics.result?.result?.value);
}
