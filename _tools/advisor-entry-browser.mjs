const widths = [320, 390, 430, 768, 1024, 1366, 1440, 1920];
const routes = { zh: '/', en: '/en/', ja: '/ja/' };

function inspectLayout() {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const root = document.documentElement;
    const buttons = [...document.querySelectorAll('.directory [data-flow]')];
    const directoryVisible = buttons.length === 17 && buttons.every(b => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height >= 34 && r.left >= -1 && r.right <= innerWidth + 1 && b.textContent.trim();
    });
    resolve({ viewport: innerWidth, document: root.scrollWidth, directoryVisible, lang: window.I18N.lang });
  })));
}

async function directoryJourney() {
  const q = selector => document.querySelector(selector);
  const controls = [...document.querySelectorAll('.directory [data-flow]')];
  const devices = [...document.querySelectorAll('#robots [data-device]')];
  const expected = ['rent', 'buy', 'skills', 'develop', 'parts', 'support', 'events', 'enterprise', 'education',
    'cleaning', 'retail', 'warehouse', 'hospitality', 'restaurant', 'automation', 'healthcare', 'other'];
  if (controls.length !== 17 || !expected.every(flow => controls.some(control => control.dataset.flow === flow))) {
    throw new Error('17 类目录入口未齐全');
  }
  const fetchReal = window.fetch.bind(window), calls = [];
  window.fetch = async function (url, init) {
    const response = await fetchReal(url, init);
    if (url === '/api/advisor/turn') calls.push({ request: JSON.parse(init.body), response: await response.clone().json(), status: response.status });
    return response;
  };
  async function wait(fn, message) {
    for (let i = 0; i < 90; i++) {
      if (fn()) return;
      await new Promise(resolve => setTimeout(resolve, 35));
    }
    throw new Error(message);
  }
  async function invoke(control, text) {
    const size = calls.length;
    if (control) control.click();
    const input = q('#summonInput');
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('#summonBtn').click();
    await wait(() => calls.length === size + 1 && q('#advisorReviewConfirm') && !q('#summonBtn').disabled,
      '目录咨询未完成 ' + (control?.dataset.flow || 'free'));
    const turn = calls.at(-1);
    if (turn.status !== 200 || turn.response.mode !== 'local' || turn.request.remoteAllowed ||
        (control && (turn.request.flow !== control.dataset.flow || turn.response.flow !== control.dataset.flow)) ||
        turn.response.draft.referenceEstimate || turn.response.verification.scheduleVerified) {
      throw new Error('咨询路由或本地结果异常 ' + (control?.dataset.flow || 'free'));
    }
  }
  for (const control of controls) await invoke(control, 'Chicago project needs careful local evaluation.');
  for (const control of devices) await invoke(control, 'Chicago device request.');
  q('#serviceContext button').click();
  const long = 'Chicago booth needs a robot. ' + 'Technical evaluation. '.repeat(80);
  await invoke(null, long);
  if (calls.at(-1).request.original !== long.trim()) throw new Error('长文本咨询被截断');
  const compatible = await fetch('/api/recommend', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ need: 'Chicago robot', lang: 'en' }) });
  if (!compatible.ok || !(await compatible.json()).ref) throw new Error('旧推荐兼容接口不可用');
  window.f06Calls = calls;
  q('#summonInput').focus();
  q('#summonInput').value = 'Chicago keyboard consultation';
  q('#summonInput').dispatchEvent(new Event('input', { bubbles: true }));
  return { flows: controls.map(control => control.dataset.flow), devices: devices.map(control => control.dataset.device), turns: calls.length };
}

export async function checkAdvisorEntries({ send, check, base }) {
  async function evaluate(expression) {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.result?.exceptionDetails) throw new Error(response.result.exceptionDetails.exception?.description || '浏览器断言失败');
    return response.result?.result?.value;
  }
  async function until(expression) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 35));
    }
    throw new Error('页面未就绪 ' + expression.slice(0, 90));
  }
  async function open(lang) {
    await send('Page.navigate', { url: base + routes[lang] + '?market=US' });
    await until('window.I18N?.lang === ' + JSON.stringify(lang) + ' && !!document.querySelector("#summonBtn")');
  }
  const matrix = [];
  for (const lang of Object.keys(routes)) {
    await open(lang);
    for (const width of widths) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width <= 430 });
      const value = await evaluate('(' + inspectLayout.toString() + ')()');
      check('视口 ' + lang + ' / ' + width, value?.viewport === width && value.document <= width + 1 &&
        value.directoryVisible && value.lang === lang, JSON.stringify(value));
      matrix.push(lang + '/' + width);
    }
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 840, deviceScaleFactor: 1, mobile: true });
  await open('en');
  const result = await evaluate('(' + directoryJourney.toString() + ')()');
  check('17 个咨询入口及设备快捷按钮进入真实本地流程', result?.flows.length === 17 && result.devices.length > 0,
    JSON.stringify(result));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await until('window.f06Calls?.some(t => t.request.original === "Chicago keyboard consultation") && !!document.querySelector("#advisorReviewConfirm")');
  check('Chrome 手机视口实际键盘回车提交', true);
  await evaluate('document.querySelector("[data-lang-set=ja]").click(), true');
  await until('location.pathname === "/ja/" && window.I18N?.lang === "ja"');
  await evaluate('history.back(), true');
  await until('location.pathname === "/en/" && window.I18N?.lang === "en"');
  check('实际切语与返回恢复三语首页', true, matrix.length + ' 个视口组合');
}
