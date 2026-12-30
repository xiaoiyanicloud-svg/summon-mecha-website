import { api, esc, legacy, permitted } from './app-core.js';

const labels = {
  leads: '线索管理', leadExport: '线索导出', privacy: '隐私处理', reporting: '经营统计', conversion: '咨询转化',
  products: '商品管理', model: '模型设置', knowledge: '小召知识', rules: '经营规则', notify: '线索通知',
  snapshotExport: '整包导出', snapshotImport: '整包恢复',
};

function archive(panel) {
  if (!legacy.groups.length) return;
  const options = legacy.groups.map(item => '<option value="' + esc(item.group) + '">' + esc(labels[item.group])
    + ' · ' + (item.mode === 'archived' ? '受限归档' : '兼容只读') + ' · ' + esc(item.destination) + '</option>');
  panel.insertAdjacentHTML('beforeend', '<details class="fold"><summary class="fold__sum">获准档案查询</summary>'
    + '<form class="toolbar" autocomplete="off"><select aria-label="已交接功能" name="group">' + options.join('') + '</select>'
    + '<input type="text" name="subject" aria-label="获准查阅人编号" placeholder="获准查阅人编号" maxlength="36" required>'
    + '<input type="password" name="grant" autocomplete="off" aria-label="本项档案许可" placeholder="本项档案许可" maxlength="64" required>'
    + '<button class="btn">只读查询</button><button class="btn btn--ghost" type="reset">清除</button></form>'
    + '<p class="hint">仅列摘要、版本与处置状态。翻页需要重新输入本项许可。</p>'
    + '<div data-output aria-live="polite"></div></details>');
  const form = panel.querySelector('form');
  const out = panel.querySelector('[data-output]');
  const details = panel.querySelector('details');
  let version = 0;
  let page = 0;
  let timer;
  function clear() {
    version++;
    page = 0;
    form.elements.grant.value = '';
    out.replaceChildren();
    clearTimeout(timer);
  }
  form.addEventListener('reset', clear);
  form.elements.group.addEventListener('change', clear);
  form.elements.subject.addEventListener('input', clear);
  details.addEventListener('toggle', () => { if (!details.open) form.reset(); });
  window.addEventListener('pagehide', () => form.reset());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const local = ++version;
    clearTimeout(timer);
    const key = form.elements.grant.value;
    form.elements.grant.value = '';
    out.textContent = '正在核对权限…';
    try {
      const result = await api('/api/admin/legacy/archive', { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SM-Archive-Grant': key },
        body: JSON.stringify({ group: form.elements.group.value, subject_ref: form.elements.subject.value, page }) });
      if (local !== version) return;
      timer = setTimeout(() => form.reset(), 60000);
      out.innerHTML = '<p>第 ' + (page + 1) + ' 页 · 保留至 ' + esc(result.retention_until) + '</p>'
        + '<div class="table-wrap"><table class="table"><thead><tr><th>原记录摘要</th><th>状态</th><th>版本</th><th>时间</th></tr></thead>'
        + '<tbody>' + result.rows.map(r => '<tr><td>' + esc(r.record_hash) + '</td><td>' + esc(r.state) + '</td><td>'
          + esc(r.version) + '</td><td>' + esc(r.at) + '</td></tr>').join('') + '</tbody></table></div>';
      for (const step of [-1, 1]) {
        if (step < 0 ? page === 0 : !result.more) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn--ghost';
        btn.textContent = step < 0 ? '上一页' : '下一页';
        btn.onclick = () => {
          page += step;
          out.textContent = '请输入许可，查询第 ' + (page + 1) + ' 页。';
          form.elements.grant.focus();
        };
        out.append(btn);
      }
    } catch (e) { if (local === version) out.textContent = e.message; }
  });
}

function adjust() {
  function hide(selector) {
    document.querySelectorAll(selector).forEach(el => {
      el.hidden = true;
      el.classList.add('is-hidden');
      if (el.tagName === 'A') el.removeAttribute('href');
    });
  }
  function lock(selector) {
    document.querySelectorAll(selector).forEach(el => { el.disabled = true; });
  }
  if (!permitted('/api/admin/leads')) hide('[data-tab="leads"]');
  if (!permitted('/api/admin/leads/export')) hide('#lexp');
  if (!permitted('/api/admin/leads/batch', 'POST')) hide('#batchBar,#chkAll');
  if (!permitted('/api/admin/products')) hide('[data-tab="products"]');
  if (!permitted('/api/admin/products/local', 'PUT')) {
    lock('#madd,#msave,#psave,#prollback,#psync-apply,#psync-dry,#tab-products [data-mact],#tab-products [data-pact],#tab-products textarea,#tab-products [data-mi] input');
  }
  const panes = [['model', 'ai'], ['rules', 'rules'], ['agent', 'advisor/knowledge']];
  for (const [name, endpoint] of panes) {
    const area = '[data-apane="' + name + '"]';
    if (!permitted('/api/admin/' + endpoint)) {
      hide('[data-asub="' + name + '"],' + area);
      if (name === 'agent') hide('#openEvidenceWorkspace');
    } else if (!permitted('/api/admin/' + endpoint, 'PUT')) {
      lock(area + ' input,' + area + ' select,' + area + ' textarea,' + area
        + ' button:not(#advKnowledgeLoad):not(#advEvidenceLoad)');
    }
  }
  if (panes.every(([, p]) => !permitted('/api/admin/' + p))) hide('[data-tab="rules"]');
  if (!permitted('/api/admin/export')) hide('a[href="/api/admin/export"]');
  if (!permitted('/api/admin/import', 'POST')) {
    hide('#impmsg');
    document.getElementById('impfile')?.closest('label')?.classList.add('is-hidden');
  }
  if (!permitted('/api/admin/privacy/lookup')) document.getElementById('gdprLookup')?.closest('.card')?.classList.add('is-hidden');
  if (!permitted('/api/admin/privacy/erase', 'POST')) hide('#gdprErase');
  if (!permitted('/api/admin/notify/status')) document.getElementById('notifyBox')?.closest('.card')?.classList.add('is-hidden');
  if (!permitted('/api/admin/notify/test', 'POST')) hide('#notifyTest,#notifyClear');
}

export function start(panel) {
  const states = legacy.groups.map(g => labels[g.group] + (g.mode === 'archived' ? '已归档' : '只读'));
  const hint = document.createElement('p');
  hint.textContent = legacy.error ? '移交状态无法确认，已暂停经营操作。' :
    (legacy.controlled ? '已登记写入归属，受限记录不能在旧站修改。' : '') + states.join(' · ');
  panel.append(hint);
  archive(panel);
  adjust();
  const observer = new MutationObserver(adjust);
  document.querySelectorAll('.tab-pane').forEach(el => observer.observe(el, { childList: true, subtree: true }));
}
