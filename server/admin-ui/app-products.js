/* ── 商品库：主库快照（base，只读）+ 官网差异（overrides） ──
   这里的一切写操作只碰 overrides，永远不直接改 base；
   留空 = 用主库值，保存时按「生效值 vs 主库值」重算差异。 */
import { api, esc, toast } from './app-core.js';

var I18N = [['name', '名称'], ['scene', '部署场景'], ['deploy', '部署计划'], ['delivery', '服务包含']];
var LANGS = [['zh', '中'], ['en', 'EN'], ['ja', '日']];
var S = null;          /* { summary, status } */
var items = {};        /* 本地编辑中的 overrides.items */
var siteOnly = [];
var openKey = '';
var lastSync = null;   /* 最近一次同步结果面板，重绘后保留 */

export function renderProducts() {
  var el = document.getElementById('tab-products');
  el.innerHTML = '<p class="hint">加载中…</p>';
  Promise.all([api('/api/admin/products'), api('/api/admin/products/status')])
    .then(function (r) {
      S = { summary: r[0], status: r[1] };
      items = JSON.parse(JSON.stringify((r[0].overrides && r[0].overrides.items) || {}));
      siteOnly = JSON.parse(JSON.stringify(r[0].siteOnly || []));
      draw(el);
    })
    .catch(function (e) { el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}

function chip(kind, text) { return '<span class="chip chip--' + kind + '">' + esc(text) + '</span>'; }
function nm(v) { return typeof v === 'string' ? v : ((v && (v.zh || v.en || v.ja)) || ''); }
function rate(v) { return v === null || v === undefined ? '面议' : String(v); }
function cnt(v) { return Array.isArray(v) ? v.length : (typeof v === 'number' ? v : 0); }
function fmt(v) {
  if (!v) return '—';
  try { var d = new Date(v); if (!isNaN(d.getTime())) return d.toLocaleString('zh-CN', { hour12: false }); } catch (e) { /* 用原串 */ }
  return String(v).replace('T', ' ').slice(0, 16);
}
function rowOf(key) {
  return (S.summary.products || []).filter(function (r) { return r.key === key; })[0] || null;
}

/* 想要的生效值 → 最小差异。和主库相同的字段不写；空字段视为“用主库值”。 */
function patchFrom(row, want) {
  var b = row.base, p = {};
  I18N.forEach(function (F) {
    var f = F[0];
    LANGS.forEach(function (L) {
      var lg = L[0];
      var w = (want[f] && want[f][lg]) || '';
      var bv = (b[f] && typeof b[f] === 'object') ? (b[f][lg] || '') : (lg === 'zh' ? (b[f] || '') : '');
      if (w && w !== bv) { p[f] = p[f] || {}; p[f][lg] = w; }
    });
  });
  var sc = (want.scenarios || []).map(String).filter(Boolean);
  if (sc.join('|') !== (b.scenarios || []).join('|')) p.scenarios = sc;
  if (want.qty && want.qty !== (b.qty || '')) p.qty = want.qty;
  if (want.dailyRate === null) { if (b.dailyRate !== null) p.dailyRate = null; }
  else if (want.dailyRate !== '' && want.dailyRate != null && Number(want.dailyRate) !== Number(b.dailyRate)) p.dailyRate = Number(want.dailyRate);
  if (!!want.visible !== (b.visible !== false)) p.visible = !!want.visible;
  if (want.sort !== '' && Number(want.sort) !== Number(b.sort || 0)) p.sort = Number(want.sort);
  return p;
}
function setWant(key, want) {
  var row = rowOf(key);
  if (!row) return;
  var p = patchFrom(row, want);
  if (Object.keys(p).length) items[key] = p; else delete items[key];
}

function draw(el) {
  var s = S.summary, st = S.status, status = st.status || {}, hist = st.history || [];
  var health = st.health || {}, cat = health.catalog || {};
  var h = '<div class="card"><div class="panel__title">主库快照（base：只读，由同步任务写入）</div>';
  if (!s.base) {
    h += '<div class="panel__note">未接主库：当前没有主库快照，官网使用本地商品库。完成第一次同步后，这里显示主库版本与商品数。</div>';
  } else {
    h += '<div class="row row--wrap row--mb">' + chip('info', '版本 ' + s.base.version)
      + chip('muted', '更新于 ' + fmt(s.base.updatedAt)) + chip('muted', '来源 ' + (s.base.source || '—'))
      + chip('info', '主库 ' + s.base.count + ' 条')
      + (cat.ageHours === null || cat.ageHours === undefined ? ''
        : chip(cat.ageHours > 72 ? 'warn' : 'muted', '库龄 ' + cat.ageHours + ' 小时' + (cat.ageHours > 72 ? '（该同步了）' : '')))
      + '</div>';
  }
  h += '<div class="row row--wrap row--mb">'
    + chip(s.overlayEnabled ? 'success' : 'warn', s.overlayEnabled ? '前台与 AI 读「主库 + 官网差异」' : '运行时未开 PRODUCTS_OVERLAY：前台仍读旧商品库，这里保存的差异暂不影响官网')
    + chip(st.allowApply ? 'success' : 'warn', st.allowApply ? '后台可正式写入 base' : '仅预演（未开 PRODUCTS_SYNC_ALLOW_APPLY）')
    + chip(st.httpConfigured ? 'info' : 'muted', st.httpConfigured ? '主库接口已配置' : '未配置主库接口，只能用样例数据演练')
    + '</div>';
  if (s.loadError) h += '<div class="panel__warning">商品库加载失败：' + esc(s.loadError) + '</div>';
  if (cat.quarantined) h += '<div class="panel__warning">主库有 ' + cat.quarantined + ' 条商品被隔离'
    + (cat.quarantineRate ? '（占本次源 ' + cat.quarantineRate + '%）' : '')
    + '：这些机型不进 base、也不会进 AI 上下文（常见原因：缺 en/ja、缺 qty）。原因见下方「同步」区块的 issues。</div>';
  if (status.error) h += '<div class="panel__warning">上次同步失败：' + esc(status.error) + '</div>';
  h += '<div class="panel__subtitle">上次同步</div>';
  if (status.lastSuccess || status.lastAttempt) {
    var d = status.diff || {};
    h += '<div class="row row--wrap row--mb">' + chip(status.lastSuccess ? 'success' : 'warn', status.lastSuccess ? '成功于 ' + fmt(status.lastSuccess) : '尝试于 ' + fmt(status.lastAttempt))
      + chip('muted', '版本 ' + (status.version || '—')) + chip('muted', status.count + ' 条')
      + chip('info', '差异 +' + cnt(d.added) + ' ~' + cnt(d.updated) + ' −' + cnt(d.removed))
      + (status.quarantined ? chip('warn', '隔离 ' + status.quarantined + ' 条') : '')
      + (status.orphans ? chip('warn', '孤儿差异 ' + status.orphans + ' 条') : '') + '</div>';
  } else h += '<p class="hint mb-10">还没有同步记录。</p>';

  h += '<div class="panel__subtitle">触发同步</div>'
    + '<div class="form-grid form-grid--center form-grid--mb">'
    + '<label class="form-field">来源<select id="psync-source"><option value="fixture">样例数据</option><option value="http"' + (st.httpConfigured ? '' : ' disabled') + '>主库接口</option></select></label>'
    + '<label class="form-field">样例<select id="psync-fixture"><option value="valid">正常（2 条）</option><option value="partial">部分损坏</option><option value="empty">空</option></select></label>'
    + '<button class="btn btn--ghost" id="psync-dry">预演（不写盘）</button>'
    + '<button class="btn" id="psync-apply">正式同步</button></div>'
    + '<div class="panel__note">预演只拉取并对比，不写任何文件。正式同步用主库快照替换 base（旧版自动进历史），不碰下面的官网差异。</div>'
    + '<div id="psync-out"' + (lastSync ? '' : ' class="is-hidden"') + '>' + (lastSync ? syncHtml(lastSync) : '') + '</div>';

  h += '<div class="panel__subtitle">历史版本（最多保留 3 份）</div>';
  if (!hist.length) h += '<p class="hint">暂无历史版本。</p>';
  else {
    h += '<div class="form-grid form-grid--center form-grid--mb"><label class="form-field">版本<select id="phistory">'
      + hist.map(function (x) { return '<option value="' + esc(x.name) + '">' + esc(x.name.replace(/^base-|\.json$/g, '')) + ' · ' + esc(x.version || '—') + ' · ' + x.count + ' 条</option>'; }).join('')
      + '</select></label><button class="btn btn--ghost" id="prollback">回滚到所选版本</button></div>'
      + '<div class="panel__note">回滚只换 base，官网差异保留；回滚前当前 base 也会进历史。</div>';
  }
  h += '</div>';

  h += '<div class="card"><div class="panel__title">商品（主库条目 + 官网差异）</div>'
    + '<div class="toolbar"><span class="toolbar__group">' + chip('info', '官网差异 ' + Object.keys(items).length + ' 条')
    + '<span id="perr" class="danger-small"></span></span>'
    + '<span class="toolbar__group"><button class="btn" id="psave">保存官网差异</button></span></div>';
  if (!s.products.length) h += '<p class="empty-state">没有商品。先在上方同步主库；未接主库时这里保持为空，不报错。</p>';
  else {
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>SKU</th><th>名称</th><th>日租金</th><th>前台</th><th>排序</th><th>状态</th><th></th></tr></thead><tbody>';
    s.products.forEach(function (r) {
      h += '<tr><td class="nowrap">' + esc(r.sku || r.key) + '</td>'
        + '<td>' + esc(nm(r.effective.name) || '—') + '<div class="badge badge--muted">' + esc(nm(r.effective.name && r.effective.name.en) || '') + '</div></td>'
        + '<td class="nowrap">' + esc(rate(r.effective.dailyRate)) + '</td>'
        + '<td>' + chip(r.visible ? 'success' : 'muted', r.visible ? '显示' : '隐藏') + '</td>'
        + '<td>' + esc(r.effective.sort) + '</td>'
        + '<td data-pstat="' + esc(r.key) + '">' + (r.overridden ? chip('info', '已覆盖') + ' ' : '') + (r.issue ? chip('danger', '覆盖无效，已回退') : '') + '</td>'
        + '<td class="nowrap"><button class="btn btn--ghost" data-pact="' + (openKey === r.key ? 'close' : 'edit') + '" data-key="' + esc(r.key) + '">' + (openKey === r.key ? '收起' : '编辑') + '</button> '
        + '<button class="btn btn--ghost" data-pact="vis" data-key="' + esc(r.key) + '">' + (r.visible ? '隐藏' : '显示') + '</button> '
        + (r.overridden ? '<button class="btn btn--danger" data-pact="restore" data-key="' + esc(r.key) + '">恢复主库值</button>' : '')
        + '</td></tr>';
      if (openKey === r.key) h += '<tr class="detail-row"><td colspan="7">' + editorHtml(r) + '</td></tr>';
    });
    h += '</tbody></table></div>'
      + '<div class="panel__note">「编辑」里留空的字段用主库值；保存只写官网差异文件，主库快照不变，保存后前台与 AI 即时生效（需运行时已开覆盖层）。</div>';
  }
  if (s.orphans && s.orphans.length) {
    h += '<div class="panel__subtitle">孤儿差异（主库已没有这个 SKU）</div><div class="row row--wrap">'
      + s.orphans.map(function (k) { return chip('warn', k) + ' <button class="btn btn--ghost" data-pact="droporph" data-key="' + esc(k) + '">删除</button>'; }).join('') + '</div>';
  }
  if (s.issues && s.issues.length) {
    h += '<div class="panel__subtitle">被忽略的差异</div>';
    s.issues.forEach(function (i) { h += '<div class="hint danger">' + esc(i.code + ' ' + (i.sourceSkuId || '') + '：' + i.message) + '</div>'; });
  }
  h += '</div>';
  el.innerHTML = h;
  bind(el);
}

function editorHtml(r) {
  var h = '<div class="panel__note">主库值：' + esc(nm(r.base.name) || '—') + ' · ' + esc(r.base.qty || '') + ' · 日租 ' + esc(rate(r.base.dailyRate)) + '。留空 = 用主库值。</div>';
  I18N.forEach(function (F) {
    var f = F[0];
    h += '<div class="rule-group"><div class="rule-label">' + F[1] + '</div>';
    LANGS.forEach(function (L) {
      var lg = L[0];
      var ev = r.effective[f] && typeof r.effective[f] === 'object' ? (r.effective[f][lg] || '') : (lg === 'zh' ? nm(r.effective[f]) : '');
      h += '<div class="rule-row"><span class="rule-lang">' + L[1] + '</span><input class="w-full" data-pf="i18n" data-f="' + f + '" data-lg="' + lg + '" value="' + esc(ev) + '" placeholder="' + esc(nm(r.base[f])) + '"/></div>';
    });
    h += '</div>';
  });
  h += '<div class="rule-group"><div class="rule-label">关键词（逗号分隔，用于需求匹配）</div>'
    + '<input class="w-full input-code" data-pf="scenarios" value="' + esc((r.effective.scenarios || []).join(', ')) + '" placeholder="' + esc((r.base.scenarios || []).join(', ')) + '"/></div>'
    + '<div class="form-grid">'
    + '<label class="form-field">数量<input class="min-110" data-pf="qty" value="' + esc(r.effective.qty || '') + '" placeholder="' + esc(r.base.qty || '') + '"/></label>'
    + '<label class="form-field">日租金（数字）<input class="min-110" data-pf="dailyRate" value="' + (r.effective.dailyRate === null ? '' : esc(r.effective.dailyRate)) + '" placeholder="' + esc(rate(r.base.dailyRate)) + '"/></label>'
    + '<label class="checkbox-line"><input type="checkbox" data-pf="rateNull"' + (r.effective.dailyRate === null ? ' checked' : '') + '/> 面议 / 不显示价格</label>'
    + '<label class="form-field">排序（小的在前）<input class="min-110" data-pf="sort" value="' + esc(r.effective.sort) + '"/></label>'
    + '<label class="checkbox-line"><input type="checkbox" data-pf="visible"' + (r.effective.visible ? ' checked' : '') + '/> 前台显示</label>'
    + '</div>'
    + '<div class="panel__note">改完点「保存官网差异」才落盘；「恢复主库值」清除这条的全部官网差异。</div>';
  return h;
}

/* 从编辑器读出想要的生效值（基线 = 当前生效值） */
function wantFromEditor(el, row) {
  var want = JSON.parse(JSON.stringify(row.effective));
  el.querySelectorAll('[data-pf="i18n"]').forEach(function (inp) {
    var f = inp.dataset.f, lg = inp.dataset.lg;
    /* 生效值里的多语字段可能是纯字符串（主库单语），先规范成三语对象 */
    var cur = want[f];
    want[f] = (cur && typeof cur === 'object') ? cur : { zh: nm(cur) };
    want[f][lg] = inp.value.trim();
  });
  var q = function (f) { var n = el.querySelector('[data-pf="' + f + '"]'); return n ? n.value.trim() : ''; };
  want.scenarios = q('scenarios').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
  want.qty = q('qty');
  want.sort = q('sort');
  want.dailyRate = el.querySelector('[data-pf="rateNull"]').checked ? null : q('dailyRate');
  want.visible = el.querySelector('[data-pf="visible"]').checked;
  return want;
}

function syncHtml(r) {
  var d = r.diff || {};
  var h = '<div class="row row--wrap row--mb">' + chip(r.ok ? 'success' : 'danger', r.ok ? (r.written ? '已写入 base' : '预演完成，未写盘') : '失败 ' + (r.code || ''))
    + chip('muted', '来源 ' + (r.source || '')) + chip('muted', r.ok ? (r.count + ' 条') : '')
    + (r.ok ? chip('info', '差异 +' + cnt(d.added) + ' ~' + cnt(d.updated) + ' −' + cnt(d.removed)) : '') + '</div>';
  if (!r.ok) h += '<div class="hint danger">' + esc(r.error || '') + '</div>';
  else {
    if (cnt(d.removedIds)) h += '<div class="hint">移除：' + esc((d.removedIds || []).join(', ')) + '</div>';
    if (cnt(d.addedIds)) h += '<div class="hint">新增：' + esc((d.addedIds || []).join(', ')) + '</div>';
    if (r.quarantined) h += '<div class="hint">隔离 ' + r.quarantined + ' 条不合法商品（不进 base）：'
      + esc((r.issues || []).slice(0, 5).map(function (i) { return (i.sourceSkuId || '') + ' ' + (i.message || i.code || ''); }).join('；')) + '</div>';
    if (r.orphans && r.orphans.length) h += '<div class="hint">孤儿差异：' + esc(r.orphans.join(', ')) + '</div>';
    if (r.overrideIssues && r.overrideIssues.length) h += '<div class="hint">' + r.overrideIssues.length + ' 条官网差异不合法，已回退主库值。</div>';
  }
  return h;
}

function markDirty() {
  var b = document.getElementById('psave');
  if (b) { b.textContent = '保存官网差异 ●'; b.classList.add('btn--dirty'); }
}

function bind(el) {
  var errEl = function () { return document.getElementById('perr'); };
  function doSync(dryRun) {
    var out = document.getElementById('psync-out');
    var src = document.getElementById('psync-source').value;
    var body = { dryRun: dryRun, source: src };
    if (src === 'fixture') body.fixture = document.getElementById('psync-fixture').value;
    out.classList.remove('is-hidden');
    out.innerHTML = '<p class="hint">' + (dryRun ? '预演中…' : '同步中…') + '</p>';
    api('/api/admin/products/sync', { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { lastSync = r; S.summary = null; renderProducts(); if (!dryRun) toast('同步完成：' + r.count + ' 条'); })
      .catch(function (e) { lastSync = { ok: false, code: 'REQUEST', error: e.message }; out.classList.remove('is-hidden'); out.innerHTML = syncHtml(lastSync); });
  }
  document.getElementById('psync-dry').onclick = function () { doSync(true); };
  document.getElementById('psync-apply').onclick = function () {
    if (!confirm('正式同步会用主库快照替换 base（旧版进历史），官网差异保留。继续？')) return;
    doSync(false);
  };
  var rb = document.getElementById('prollback');
  if (rb) rb.onclick = function () {
    var name = document.getElementById('phistory').value;
    if (!confirm('回滚 base 到 ' + name + '？官网差异保留。')) return;
    api('/api/admin/products/rollback', { method: 'POST', body: JSON.stringify({ name: name }) })
      .then(function (r) { lastSync = { ok: true, written: true, source: 'history', count: r.count, diff: {} }; renderProducts(); toast('已回滚：' + r.count + ' 条'); })
      .catch(function (e) { toast('回滚失败：' + e.message); });
  };
  document.getElementById('psave').onclick = function () {
    errEl().textContent = '';
    api('/api/admin/products/overrides', { method: 'PUT', body: JSON.stringify({ overrides: { items: items, siteOnly: siteOnly } }) })
      .then(function (r) {
        toast('官网差异已保存：' + r.items + ' 条' + (r.orphans && r.orphans.length ? '（孤儿 ' + r.orphans.length + '）' : ''));
        renderProducts();
      })
      .catch(function (e) { errEl().textContent = e.message; });
  };

  el.onclick = function (ev) {
    var b = ev.target.closest ? ev.target.closest('[data-pact]') : null;
    if (!b) return;
    var act = b.dataset.pact, key = b.dataset.key || '';
    if (act === 'edit') { openKey = key; draw(el); }
    else if (act === 'close') { openKey = ''; draw(el); }
    else if (act === 'restore') {
      if (!confirm('清除这条的全部官网差异，恢复主库值？保存后生效。')) return;
      delete items[key]; markDirty(); draw(el);
    } else if (act === 'vis') {
      var row = rowOf(key);
      if (!row) return;
      var want = JSON.parse(JSON.stringify(row.effective));
      want.visible = !row.visible;
      setWant(key, want); markDirty(); draw(el);
    } else if (act === 'droporph') {
      delete items[key]; markDirty(); draw(el);
    }
  };
  el.onchange = function (ev) {
    var t = ev.target;
    if (!t.dataset || !t.dataset.pf || !openKey) return;
    var row = rowOf(openKey);
    if (!row) return;
    setWant(openKey, wantFromEditor(el, row));
    markDirty();
    var cell = el.querySelector('[data-pstat="' + openKey + '"]');
    if (cell) cell.innerHTML = items[openKey] ? chip('info', '已覆盖') : '';
  };
}
