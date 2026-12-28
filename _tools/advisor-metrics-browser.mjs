import fs from 'node:fs';
import path from 'node:path';

function installSpy() {
  const real = window.fetch.bind(window);
  window.funnel = { events: [], requests: [], enabled: false, outage: false };
  window.fetch = async function (url, init) {
    const state = window.funnel;
    if (url === '/api/advisor/events') {
      const body = JSON.parse(init.body);
      state.events.push(body);
      if (state.outage) throw new TypeError('synthetic metrics outage');
    }
    const response = await real(url, init);
    if (url === '/api/settings') {
      state.enabled = (await response.clone().json()).capabilities?.consultationMetrics === true;
    }
    if (url === '/api/contact' && response.status === 202) {
      state.requests.push({ body: JSON.parse(init.body), session: init.headers['X-SM-Advisor-Session'],
        receipt: await response.clone().json() });
    }
    return response;
  };
}

async function browserJourney(step) {
  const q = selector => document.querySelector(selector);
  const later = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(fn, message) {
    for (let i = 0; i < 140; i++) {
      if (fn()) return;
      await later(45);
    }
    throw new Error(message);
  }
  const state = window.funnel;
  await until(() => state?.enabled && q('#solTrack article[data-card]'), '首页统计未启用');
  const card = q('#solTrack article[data-card]');
  const id = card.dataset.card;
  const impressions = () => state.events.filter(e => e.event === 'impression' && e.card === id);
  if (impressions().length) throw new Error('未滚入视口已记录曝光');
  card.scrollIntoView({ block: 'center', behavior: 'instant' });
  await until(() => impressions().length === 1, '可见卡片未记录曝光');
  window.scrollTo({ top: 0, behavior: 'instant' });
  await later(200);
  card.scrollIntoView({ block: 'center', behavior: 'instant' });
  await later(200);
  if (impressions().length !== 1) throw new Error('重复滚动重复记录');
  if (step === 'exposure') return { card: id, session: impressions()[0].session };

  async function consult(note, chooseCard) {
    if (chooseCard) card.querySelector('button').click();
    const input = q('#summonInput');
    input.value = note;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    q('#summonBtn').click();
    await until(() => q('#advisorReviewConfirm') && !q('#summonBtn').disabled, '有效初案未出现');
    q('.result__grid').scrollIntoView({ block: 'center', behavior: 'instant' });
    if (!state.outage) await until(() => state.events.some(e => e.event === 'draft'), '看到初案未记录');
    q('#advisorReviewConfirm').click();
    const delayedFrames = [];
    const frame = window.requestAnimationFrame;
    if (state.outage) window.requestAnimationFrame = callback => delayedFrames.push(callback);
    try { q('.advisor-btn--primary').click(); }
    finally { window.requestAnimationFrame = frame; }
    return delayedFrames;
  }

  async function submit(note) {
    const index = state.requests.length;
    const form = q('#contactForm');
    form.elements.name.value = 'Synthetic browser contact';
    form.elements.email.value = 'metrics-browser@example.test';
    form.elements.message.value = note;
    form.requestSubmit();
    await until(() => state.requests.length > index, '临时询盘未建单');
    return state.requests.at(-1);
  }

  await later(2650);
  await consult('Chicago exhibition PRIVATE-ORIGINAL-ALPHA', true);
  const first = await submit('PRIVATE-CONTACT-ALPHA');
  if (!first.body.project || !first.session) throw new Error('项目缺失匿名关联');
  await until(() => q('#modal').hidden && !q('#modal').classList.contains('is-open'), '首次询盘未关闭弹窗');

  state.outage = true;
  const delayedFrames = await consult('Tokyo launch PRIVATE-ORIGINAL-BETA', false);
  const second = await submit('PRIVATE-CONTACT-BETA');
  if (!second.body.project || first.receipt.id === second.receipt.id) throw new Error('统计掉线后独立项目未建单');
  await until(() => q('#modal').hidden && !q('#modal').classList.contains('is-open'), '第二次询盘未关闭弹窗');
  if (!delayedFrames.length) throw new Error('未模拟打开动画晚到');
  for (const frame of delayedFrames) frame(performance.now());
  if (!q('#modal').hidden || q('#modal').classList.contains('is-open')) throw new Error('晚到的打开动画恢复了已关闭的弹窗');
  state.outage = false;

  const directAction = q('[data-open-contact]');
  if (!directAction) throw new Error('找不到直接联系入口');
  directAction.click();
  const direct = await submit('Direct contact fixture');
  if (direct.body.project || direct.session) throw new Error('直接联系混入咨询关联');
  const payload = JSON.stringify(state.events);
  if (/PRIVATE|@example|contact|original|streetAddress/i.test(payload)) throw new Error('事件发出个人或咨询内容');
  const flow = state.events.filter(e => e.session === first.session).map(e => e.event);
  if (flow.join(',') !== 'start,draft,confirm') throw new Error('阶段序列异常 ' + flow.join(','));
  return { card: id, session: impressions()[0].session, first: first.receipt.id, second: second.receipt.id, direct: direct.receipt.id };
}

export async function checkAdvisorMetrics({ send, check, base, dataDir }) {
  await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 Chrome/141.0.0.0 Safari/537.36' });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + installSpy.toString() + ')()' });
  async function run(step) {
    await send('Page.navigate', { url: base + '/en/?market=US' });
    for (let attempt = 0; attempt < 90; attempt++) {
      const state = await send('Runtime.evaluate', { expression: "location.pathname === '/en/' && !!window.funnel && !!document.querySelector('#summonBtn')", returnByValue: true });
      if (state.result?.result?.value) break;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    const reply = await send('Runtime.evaluate', {
      expression: '(' + browserJourney.toString() + ')(' + JSON.stringify(step) + ')', awaitPromise: true, returnByValue: true,
    });
    if (reply.result?.exceptionDetails || !reply.result?.result?.value) {
      throw new Error(reply.result?.exceptionDetails?.exception?.description || 'Chrome 采集专项未返回结果');
    }
    return reply.result.result.value;
  }
  const exposure = await run('exposure');
  const secondPage = await run('projects');
  const folder = path.join(dataDir, 'advisor-metrics');
  const rows = fs.readdirSync(folder).flatMap(file => fs.readFileSync(path.join(folder, file), 'utf8').trim().split('\n').map(JSON.parse));
  check('Chrome 390 可见方案卡重复滚动和刷新只计一次', exposure.session === secondPage.session &&
    rows.filter(row => row.event === 'impression' && row.card === exposure.card).length === 1,
    'card=' + exposure.card + ' recorded=' + rows.filter(row => row.event === 'impression' && row.card === exposure.card).length);
  check('Chrome 390 独立建单、直接联系和统计故障分开', rows.filter(row => row.event === 'submitted').length === 1 &&
    rows.some(row => row.event === 'submitted' && row.project === secondPage.first) &&
    rows.every(row => row.project !== secondPage.second && row.project !== secondPage.direct));
}
