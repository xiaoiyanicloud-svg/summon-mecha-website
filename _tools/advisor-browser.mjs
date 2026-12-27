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

export async function checkAdvisor({ send, check, base, root }) {
  for (const [lang, width, route] of [
    ['zh', 1366, '/'], ['en', 375, '/en/'], ['ja', 390, '/ja/'],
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
}
