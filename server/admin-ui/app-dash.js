/* ── 数据看板：4 核心 KPI + 3 二级分段视图 ── */
import { api, esc, toast, permitted } from './app-core.js';

var dashSub = 'overview';
var conversionFlow = {
  events: '展会活动', enterprise: '企业活动', skills: '技能升级', education: '教育实训',
  cleaning: '商业清洁', retail: '商场零售', warehouse: '仓储物流', hospitality: '酒店服务',
  restaurant: '餐饮服务', automation: '自动化', healthcare: '医疗场景', rent: '租赁', buy: '采购',
  develop: '定制开发', parts: '备件', support: '运维支持', other: '其他',
};
var conversionEntries = { free: '自由输入', card: '场景卡片', directory: '服务目录', catalog: '商品卡片' };
var closureLabels = { budget: '预算', timing: '时间或档期', coverage: '地区或交付',
  scope: '需求匹配', no_response: '未收到回复', alternative: '选择其他方案', other: '其他', unset: '未记录原因' };

function kpi(label, val, sub, tone) {
  return '<div class="stat-card">'
    + '<div class="stat-label">' + esc(label) + '</div>'
    + '<div class="stat-value' + (tone ? ' ' + tone : '') + '">' + esc(val) + '</div>'
    + (sub ? '<div class="stat-sub">' + esc(sub) + '</div>' : '')
    + '</div>';
}

function loadErrors(box) {
  if (!box) return;
  box.innerHTML = '<p class="hint">加载中…</p>';
  api('/api/admin/errors').then(function (r) {
    var rows = (r && r.errors) || [];
    if (!rows.length) { box.innerHTML = '<p class="hint">暂无前端报错记录。</p>'; return; }
    box.innerHTML = '<div class="table-wrap"><table class="table table--compact">'
      + '<thead><tr><th>时间</th><th>页面</th><th>语言</th><th>来源</th><th>错误</th></tr></thead><tbody>'
      + rows.map(function (e) {
        return '<tr><td class="nowrap">' + esc((e.at || '').slice(0, 19).replace('T', ' ')) + '</td>'
          + '<td>' + esc(e.page || '') + '</td><td>' + esc(e.lang || '') + '</td>'
          + '<td>' + esc(e.src || '') + '</td><td>' + esc(e.msg || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }).catch(function (e) { box.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}

function miniTable(title, rows) {
  if (!rows || !rows.length) return '<div class="panel"><div class="panel__title">' + esc(title) + '</div><p class="hint">暂无数据</p></div>';
  return '<div class="panel"><div class="panel__title">' + esc(title) + '</div>'
    + '<div class="table-wrap"><table class="table table--compact">'
    + '<thead><tr><th>维度</th><th>线索</th><th>成交</th><th>成交率</th></tr></thead><tbody>'
    + rows.map(function (x) {
      return '<tr><td>' + esc(x.key) + '</td><td>' + esc(x.total) + '</td><td>' + esc(x.won) + '</td><td>' + esc(x.winRate) + '%</td></tr>';
    }).join('') + '</tbody></table></div></div>';
}

function countTable(title, rows) {
  if (!rows || !rows.length) return '<div class="panel"><div class="panel__title">' + esc(title) + '</div><p class="hint">暂无数据</p></div>';
  return '<div class="panel"><div class="panel__title">' + esc(title) + '</div>'
    + '<div class="table-wrap"><table class="table table--compact">'
    + '<thead><tr><th>维度</th><th>浏览量</th></tr></thead><tbody>'
    + rows.map(function (x) {
      return '<tr><td>' + esc(x.key) + '</td><td>' + esc(x.count) + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
}

function conversionPanel() {
  var options = Object.entries(conversionFlow).map(function ([key, label]) {
    return '<option value="' + esc(key) + '">' + esc(label) + '</option>';
  }).join('');
  return '<section class="panel"><h2 class="panel__title">小召项目转化</h2>'
    + '<form id="advisorConversionFilters" class="toolbar" aria-label="项目转化筛选"><div class="toolbar__group">'
    + '<label class="form-field">开始日期（UTC）<input type="date" name="from"></label>'
    + '<label class="form-field">结束日期（UTC）<input type="date" name="to"></label>'
    + '<label class="form-field">市场<select name="market"><option value="">全部</option><option value="US">美国</option><option value="global">全球</option></select></label>'
    + '<label class="form-field">场景<select name="flow"><option value="">全部</option>' + options + '</select></label>'
    + '<button class="btn btn--sm" type="submit">查询</button></div></form>'
    + '<div id="advisorConversionContent" aria-live="polite"></div></section>';
}

function conversionResult(report) {
  var p = report.projects, f = report.funnel, m = report.model;
  function displayRate(label, value, className) {
    return '<div data-conversion-rate="' + className + '">' + kpi(label,
      value.percent === null ? '暂无样本' : value.percent + '%', value.numerator + ' / ' + value.denominator, 'stat-value--blue') + '</div>';
  }
  function counts(items, label) {
    return items.length ? items.map(function (item) {
      return '<span class="chip chip--muted">' + esc(label(item)) + ' ×' + esc(item.count) + '</span>';
    }).join(' ') : '<span class="hint">暂无记录</span>';
  }
  var result = '<p class="hint">按项目提交日期统计同一批有效项目。具备联系方式，并明确任务、城市或日期至少一项。</p>'
    + '<div class="grid-3">' + displayRate('可询价 / 有效项目', p.quotable, 'quotable')
    + displayRate('已报价 / 有效项目', p.quoted, 'quoted') + displayRate('已成交 / 已报价', p.won, 'won') + '</div>'
    + (p.total > 0 && p.total < 30 ? '<p class="hint" data-small-sample>样本少于 30 个有效项目，结合具体跟进记录判断。</p>' : '')
    + (report.archivedIncluded ? '' : '<p class="hint">归档超出看板读取范围，当前只统计热文件。历史项目仍可导出。</p>')
    + '<p class="hint">首次联系中位数 ' + esc(p.firstContact.medianHours === null ? '暂无样本' : p.firstContact.medianHours + ' 小时')
    + '（' + esc(p.firstContact.samples) + ' 个项目）'
    + (p.directContacts === null ? ' · 直接联系仅在全部市场与场景显示' : ' · 直接联系 ' + esc(p.directContacts) + ' 条')
    + (p.winsWithoutQuote ? ' · 已成交但缺报价记录 ' + esc(p.winsWithoutQuote) + ' 个' : '') + '</p>'
    + '<div class="row row--wrap row--gap-sm"><strong>主要待核实项</strong> ' + counts(p.pending, function (item) { return item.label; }) + '</div>'
    + '<div class="row row--wrap row--gap-sm mt-6"><strong>关闭原因</strong> ' + counts(p.closures, function (item) { return closureLabels[item.key] || item.key; }) + '</div>';
  result += '<h3 class="panel__title mt-12">咨询会话漏斗</h3>';
  if (!f) {
    result += '<p class="hint">' + (report.collectionUnavailable ? '采集暂时不可用。' : '第一方咨询事件统计未启用。') + '</p>';
  } else {
    result += '<p class="hint">按开始咨询日期计，同一会话只计一次。事件最多保留 30 天，本次起始 ' + esc(f.since) + '。'
      + '「最后记录阶段」可能随访客后续操作更新。</p>'
      + '<div class="grid-3">' + displayRate('看到初案 / 发起咨询', f.completion, 'draft')
      + displayRate('成功提交 / 看到初案', f.conversion, 'submitted')
      + kpi('关联项目', f.linkedProjects, '已提交会话 ' + f.submitted, '') + '</div>'
      + '<p class="hint">卡片可见 ' + esc(f.impressions) + ' 次 · 最后记录阶段为开始 '
      + esc(f.stoppedAtStart) + '、初案 ' + esc(f.stoppedAtDraft) + '、确认 ' + esc(f.stoppedAtConfirm) + '</p>'
      + '<div class="table-wrap"><table class="table table--compact"><thead><tr><th>入口</th><th>开始</th><th>初案</th><th>确认</th><th>提交会话</th><th>关联项目</th></tr></thead><tbody>'
      + Object.entries(f.byEntry).map(function ([key, row]) {
        return '<tr><th scope="row">' + esc(conversionEntries[key]) + '</th><td>' + esc(row.started) + '</td><td>' + esc(row.viewed)
          + '</td><td>' + esc(row.confirmed) + '</td><td>' + esc(row.submitted) + '</td><td>' + esc(row.linkedProjects) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    if (f.cards.length) result += '<div class="row row--wrap row--gap-sm mt-6"><strong>可见场景卡</strong> '
      + counts(f.cards, function (item) { return item.key; }) + '</div>';
  }
  return result + '<p class="hint mt-10">小召模型运行计数（本次进程） · 咨询轮次 ' + esc(m.turns)
    + ' · 模型调用 ' + esc(m.calls) + ' · 降级 ' + esc(m.fallback) + '</p>';
}

function bindConversion(el) {
  var form = el.querySelector('#advisorConversionFilters');
  var box = el.querySelector('#advisorConversionContent');
  var request = 0;
  function load() {
    var id = ++request;
    box.textContent = '加载中…';
    var query = new URLSearchParams(new FormData(form));
    return api('/api/admin/advisor/conversion?' + query).then(function (report) {
      if (id !== request) return;
      form.elements.from.value = report.filters.from;
      form.elements.to.value = report.filters.to;
      box.innerHTML = conversionResult(report);
    }).catch(function (e) { if (id === request) box.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
  }
  form.addEventListener('submit', function (event) { event.preventDefault(); load(); });
  return function () { if (!request) load(); };
}

export function renderDash() {
  var el = document.getElementById('tab-dash');
  el.innerHTML = '<p class="hint">加载中…</p>';
  Promise.all([
    permitted('/api/admin/summary') ? api('/api/admin/summary') : null,
    api('/api/health').catch(function () { return null; }),
    permitted('/api/admin/analytics') ? api('/api/admin/analytics').catch(function () { return null; }) : null,
    api('/api/admin/traffic?days=7').catch(function () { return null; }),
  ]).then(function (quad) {
    var s = quad[0], h = quad[1], a = quad[2], tr = quad[3];
    var daily = s?.daily || [];
    var mx = Math.max.apply(null, daily.map(function (x) { return x.n; })) || 1;
    var leadBars = daily.map(function (x) {
      var hgt = 8 + Math.round(x.n / mx * 58);
      return '<div class="bar-col"><svg class="bar-svg" viewBox="0 0 24 72" preserveAspectRatio="none" aria-hidden="true">'
        + '<rect x="2" y="' + (72 - hgt) + '" width="20" height="' + hgt + '" rx="3" fill="#2563eb" opacity="' + (x.n ? 0.9 : 0.16) + '"></rect></svg>'
        + '<div class="bar-date">' + esc(x.d) + '</div><div class="bar-count">' + esc(String(x.n)) + '</div></div>';
    }).join('');

    var trafficTrend = '<div class="trend"><div class="trend__title">近 7 天访问趋势（PV / UV）</div><p class="hint">暂无流量统计数据。</p></div>';
    var geoPane = '<div class="panel"><p class="hint">暂无访问流量数据。</p></div>';
    if (tr) {
      var tmx = Math.max.apply(null, (tr.daily || []).map(function (x) { return x.pv; })) || 1;
      var tbars = (tr.daily || []).map(function (x) {
        var hgt = 8 + Math.round(x.pv / tmx * 58);
        return '<div class="bar-col"><svg class="bar-svg" viewBox="0 0 24 72" preserveAspectRatio="none" aria-hidden="true">'
          + '<rect x="2" y="' + (72 - hgt) + '" width="20" height="' + hgt + '" rx="3" fill="#0f172a" opacity="' + (x.pv ? 0.82 : 0.12) + '"></rect></svg>'
          + '<div class="bar-date">' + esc(x.d) + '</div><div class="bar-count">' + esc(x.pv + '/' + x.uv) + '</div></div>';
      }).join('');
      trafficTrend = '<div class="trend"><div class="trend__title">近 7 天访问流量（柱底 PV / UV）</div><div class="bars">' + tbars + '</div></div>';
      var geoNote = tr.hasGeoHeader ? '' : '<p class="hint mt-10">访客国家需由 Cloudflare（CF-IPCountry）/ Vercel / Nginx GeoIP 传入请求头；本地直连显示为 unknown。</p>';
      geoPane = '<div class="grid-3">'
        + countTable('访问国家 / 地区 Top 10', tr.countries)
        + countTable('热门页面 Top 10', tr.pages)
        + countTable('外链来源 Top 10', tr.referrers)
        + '</div>' + geoNote;
    }

    var conversion = permitted('/api/admin/advisor/conversion');
    var convPane = (conversion ? conversionPanel() : '') + (a ? '<div class="grid-2">'
      + miniTable('语种转化（有效线索）', a && a.byLang)
      + miniTable('合作方向转化（有效线索）', a && a.byPartnerRole)
      + '</div>'
      + '<div class="panel mt-12"><div class="panel__title">旧推荐未命中 ' + esc((a && a.ai && a.ai.missCount) || 0) + ' 次</div></div>' : '<p class="hint">经营分析暂不可用，请按权限查看区域报表。</p>')
      + '<div class="panel"><div class="toolbar"><span class="panel__title">前端报错明细（POST /api/log）</span>'
      + '<span class="toolbar__group"><button class="btn btn--ghost btn--sm" id="errToggle">查看明细</button>'
      + '<button class="btn btn--danger btn--sm" id="errClear">清空日志</button></span></div>'
      + '<div id="errBox"></div></div>';

    var healthOk = !!s && !s.errors24h && !(h && (h.tornLines || 0));
    var healthSub = !s ? '经营看板已移交' : h
      ? ('运行 ' + Math.round(s.uptime / 60) + 'm · ' + (h.memory || '—') + ' · fsync ' + (h.fsync || '—') + ' · 报错 ' + (s.errors24h || 0))
      : ('运行 ' + Math.round(s.uptime / 60) + ' 分钟 · 24h 报错 ' + (s.errors24h || 0));
    var uvVal = tr ? tr.today.uv : '—';
    var uvSub = tr ? ('今日 PV ' + tr.today.pv + ' · 7天 PV ' + tr.window.pv + ' · 30天 ' + tr.days30.pv) : '等待流量采样';

    el.innerHTML = ''
      + '<div class="kpi-grid">'
      + (s ? kpi('今日新增线索', s.today, '累计 ' + s.total + ' · 客户 ' + s.client + ' / 合作 ' + s.partner, 'stat-value--blue')
      + kpi('待处理跟进', s.pending, '逾期未跟进 ' + (s.overdue || 0) + ' 条', s.overdue ? 'stat-value--danger' : 'stat-value--warn') : '')
      + kpi('今日独立访客 UV', uvVal, uvSub, '')
      + (s ? kpi('服务运行状态', healthOk ? '正常' : '需关注', healthSub, healthOk ? 'stat-value--success' : 'stat-value--danger') : '')
      + '</div>'
      + '<div class="subnav" id="dashSubnav">'
      + '<button type="button" class="subnav__btn' + (dashSub === 'overview' ? ' is-active' : '') + '" data-dsub="overview">趋势总览</button>'
      + '<button type="button" class="subnav__btn' + (dashSub === 'traffic' ? ' is-active' : '') + '" data-dsub="traffic">流量与地域</button>'
      + '<button type="button" class="subnav__btn' + (dashSub === 'analytics' ? ' is-active' : '') + '" data-dsub="analytics">转化与诊断</button>'
      + '</div>'
      + '<div class="subpane' + (dashSub === 'overview' ? ' is-active' : '') + '" data-dpane="overview">'
      + '<div class="grid-2">'
      + (s ? '<div class="trend"><div class="trend__title">近 7 天新增线索</div><div class="bars">' + leadBars + '</div></div>' : '<p class="hint">经营看板已移交。官网流量和错误日志仍可查看。</p>')
      + trafficTrend
      + '</div>'
      + (s ? '<div class="summary-strip">'
      + '<span>热文件 <b>' + esc(s.hot != null ? s.hot : s.total) + '</b> 条</span>'
      + '<span>归档 <b>' + esc(s.archived || 0) + '</b> 条</span>'
      + '<span>垃圾拦截 <b>' + esc(s.spam) + '</b> 条</span>'
      + '<span>自定义规则 <b>' + (s.hasCustomRules ? '已启用' : '内置默认') + '</b></span>'
      + (h ? '<span>残缺行 <b>' + esc(h.tornLines || 0) + '</b> · 隔离 <b>' + esc(h.quarantined || 0) + '</b></span>' : '')
      + '</div></div>' : '</div>')
      + '<div class="subpane' + (dashSub === 'traffic' ? ' is-active' : '') + '" data-dpane="traffic">' + geoPane + '</div>'
      + '<div class="subpane' + (dashSub === 'analytics' ? ' is-active' : '') + '" data-dpane="analytics">' + convPane + '</div>';

    var subnav = document.getElementById('dashSubnav');
    var loadConversion = conversion ? bindConversion(el) : null;
    if (loadConversion && dashSub === 'analytics') loadConversion();
    if (subnav) {
      subnav.onclick = function (ev) {
        var b = ev.target.closest ? ev.target.closest('[data-dsub]') : null;
        if (!b) return;
        dashSub = b.dataset.dsub;
        subnav.querySelectorAll('[data-dsub]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.dsub === dashSub); });
        el.querySelectorAll('[data-dpane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.dpane === dashSub); });
        if (loadConversion && dashSub === 'analytics') loadConversion();
      };
    }

    var box = document.getElementById('errBox');
    document.getElementById('errToggle').onclick = function () { loadErrors(box); };
    document.getElementById('errClear').onclick = function () {
      if (!confirm('确认清空前端报错日志？')) return;
      api('/api/admin/errors/clear', { method: 'POST' }).then(function () { toast('前端报错日志已清空'); box.innerHTML = '<p class="hint">已清空。</p>'; }).catch(function (e) { toast(e.message); });
    };
  }).catch(function (e) { el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}
