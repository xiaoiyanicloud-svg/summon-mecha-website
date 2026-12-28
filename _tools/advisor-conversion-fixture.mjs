import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function seedConversion(base, cookie) {
  async function send(route, body, extra = {}) {
    const response = await fetch(base + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}), ...extra },
      body: JSON.stringify(body),
    });
    if (route === '/api/advisor/events') {
      assert.equal(response.status, 204);
      return;
    }
    const result = await response.json();
    assert.ok(response.ok, route + ' returned ' + response.status + ' ' + JSON.stringify(result));
    return result;
  }
  const primary = randomUUID(), startOnly = randomUUID(), draftOnly = randomUUID(), confirmOnly = randomUUID();
  const step = (event, session, entry = 'free') =>
    send('/api/advisor/events', { v: 1, event, session, entry, flow: 'retail', market: 'US' });
  for (const event of ['start', 'draft', 'confirm']) await step(event, primary, 'card');
  await step('start', startOnly);
  for (const event of ['start', 'draft']) await step(event, draftOnly);
  for (const event of ['start', 'draft', 'confirm']) await step(event, confirmOnly);

  const ids = [];
  async function project(index, market = 'US', facts = { city: 'New York', quantity: 3 }, extra = {}) {
    const body = {
      name: 'Synthetic conversion ' + index, email: 'conversion-fixture-' + index + '@example.test',
      lang: 'en', kind: 'client', elapsedMs: 9000, submissionId: 'sm-conversion-fixture-' + index,
      project: { v: 1, revision: 0, flow: 'retail', market,
        original: 'PRIVATE-CONVERSION-CONTENT', facts, customerConfirmed: true },
      ...extra,
    };
    const result = await send('/api/contact', body, index < 2 ? { 'x-sm-advisor-session': primary } : {});
    return result.id;
  }
  for (let i = 0; i < 10; i++) ids.push(await project(i));
  await project(10, 'global', { city: 'Tokyo' });
  await project(11, 'US', {});
  await project(12, 'US', { city: 'New York' }, { website: 'synthetic spam' });
  const update = (id, patch) => send('/api/admin/leads/update', { id, ...patch });
  for (const id of ids.slice(0, 5)) await update(id, { projectStage: 'quotable' });
  for (const id of ids.slice(0, 4)) await update(id, { projectStage: 'quoted' });
  await update(ids[0], { projectStage: 'won', status: 'contacted' });
  await update(ids[1], { projectStage: 'lost', closeReason: 'budget' });
  await update(ids[5], { projectStage: 'pending_vendor' });
  await send('/api/advisor/turn', { v: 1, lang: 'en', flow: 'retail', market: 'US', original: 'test robot in New York' });
}

export async function checkConversionBrowser({ base, password, send, check }) {
  const auth = await fetch(base + '/api/admin/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  assert.equal(auth.status, 200);
  await seedConversion(base, auth.headers.get('set-cookie').split(';')[0]);

  async function dashboardJourney() {
    const q = selector => document.querySelector(selector);
    async function until(fn, message) {
      for (let i = 0; i < 100; i++) {
        if (fn()) return;
        await new Promise(resolve => setTimeout(resolve, 45));
      }
      throw new Error(message);
    }
    await until(() => q('[data-dsub="analytics"]'), '转化入口缺失');
    q('[data-dsub="analytics"]').click();
    await until(() => q('[data-conversion-rate="quotable"]'), '转化报表未加载');
    const form = q('#advisorConversionFilters');
    form.elements.market.value = 'US';
    form.elements.flow.value = 'retail';
    form.requestSubmit();
    const has = (key, percent, fraction) => {
      const text = q('[data-conversion-rate="' + key + '"]')?.textContent || '';
      return text.includes(percent) && text.includes(fraction);
    };
    await until(() => has('quotable', '50%', '5 / 10') && has('quoted', '40%', '4 / 10') &&
      has('won', '25%', '1 / 4'), '转化分子和分母错误');
    const report = q('#advisorConversionContent');
    if (!q('[data-small-sample]') || !report.textContent.includes('关联项目') ||
        !report.textContent.includes('已提交会话 1') || !report.textContent.includes('预算 ×1')) {
      throw new Error('小样本、独立漏斗或关闭原因缺失');
    }
    form.elements.flow.value = 'education';
    form.requestSubmit();
    await until(() => has('won', '暂无样本', '0 / 0'), '零分母未正确显示');
    return '5/10、4/10、1/4，小样本、独立漏斗、关闭原因和零分母';
  }

  const result = await send('Runtime.evaluate', {
    expression: '(' + dashboardJourney.toString() + ')()', awaitPromise: true, returnByValue: true,
  });
  check('Chrome 转化看板实际筛选和汇总', !result.result?.exceptionDetails && typeof result.result?.result?.value === 'string',
    result.result?.exceptionDetails?.exception?.description || result.result?.result?.value);
}
