/* ── 线索管理：单行筛选 + 按需批量栏 + 双栏详情抽屉 ── */
import { api, esc, toast } from './app-core.js';

var leadFilter = 'all', leadQ = '', leadRange = 'all', leadPage = 1, leadPages = 1, leadCache = [];
var projectQuery = {}, leadLoadVersion = 0;
var PROJECT_STAGE = { needs_info: '待补充', pending_vendor: '待供方', quotable: '可询价', quoted: '已报价', won: '已赢单', lost: '已流失' };
var CLOSE_REASON = { budget: '预算', timing: '时间或档期', coverage: '地区或交付', scope: '需求匹配', no_response: '未收到回复', alternative: '选择其他方案', other: '其他' };
var STATUS = { new: '新', contacted: '已联系', won: '已成交', closed: '已关闭' };

function projectFilters() {
  function select(key, label, choices) {
    return '<label class="form-field">' + label + '<select name="' + key + '"><option value="">全部</option>'
      + Object.entries(choices).map(function ([value, text]) {
        return '<option value="' + esc(value) + '"' + (projectQuery[key] === value ? ' selected' : '') + '>' + esc(text) + '</option>';
      }).join('') + '</select></label>';
  }
  return '<form id="project-filters"' + (leadFilter === 'project' ? '' : ' hidden') + '>'
    + '<div class="toolbar"><div class="toolbar__group">'
    + '<label class="form-field">项目地区<input name="projectRegion" maxlength="80" value="' + esc(projectQuery.projectRegion || '') + '" placeholder="城市、州或市场"/></label>'
    + select('projectFlow', '场景', projectFlowNames)
    + select('projectOwnership', '设备归属', { owned: '自有', rent: '租赁', buy: '采购', unknown: '待确认' })
    + select('projectStage', '项目阶段', { unset: '未设置', ...PROJECT_STAGE })
    + select('projectBlocker', '待核实项', projectFieldNames)
    + select('projectAssignment', '负责人', { unassigned: '未指派', assigned: '已指派' })
    + '</div><div class="toolbar__group"><button class="btn btn--sm" type="submit">筛选项目</button>'
    + '<button class="btn btn--sm btn--ghost" type="button" id="reset-project-filter">重置项目筛选</button></div></div></form>';
}

export function renderLeads() {
  var el = document.getElementById('tab-leads');
  el.innerHTML = '<div class="toolbar">'
    + '<span class="toolbar__group grow-2">'
    + '<input id="lq" class="grow-2" placeholder="搜索姓名 / 邮箱 / 公司 / 需求 / 项目提交键…" value="' + esc(leadQ) + '"/>'
    + '<select id="lr" class="fixed-120">'
    + ['all:全部时间', 'today:今天', '7d:近7天'].map(function (o) { var p = o.split(':'); return '<option value="' + p[0] + '"' + (leadRange === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('')
    + '</select>'
    + '<select id="lf" class="fixed-140">'
    + ['all:全部', 'project:独立项目', 'pending:待跟进', 'overdue:逾期未跟进', 'client:企业客户', 'partner:生态合作', 'spam:垃圾'].map(function (o) { var p = o.split(':'); return '<option value="' + p[0] + '"' + (leadFilter === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('')
    + '</select>'
    + '<button class="btn" id="lgo">查询</button>'
    + '</span>'
    + '<span class="toolbar__group"><a class="btn btn--ghost btn--bare" id="lexp" href="/api/admin/leads/export">导出 CSV</a></span>'
    + '</div>'
    + projectFilters()
    + '<div class="batch-bar" id="batchBar">'
    + '<span class="chip chip--info" id="bsel">已选 0 条</span>'
    + '<select id="bact" class="fixed-140"><option value="status:contacted">设为已联系</option><option value="status:won">设为已成交</option><option value="status:closed">设为已关闭</option><option value="spam:true">标记垃圾</option><option value="spam:false">取消垃圾</option><option value="owner">指派负责人</option></select>'
    + '<input id="bowner" class="fixed-140" placeholder="负责人（选指派时填）"/>'
    + '<button type="button" class="btn btn--sm" id="bgo">应用到已选</button>'
    + '</div>'
    + '<div id="ltable"><p class="hint">加载中…</p></div>';

  var projectForm = document.getElementById('project-filters');
  function doSearch() {
    var q = document.getElementById('lq');
    leadQ = q ? q.value.trim() : '';
    if (leadFilter === 'project') projectQuery = Object.fromEntries(new FormData(projectForm));
    leadPage = 1;
    loadLeads();
  }
  document.getElementById('lgo').onclick = doSearch;
  document.getElementById('lf').onchange = function () {
    leadFilter = this.value;
    projectForm.hidden = leadFilter !== 'project';
    doSearch();
  };
  projectForm.onsubmit = function (event) { event.preventDefault(); doSearch(); };
  document.getElementById('reset-project-filter').onclick = function () {
    projectForm.querySelectorAll('input, select').forEach(function (field) { field.value = ''; });
    doSearch();
  };
  document.getElementById('lr').onchange = function () { leadRange = this.value; leadPage = 1; loadLeads(); };
  document.getElementById('lq').addEventListener('keydown', function (e) { if (e.key === 'Enter') { doSearch(); } });

  function selectedIds() {
    return Array.prototype.slice.call(el.querySelectorAll('[data-lead-chk]:checked')).map(function (n) { return n.getAttribute('data-lead-chk'); });
  }
  function syncSelCount() {
    var n = selectedIds().length;
    var s = document.getElementById('bsel');
    var bar = document.getElementById('batchBar');
    if (s) s.textContent = '已选 ' + n + ' 条';
    if (bar) bar.classList.toggle('is-active', n > 0);
  }

  document.getElementById('bgo').onclick = function () {
    var ids = selectedIds();
    if (!ids.length) { toast('请先勾选至少一条线索'); return; }
    var raw = document.getElementById('bact').value;
    var action, value;
    if (raw === 'owner') { action = 'owner'; value = (document.getElementById('bowner').value || '').trim(); }
    else { var parts = raw.split(':'); action = parts[0]; value = action === 'spam' ? (parts[1] === 'true') : parts[1]; }
    api('/api/admin/leads/batch', { method: 'POST', body: JSON.stringify({ ids: ids, action: action, value: value }) })
      .then(function (r) { toast('已更新 ' + r.updated + ' 条' + (r.skipped ? '（跳过 ' + r.skipped + ' 条）' : '')); loadLeads(); })
      .catch(function (e) { toast(e.message); });
  };

  el.onclick = function (ev) {
    var t = ev.target;
    var del = t.closest ? t.closest('[data-lead-del]') : null;
    if (del) { leadDelete(del.getAttribute('data-lead-del')); return; }
    var pg = t.closest ? t.closest('[data-lead-page]') : null;
    if (pg) { leadPageGo(+pg.getAttribute('data-lead-page')); return; }
    var exp = t.closest ? t.closest('[data-lead-expand]') : null;
    if(exp){leadExpand(exp.getAttribute('data-lead-expand'));return;}
    var note = t.closest ? t.closest('[data-lead-note]') : null;
    if (note) { leadNote(note.getAttribute('data-lead-note')); }
  };
  el.onchange = function (ev) {
    var t = ev.target;
    if (t && t.id === 'chkAll') {
      var on = !!t.checked;
      el.querySelectorAll('[data-lead-chk]').forEach(function (n) { n.checked = on; });
      syncSelCount(); return;
    }
    if (t && t.hasAttribute && t.hasAttribute('data-lead-chk')) { syncSelCount(); return; }
    var s = t.closest ? t.closest('[data-lead-status]') : null;
    if (s) leadStatus(s.getAttribute('data-lead-status'), s.value);
  };
  loadLeads();
}

function loadLeads() {
  var el = document.getElementById('ltable');
  var bar = document.getElementById('batchBar');
  if (bar) bar.classList.remove('is-active');
  var query = new URLSearchParams({ filter: leadFilter, range: leadRange, q: leadQ });
  if (leadFilter === 'project') {
    Object.entries(projectQuery).forEach(function ([key, value]) { if (value.trim()) query.set(key, value.trim()); });
  }
  var qs = query.toString();
  var requestVersion = ++leadLoadVersion;
  var exp = document.getElementById('lexp');
  if (exp) exp.href = '/api/admin/leads/export?' + qs;
  api('/api/admin/leads?' + qs + '&page=' + encodeURIComponent(leadPage)).then(function (r) {
    if (requestVersion !== leadLoadVersion) return;
    leadPage = r.page || 1; leadPages = r.pages || 1;
    leadCache = r.leads;
    if (!r.leads.length) { el.innerHTML = '<div class="panel"><p class="empty-state">没有符合条件的线索。</p></div>'; return; }
    el.innerHTML = '<div class="table-wrap"><table class="table">'
      + '<thead><tr><th><input type="checkbox" id="chkAll" aria-label="全选"/></th>'
      + ['时间', '姓名', '邮箱', '公司', '需求', '类型', '语言', '状态', '操作'].map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr></thead><tbody>'
      + r.leads.map(function (l) {
        var spamBadge = l.spam ? ' <span class="badge badge--danger">垃圾</span>' : '';
        var projBadge = (l.project || l.recordType === 'project') ? ' <span class="chip chip--info">项目</span>' : '';
        var archBadge = l.archived ? ' <span class="badge badge--warn">归档</span>' : '';
        var chkCell = l.archived ? '<td></td>' : '<td><input type="checkbox" data-lead-chk="' + esc(l.id) + '" aria-label="选择线索"/></td>';
        var statusCell = l.archived
          ? '<span class="cell-muted">' + (STATUS[l.status] || l.status || '—') + '</span>'
          : '<select class="select-status" data-lead-status="' + esc(l.id) + '">'
            + Object.keys(STATUS).map(function (k) { return '<option value="' + k + '"' + (l.status === k ? ' selected' : '') + '>' + STATUS[k] + '</option>'; }).join('')
            + '</select>';
        var actionCell = l.archived
          ? '<button class="btn btn--ghost btn--sm" data-lead-expand="' + esc(l.id) + '">详情</button> <span class="badge badge--muted">只读</span>'
          : '<button class="btn btn--ghost btn--sm" data-lead-expand="' + esc(l.id) + '">详情</button> <button class="btn btn--danger btn--sm" data-lead-del="' + esc(l.id) + '">删除</button>';
        return '<tr id="row-' + esc(l.id) + '">'
          + chkCell
          + '<td class="nowrap cell-muted">' + esc((l.receivedAt || '').slice(0, 16).replace('T', ' ')) + '</td>'
          + '<td class="nowrap">' + esc(l.name) + projBadge + spamBadge + archBadge + '</td>'
          + '<td>' + esc(l.email) + '</td>'
          + '<td>' + esc(l.company || '—') + '</td>'
          + '<td class="cell-message">' + esc(l.message || '—') + '</td>'
          + '<td class="nowrap">' + (l.kind === 'partner' ? '合作' : '客户') + '</td>'
          + '<td class="nowrap">' + esc(l.lang || '') + '</td>'
          + '<td class="nowrap">' + statusCell + (projBadge && leadFilter === 'project'
            ? '<div class="cell-muted">' + esc(PROJECT_STAGE[l.projectStage] || '阶段未设置')
              + ' ｜ ' + esc(l.owner || '未指派') + '</div>'
              + '<div class="cell-muted">下次跟进 ' + esc((l.nextFollowUpAt || '').slice(0, 10) || '未设置') + '</div>'
            : '') + '</td>'
          + '<td class="nowrap">' + actionCell + '</td>'
          + '</tr>';
      }).join('') + '</tbody></table></div>'
      + ((r.archivedIncluded === false && r.archived > 0)
        ? '<p class="archive-note">另有 ' + r.archived + ' 条历史线索在归档文件中（' + (r.archivedBytes / 1048576).toFixed(1) + 'MB，超过列表合并阈值 4MB），请用「导出 CSV」查看。</p>'
        : '')
      + (leadPages > 1 ? '<div class="pager">'
        + '<button class="btn btn--ghost btn--sm" ' + (leadPage <= 1 ? 'disabled' : '') + ' data-lead-page="' + (leadPage - 1) + '">‹ 上一页</button>'
        + '<span class="pager__info">第 ' + leadPage + ' / ' + leadPages + ' 页 · 共 ' + r.total + ' 条</span>'
        + '<button class="btn btn--ghost btn--sm" ' + (leadPage >= leadPages ? 'disabled' : '') + ' data-lead-page="' + (leadPage + 1) + '">下一页 ›</button>'
        + '</div>' : '');
  }).catch(function (e) { if (requestVersion === leadLoadVersion) el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}

var projectFieldNames = {
  ownership: '设备来源', model: '机型', firmware: '固件版本', quantity: '台数', city: '城市', state: '州或省',
  market: '市场', rawDate: '日期', durationDays: '天数', budget: '预算', taskGoal: '任务', sdkAccess: 'SDK 权限',
  hardwareTest: '真机条件', hostCue: '主持人提示', triggerMode: '触发方式', rehearsalWindow: '排练时间',
  curriculumGoal: '教学目标', venueArea: '场地面积', shifts: '班次', payloadKg: '搬运载荷', elevatorAccess: '电梯对接',
  studentsCount: '学生人数',
};
var projectFlowNames = {
  events: '展会活动', enterprise: '企业活动', skills: '技能升级', education: '教育实训', cleaning: '商业清洁',
  retail: '商场零售', warehouse: '仓储物流', hospitality: '酒店服务', restaurant: '餐饮服务',
  automation: '自动化', healthcare: '医疗场景', rent: '租赁', buy: '采购', develop: '定制开发',
  parts: '备件', support: '运维支持', other: '其他',
};

function projectFollowupHtml(lead) {
  function showTime(value) { return esc(value ? String(value).slice(0, 16).replace('T', ' ') + ' UTC' : '—'); }
  var history = Array.isArray(lead.projectStageHistory) ? lead.projectStageHistory : [];
  return '<div class="detail-line"><b>最近阶段变更：</b>' + showTime(lead.projectStageChangedAt)
    + ' ｜ <b>首次联系：</b>' + showTime(lead.firstFollowUpAt)
    + ' ｜ <b>首次报价：</b>' + showTime(lead.firstQuotedAt) + '</div>'
    + (history.length ? '<ul class="cell-muted">' + history.map(function (entry) {
      return '<li>' + showTime(entry.at) + ' ' + esc(PROJECT_STAGE[entry.from] || '未设置')
        + ' → ' + esc(PROJECT_STAGE[entry.to] || '未设置')
        + (entry.closeReason ? ' · ' + esc(CLOSE_REASON[entry.closeReason] || '其他') : '') + '</li>';
    }).join('') + '</ul>' : '');
}

function leadExpand(id) {
  var row = document.getElementById('det-' + id);
  if (row) { row.remove(); return; }
  var lead = leadCache.filter(function (l) { return l.id === id; })[0]; if (!lead) return;
  var tr = document.createElement('tr'); tr.id = 'det-' + id; tr.className = 'detail-row';
  var hist = (Array.isArray(lead.history) && lead.history.length)
    ? '<div class="detail-line cell-muted"><b>状态记录：</b>' + lead.history.map(function (h) { return esc((h.at || '').slice(0, 16).replace('T', ' ')) + ' ' + esc(STATUS[h.from] || h.from || '—') + ' → ' + esc(STATUS[h.to] || h.to || '—'); }).join(' ； ') + '</div>'
    : '';
  var projHtml = '';
  if (lead.project || lead.recordType === 'project') {
    var p = lead.project || {};
    var facts = Object.entries(p.facts || {}).map(function (entry) {
      var value = entry[1];
      if (entry[0] === 'budget' && value && typeof value === 'object') {
        value = value.original || (value.status === 'undecided' ? '待定'
          : (value.currency + ' ' + (value.amountMinor / (value.currency === 'JPY' ? 1 : 100)) +
            ({ total: '（总额）', daily: '（每日）', unspecified: '（计价待确认）' }[value.basis] || '')));
      } else if (Array.isArray(value)) value = value.join('、');
      else if (typeof value === 'boolean') value = value ? '是' : '否';
      return esc(projectFieldNames[entry[0]] || entry[0]) + '：' + esc(String(value ?? ''));
    });
    projHtml = '<div class="card panel--info mt-10">'
      + '<div class="panel__title">项目详情</div>'
      + '<div class="detail-line"><b>项目编号：</b><code>' + esc(id) + '</code> ｜ <b>提交键：</b><code>' + esc(lead.submissionId || '—') + '</code> ｜ <b>市场：</b>' + esc(p.market || '—') + ' ｜ <b>场景：</b>' + esc(projectFlowNames[p.flow] || p.flow || '—') + '</div>'
      + '<div class="detail-line"><b>客户原话：</b>' + esc(p.original || '—').replace(/\r?\n/g, '<br>') + '</div>'
      + '<div class="detail-line"><b>已确认项：</b>' + (facts.join('；') || '—') + '</div>'
      + ((p.pending && p.pending.length) ? '<div class="detail-line"><b>待核实：</b>' + esc(p.pending.map(function (k) { return projectFieldNames[k] || k; }).join('；')) + '</div>' : '')
      + (lead.archived ? '<p class="archive-note">该项目已归档，详情仅供查看。</p>' : '')
      + '<label class="form-field mt-6">项目阶段<select id="pstage-' + esc(id) + '" class="fixed-140">'
      + '<option value="">—</option>'
      + Object.keys(PROJECT_STAGE).map(function (k) { return '<option value="' + k + '"' + (lead.projectStage === k ? ' selected' : '') + '>' + PROJECT_STAGE[k] + '</option>'; }).join('')
      + '</select></label>'
      + '<label class="form-field mt-6">结束原因<select id="pclose-' + esc(id) + '" class="fixed-140"><option value="">—</option>'
      + Object.keys(CLOSE_REASON).map(function (k) { return '<option value="' + k + '"' + (lead.closeReason === k ? ' selected' : '') + '>' + CLOSE_REASON[k] + '</option>'; }).join('')
      + '</select></label><p class="hint">项目赢单、流失或线索已关闭时保存结束原因。</p>'
      + '<div id="pmilestones-' + esc(id) + '">' + projectFollowupHtml(lead) + '</div></div>';
  }
  tr.innerHTML = '<td colspan="10"><div class="detail-grid">'
    + '<div>'
    + '<div class="detail-line"><b>完整需求：</b>' + esc(lead.message || '—') + '</div>'
    + '<div class="detail-line"><b>来源：</b>' + esc(lead.source || '—') + ' ｜ <b>引荐页：</b>' + esc(lead.referrer || '—') + (lead.dupCount ? ' ｜ <b>重复提交：</b>' + lead.dupCount + ' 次' : '') + '</div>'
    + hist + projHtml
    + '</div>'
    + '<div>'
    + '<div class="form-grid form-grid--mb">'
    + '<label class="form-field grow">负责人<input id="owner-' + esc(id) + '" value="' + esc(lead.owner || '') + '" placeholder="如 张三"/></label>'
    + '<label class="form-field grow">地区<input id="region-' + esc(id) + '" value="' + esc(lead.region || '') + '" placeholder="如 德国/柏林"/></label>'
    + '<label class="form-field grow">下次跟进<input type="date" id="follow-' + esc(id) + '" value="' + esc((lead.nextFollowUpAt || '').slice(0, 10)) + '"/></label>'
    + '</div>'
    + '<div><b>跟进备注：</b><br><textarea id="note-' + esc(id) + '" class="note-input" rows="3">' + esc(lead.note || '') + '</textarea>'
    + '<button class="btn btn--sm note-save" data-lead-note="' + esc(id) + '">保存备注</button></div>'
    + '</div></div></td>';
  var row1 = document.getElementById('row-' + id); if (row1) row1.after(tr);
  if (lead.archived) tr.querySelectorAll('input, textarea, select, button').forEach(function (el) { el.disabled = true; });
}

function leadNote(id) {
  var inp = document.getElementById('note-' + id); if (!inp) return;
  var note = inp.value;
  var ownerEl = document.getElementById('owner-' + id);
  var regionEl = document.getElementById('region-' + id);
  var followEl = document.getElementById('follow-' + id);
  var stageEl = document.getElementById('pstage-' + id);
  var closeEl = document.getElementById('pclose-' + id);
  var payload = { id: id, note: note };
  if (ownerEl) payload.owner = ownerEl.value.trim();
  if (regionEl) payload.region = regionEl.value.trim();
  if (followEl) payload.nextFollowUpAt = followEl.value.trim();
  if (stageEl) payload.projectStage = stageEl.value;
  if (closeEl) payload.closeReason = closeEl.value;
  var btn = document.querySelector('[data-lead-note="' + CSS.escape(id) + '"]');
  if (btn) btn.disabled = true;
  api('/api/admin/leads/update', { method: 'POST', body: JSON.stringify(payload) }).then(function (r) {
    applyLeadResponse(id, r);
    if (closeEl) closeEl.value = r.lead.closeReason || '';
    toast(r && r.archived ? '已保存（线索已归档）' : '备注与跟进信息已保存');
  }).catch(function (e) { toast(e.message); }).finally(function () {
    var lead = leadCache.find(function (item) { return item.id === id; });
    if (btn && lead && !lead.archived) btn.disabled = false;
  });
}

function applyLeadResponse(id, result) {
  var lead = leadCache.find(function (item) { return item.id === id; });
  if (!lead || !result.lead) return;
  Object.assign(lead, result.lead, { archived: !!result.archived });
  var milestones = document.getElementById('pmilestones-' + id);
  if (milestones) milestones.innerHTML = projectFollowupHtml(lead);
  if (lead.archived) {
    var detail = document.getElementById('det-' + id);
    if (detail) detail.querySelectorAll('input, textarea, select, button').forEach(function (el) { el.disabled = true; });
    loadLeads();
  }
}

function leadPageGo(p) { leadPage = Math.max(1, p); loadLeads(); }
function leadStatus(id, status) {
  api('/api/admin/leads/update', { method: 'POST', body: JSON.stringify({ id: id, status: status }) }).then(function (r) {
    applyLeadResponse(id, r);
    toast(r && r.archived ? '状态已更新（线索已归档）' : '状态已更新');
  }).catch(function (e) { toast(e.message); });
}
function leadDelete(id) {
  if (!confirm('确认删除这条线索？不可恢复。')) return;
  api('/api/admin/leads/delete', { method: 'POST', body: JSON.stringify({ id: id }) }).then(function () { toast('已删除'); loadLeads(); }).catch(function (e) { toast(e.message); });
}
