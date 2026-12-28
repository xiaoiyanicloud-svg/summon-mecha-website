async function followupJourney({ id, secondId }) {
  const get = id => document.getElementById(id);
  const wait = async (predicate, message) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error(message);
  };

  document.querySelector('[data-tab="leads"]').click();
  await wait(() => get('lf') && get('row-' + id), '项目列表未显示');
  const row = get('row-' + id);
  row.querySelector('[data-lead-expand]').click();
  const details = get('pmilestones-' + id);
  const stage = get('pstage-' + id);
  const reason = get('pclose-' + id);
  const button = get('det-' + id).querySelector('[data-lead-note]');
  const status = row.querySelector('[data-lead-status]');
  status.value = 'contacted';
  status.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(() => /首次联系：\d/.test(details.textContent), '首次联系时间未呈现');
  stage.value = 'quoted';
  button.click();
  await wait(() => /首次报价：\d/.test(details.textContent) && !button.disabled, '报价时间未呈现');
  button.click();
  await wait(() => !button.disabled, '重复保存未应答');
  if (details.querySelectorAll('li').length !== 1) throw new Error('重复的报价历史');
  stage.value = 'lost';
  reason.value = 'budget';
  button.click();
  await wait(() => details.textContent.includes('已流失 · 预算') && !button.disabled, '关闭历史没有原因');
  stage.value = 'quotable';
  button.click();
  await wait(() => details.textContent.includes('已流失 → 可询价') && !button.disabled, '回退历史没有保留');
  if (reason.value || details.querySelectorAll('li').length !== 3) throw new Error('回退后的原因或历史异常');
  const filter = get('lf');
  filter.value = 'project';
  filter.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(() => get('row-' + secondId)?.textContent.includes('未分配'), '列表未显示负责人状态');
  const form = get('project-filters');
  form.elements.projectRegion.value = 'Chicago';
  form.elements.projectFlow.value = 'events';
  form.elements.projectStage.value = 'quotable';
  form.elements.projectAssignment.value = 'unassigned';
  form.requestSubmit();
  await wait(() => get('row-' + id) && !get('row-' + secondId), '组合筛选未返回芝加哥项目');
  const csv = await (await fetch(get('lexp').href)).text();
  if (!csv.includes(id) || csv.includes(secondId)) throw new Error('导出与列表不一致');
  form.elements.projectRegion.value = 'Osaka';
  form.requestSubmit();
  await wait(() => get('ltable').textContent.includes('没有符合条件'), '空结果未显示');
  get('reset-project-filter').click();
  await wait(() => get('row-' + id) && get('row-' + secondId), '重置未恢复两个项目');
  return '里程碑、阶段回退、组合筛选、列表与 CSV 同步、空结果和重置';
}

export async function checkProjectFollowup({ send, check, base }) {
  async function seed(flow, market, city, facts) {
    const response = await fetch(base + '/api/contact', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Followup browser fixture', email: 'followup-browser@example.test', lang: 'en',
        kind: 'client', elapsedMs: 9800, source: 'advisor:' + flow + ':' + market,
        submissionId: 'followup-browser-' + city.toLowerCase(),
        project: { v: 1, revision: 0, flow, market, customerConfirmed: true,
          original: 'Robot project in ' + city, facts: { city, ...facts } },
      }),
    });
    if (response.status !== 202) throw new Error('Chrome 项目准备失败 ' + response.status);
    return (await response.json()).id;
  }
  const id = await seed('events', 'US', 'Chicago', { state: 'IL', ownership: 'rent' });
  const secondId = await seed('skills', 'global', 'Tokyo', { ownership: 'owned' });
  const result = await send('Runtime.evaluate', {
    expression: '(' + followupJourney.toString() + ')(' + JSON.stringify({ id, secondId }) + ')',
    awaitPromise: true, returnByValue: true,
  });
  check('Chrome 项目跟进和筛选真实写入并刷新列表', !!result.result?.result?.value,
    result.result?.result?.value || result.result?.exceptionDetails?.exception?.description || '');
}
