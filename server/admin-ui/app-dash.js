/* ── 数据看板：4 核心 KPI + 3 二级分段视图 ── */
import { api, esc, toast } from './app-core.js';

var dashSub = 'overview';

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

export function renderDash() {
  var el = document.getElementById('tab-dash');
  el.innerHTML = '<p class="hint">加载中…</p>';
  Promise.all([
    api('/api/admin/summary'),
    api('/api/health').catch(function () { return null; }),
    api('/api/admin/analytics').catch(function () { return null; }),
    api('/api/admin/traffic?days=7').catch(function () { return null; }),
  ]).then(function (quad) {
    var s = quad[0], h = quad[1], a = quad[2], tr = quad[3];
    var mx = Math.max.apply(null, s.daily.map(function (x) { return x.n; })) || 1;
    var leadBars = s.daily.map(function (x) {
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

    var miss = (a && a.ai && Array.isArray(a.ai.missTerms)) ? a.ai.missTerms : [];
    var missHtml = miss.length
      ? miss.map(function (m) { return '<span class="chip chip--muted">' + esc(m.term) + ' ×' + esc(m.count) + '</span>'; }).join(' ')
      : '<span class="hint">暂无未命中记录（仅内存聚合匿名短词，重启清零）</span>';
    var convPane = '<div class="grid-2">'
      + miniTable('语种转化（有效线索）', a && a.byLang)
      + miniTable('合作方向转化（有效线索）', a && a.byPartnerRole)
      + miniTable('来源入口 Top 12', a && a.bySource)
      + '</div>'
      + '<div class="panel mt-12"><div class="panel__title">AI 召唤未命中匿名短词（共 ' + esc((a && a.ai && a.ai.missCount) || 0) + ' 次）</div>'
      + '<div class="row row--wrap row--gap-sm">' + missHtml + '</div></div>'
      + '<div class="panel"><div class="toolbar"><span class="panel__title">前端报错明细（POST /api/log）</span>'
      + '<span class="toolbar__group"><button class="btn btn--ghost btn--sm" id="errToggle">查看明细</button>'
      + '<button class="btn btn--danger btn--sm" id="errClear">清空日志</button></span></div>'
      + '<div id="errBox"></div></div>';

    var healthOk = !s.errors24h && !(h && (h.tornLines || 0));
    var healthSub = h
      ? ('运行 ' + Math.round(s.uptime / 60) + 'm · ' + (h.memory || '—') + ' · fsync ' + (h.fsync || '—') + ' · 报错 ' + (s.errors24h || 0))
      : ('运行 ' + Math.round(s.uptime / 60) + ' 分钟 · 24h 报错 ' + (s.errors24h || 0));
    var uvVal = tr ? tr.today.uv : '—';
    var uvSub = tr ? ('今日 PV ' + tr.today.pv + ' · 7天 PV ' + tr.window.pv + ' · 30天 ' + tr.days30.pv) : '等待流量采样';

    el.innerHTML = ''
      + '<div class="kpi-grid">'
      + kpi('今日新增线索', s.today, '累计 ' + s.total + ' · 客户 ' + s.client + ' / 合作 ' + s.partner, 'stat-value--blue')
      + kpi('待处理跟进', s.pending, '逾期未跟进 ' + (s.overdue || 0) + ' 条', s.overdue ? 'stat-value--danger' : 'stat-value--warn')
      + kpi('今日独立访客 UV', uvVal, uvSub, '')
      + kpi('服务运行状态', healthOk ? '正常' : '需关注', healthSub, healthOk ? 'stat-value--success' : 'stat-value--danger')
      + '</div>'
      + '<div class="subnav" id="dashSubnav">'
      + '<button type="button" class="subnav__btn' + (dashSub === 'overview' ? ' is-active' : '') + '" data-dsub="overview">趋势总览</button>'
      + '<button type="button" class="subnav__btn' + (dashSub === 'traffic' ? ' is-active' : '') + '" data-dsub="traffic">流量与地域</button>'
      + '<button type="button" class="subnav__btn' + (dashSub === 'analytics' ? ' is-active' : '') + '" data-dsub="analytics">转化与诊断</button>'
      + '</div>'
      + '<div class="subpane' + (dashSub === 'overview' ? ' is-active' : '') + '" data-dpane="overview">'
      + '<div class="grid-2">'
      + '<div class="trend"><div class="trend__title">近 7 天新增线索</div><div class="bars">' + leadBars + '</div></div>'
      + trafficTrend
      + '</div>'
      + '<div class="summary-strip">'
      + '<span>热文件 <b>' + esc(s.hot != null ? s.hot : s.total) + '</b> 条</span>'
      + '<span>归档 <b>' + esc(s.archived || 0) + '</b> 条</span>'
      + '<span>垃圾拦截 <b>' + esc(s.spam) + '</b> 条</span>'
      + '<span>自定义规则 <b>' + (s.hasCustomRules ? '已启用' : '内置默认') + '</b></span>'
      + (h ? '<span>残缺行 <b>' + esc(h.tornLines || 0) + '</b> · 隔离 <b>' + esc(h.quarantined || 0) + '</b></span>' : '')
      + '</div></div>'
      + '<div class="subpane' + (dashSub === 'traffic' ? ' is-active' : '') + '" data-dpane="traffic">' + geoPane + '</div>'
      + '<div class="subpane' + (dashSub === 'analytics' ? ' is-active' : '') + '" data-dpane="analytics">' + convPane + '</div>';

    var subnav = document.getElementById('dashSubnav');
    if (subnav) {
      subnav.onclick = function (ev) {
        var b = ev.target.closest ? ev.target.closest('[data-dsub]') : null;
        if (!b) return;
        dashSub = b.dataset.dsub;
        subnav.querySelectorAll('[data-dsub]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.dsub === dashSub); });
        el.querySelectorAll('[data-dpane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.dpane === dashSub); });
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
