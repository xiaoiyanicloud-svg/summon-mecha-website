/* ── 机型与能力库：三大二级工作区（自建机型 / P3 可核验能力库 / 主库同步） ── */
import { api, esc, toast } from './app-core.js';

var I18N = [['name', '名称'], ['scene', '部署场景'], ['deploy', '部署计划'], ['delivery', '服务包含']];
var LANGS = [['zh', '中文'], ['en', 'English'], ['ja', '日本語']];
var S = null;
var items = {};
var siteOnly = [];
var localModels = [];
var openKey = '';
var openModelIdx = -1;
var modelLang = 'zh';
var modelDirty = false;
var modelFilter = { text: '', state: 'all', mode: 'all', category: '' };
var stableModelIds = new Set();
var lastSync = null;
var prodSub = 'models';

export function renderProducts() {
  var el = document.getElementById('tab-products');
  el.innerHTML = '<p class="hint">加载中…</p>';
  Promise.all([
    api('/api/admin/products'),
    api('/api/admin/products/status'),
  ]).then(function (r) {
    S = { summary: r[0], status: r[1] };
    items = JSON.parse(JSON.stringify((r[0].overrides && r[0].overrides.items) || {}));
    siteOnly = JSON.parse(JSON.stringify(r[0].siteOnly || []));
    localModels = JSON.parse(JSON.stringify(r[0].localProducts || []));
    stableModelIds = new Set(activeModels().map(function (model) { return model.id; }));
    modelDirty = false;
    draw(el);
  }).catch(function (e) { el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}

function useSiteOnly() { return !!(S && S.summary && S.summary.overlayEnabled && S.summary.base); }
function activeModels() { return useSiteOnly() ? siteOnly : localModels; }
function chip(kind, text) { return '<span class="chip chip--' + kind + '">' + esc(text) + '</span>'; }
function nm(v) { return typeof v === 'string' ? v : ((v && (v.zh || v.en || v.ja)) || ''); }
function rate(v) { return v === null || v === undefined ? '面议' : String(v); }
function cnt(v) { return Array.isArray(v) ? v.length : (typeof v === 'number' ? v : 0); }
function fmt(v) {
  if (!v) return '—';
  try { var d = new Date(v); if (!isNaN(d.getTime())) return d.toLocaleString('zh-CN', { hour12: false }); } catch (e) { /* noop */ }
  return String(v).replace('T', ' ').slice(0, 16);
}
function rowOf(key) { return (S.summary.products || []).filter(function (r) { return r.key === key; })[0] || null; }

function newBlankModel(idx) {
  var id = 'P-model-' + Date.now().toString(36) + '-' + (idx + 1);
  return {
    id: id, sku: id, sourceSkuId: id,
    name: { zh: '', en: '', ja: '' },
    scenarios: [], qty: '×1',
    scene: { zh: '', en: '', ja: '' },
    deploy: { zh: '顾问确认排期后进场部署', en: 'On-site deployment after schedule confirmation', ja: '日程確認後に現地導入' },
    delivery: { zh: '含安装调试与远程运维', en: 'Setup, commissioning & remote ops included', ja: '設置・調整・遠隔運用込み' },
    dailyRate: null, visible: true,
  };
}

function modelMiss(m) {
  var miss = [];
  if (!m.id || !String(m.id).trim()) miss.push('ID');
  I18N.forEach(function (F) {
    LANGS.forEach(function (L) {
      var v = m[F[0]] && typeof m[F[0]] === 'object' ? m[F[0]][L[0]] : (L[0] === 'zh' ? m[F[0]] : '');
      if (!String(v || '').trim()) miss.push(F[1] + '.' + L[0]);
    });
  });
  if (!Array.isArray(m.scenarios) || !m.scenarios.filter(Boolean).length) miss.push('匹配关键词');
  if (!String(m.qty || '').trim()) miss.push('数量');
  return miss;
}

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
  var row = rowOf(key); if (!row) return;
  var p = patchFrom(row, want);
  if (Object.keys(p).length) items[key] = p; else delete items[key];
}

function modelEditorHtml(m, i) {
  var h = '<div class="row row--between row--wrap row--mb">'
    + '<div class="lang-tabs">'
    + LANGS.map(function (L) {
      return '<button type="button" class="lang-tab' + (modelLang === L[0] ? ' is-active' : '') + '" data-mltab="' + L[0] + '">' + L[1] + '</button>';
    }).join('')
    + '</div>'
    + '<button type="button" class="btn btn--ghost btn--sm" data-mact="filllang" data-mi="' + i + '">中文补齐空白英/日</button>'
    + '</div>'
    + '<div class="ai-grid mb-10">'
    + '<label class="form-field">机型内部编号<input class="input-code" data-mf="id" data-mi="' + i + '" value="' + esc(m.id || '') + '" placeholder="P-unitree-g1"' + (stableModelIds.has(m.id) ? ' readonly' : '') + '/></label>'
    + '<label class="form-field">SKU<input class="input-code" data-mf="sku" value="' + esc(m.sku || '') + '"/></label>'
    + '<label class="form-field">推荐数量<input data-mf="qty" data-mi="' + i + '" value="' + esc(m.qty || '') + '" placeholder="×1 / ×2"/></label>'
    + '<label class="form-field">日租金（数字）<input data-mf="dailyRate" data-mi="' + i + '" value="' + (m.dailyRate === null || m.dailyRate === undefined ? '' : esc(m.dailyRate)) + '" placeholder="面议留空"/></label>'
    + '<label class="form-field">匹配关键词（逗号分隔）<input class="input-code" data-mf="scenarios" data-mi="' + i + '" value="' + esc((m.scenarios || []).join(', ')) + '" placeholder="展会, 迎宾, 人形"/></label>'
    + '</div>'
    + '<div class="row row--wrap row--mb">'
    + '<label class="checkbox-line"><input type="checkbox" data-mf="rateNull" data-mi="' + i + '"' + (m.dailyRate === null || m.dailyRate === undefined ? ' checked' : '') + '/> 面议 / 不显示价格</label>'
    + '<label class="checkbox-line"><input type="checkbox" data-mf="visible" data-mi="' + i + '"' + (m.visible !== false ? ' checked' : '') + '/> 上架可用</label>'
    + '</div>';
  LANGS.forEach(function (L) {
    var lg = L[0];
    h += '<div class="lang-pane' + (modelLang === lg ? ' is-active' : '') + '" data-mlpane="' + lg + '"><div class="grid-2">';
    I18N.forEach(function (F) {
      var f = F[0];
      var ev = m[f] && typeof m[f] === 'object' ? (m[f][lg] || '') : (lg === 'zh' ? nm(m[f]) : '');
      h += '<label class="form-field">' + F[1] + '（' + L[1] + '）<input data-mf="i18n" data-f="' + f + '" data-lg="' + lg + '" data-mi="' + i + '" value="' + esc(ev) + '"/></label>';
    });
    h += '</div></div>';
  });
  return h + commercialEditor(m);
}

function commercialEditor(m) {
  var data = m.catalogProfile || {};
  function input(key, label) {
    return '<label class="form-field">' + label + '<input data-commercial="' + key + '" value="' + esc(data[key] || '') + '"></label>';
  }
  return '<details class="fold"' + (m.catalogProfile ? ' open' : '') + '><summary class="fold__sum">商品、规格与公开资料</summary><div class="fold__body">'
    + '<label class="checkbox-line"><input type="checkbox" data-commercial="enabled"' + (m.catalogProfile ? ' checked' : '') + '> 填写商品档案并用于官网展示</label>'
    + '<div class="grid-2">' + input('spuId', '商品组编号（SPU）') + input('model', '制造商型号')
    + input('brand', '品牌') + input('supplier', '供应方（仅后台）') + '</div>'
    + ['images', 'documents'].map(function (key) {
      return '<label class="form-field">' + (key === 'images' ? '图片资源路径（每行一条）' : '公开技术资料链接（每行一条）')
        + '<textarea data-commercial="' + key + '" rows="2">' + esc((data[key] || []).join('\n')) + '</textarea></label>';
    }).join('')
    + '<div class="row row--wrap">' + [['rent', '可咨询租赁'], ['buy', '可咨询采购']].map(function ([key, label]) {
      return '<label class="checkbox-line"><input type="checkbox" data-commercial="' + key + '"' +
        (data.offers?.[key] ? ' checked' : '') + '> ' + label + '</label>';
    }).join('') + '</div>'
    + LANGS.map(function ([lang, title]) {
      var fields = [['categories', '分类（用 / 分隔层级）', (data.categories?.[lang] || []).join(' / ')],
        ['specification', '规格说明', data.specification?.[lang]], ['rentTerms', '租赁说明', data.offers?.rent?.[lang]],
        ['buyTerms', '采购说明', data.offers?.buy?.[lang]]];
      return '<fieldset class="card"><legend>' + title + '</legend><div class="grid-2">' + fields.map(function ([key, label, value]) {
        return '<label class="form-field">' + label + '<input data-commercial="' + key + '-' + lang + '" value="' + esc(value || '') + '"></label>';
      }).join('') + '</div></fieldset>';
    }).join('') + '</div></details>';
}

function modelsPaneHtml() {
  var list = activeModels();
  var isOv = useSiteOnly();
  var h = '<div class="toolbar">'
    + '<span class="toolbar__group">' + chip(isOv ? 'info' : 'success', isOv ? '写入 overrides.siteOnly' : '写入本地 products.json')
    + chip('muted', '共 ' + list.length + ' 款') + '<span id="merr" class="danger-small"></span></span>'
    + '<span class="toolbar__group">'
    + '<button type="button" class="btn btn--ghost" id="madd">＋ 新增机型</button>'
    + '<button type="button" class="btn' + (modelDirty ? ' btn--dirty' : '') + '" id="msave">' + (modelDirty ? '保存机型库 ●' : '保存机型库') + '</button></span></div>';
  if (!list.length) {
    h += '<div class="panel"><p class="empty-state">暂未添加自建机型。点击右上角「＋ 新增机型」即可录入并供 AI 推荐引用。</p></div>';
  } else {
    var categories = Array.from(new Set(list.flatMap(function (model) { return model.catalogProfile?.categories?.zh || []; }))).sort();
    h += '<div class="form-grid mb-10">'
      + '<label class="form-field">搜索机型<input data-model-filter="text" value="' + esc(modelFilter.text) + '" placeholder="名称、SKU、品牌、供应方"></label>'
      + '<label class="form-field">分类<select data-model-filter="category"><option value="">全部分类</option>' +
      categories.map(function (c) { return '<option value="' + esc(c) + '"' + (modelFilter.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>'
      + '<label class="form-field">状态<select data-model-filter="state">' + filterOptions('state', [['all', '全部状态'], ['visible', '上架'], ['hidden', '隐藏']]) + '</select></label>'
      + '<label class="form-field">租售<select data-model-filter="mode">' + filterOptions('mode', [['all', '全部方式'], ['rent', '租赁'], ['buy', '采购']]) + '</select></label></div>';
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>ID / SKU</th><th>机型名称</th><th>关键词</th><th>数量</th><th>日租金</th><th>状态</th><th></th></tr></thead><tbody>';
    list.forEach(function (m, i) {
      var miss = modelMiss(m);
      h += '<tr data-model-row="' + i + '"><td class="nowrap"><code>' + esc(m.id || '—') + '</code><div>' + esc(m.sku || '') + '</div></td>'
        + '<td>' + esc(nm(m.name) || '（未命名）') + '<div class="badge badge--muted">' + esc((m.name && m.name.en) || '') + '</div></td>'
        + '<td>' + esc(m.catalogProfile ? [m.catalogProfile.brand].concat(m.catalogProfile.categories.zh).join(' / ') :
          (m.scenarios || []).slice(0, 4).join(' / ') || '—') + '</td>'
        + '<td class="nowrap">' + esc(m.qty || '—') + '</td>'
        + '<td class="nowrap">' + esc(rate(m.dailyRate)) + '</td>'
        + '<td>' + chip(m.visible !== false ? 'success' : 'muted', m.visible !== false ? '上架' : '隐藏')
        + (miss.length ? ' ' + chip('warn', '缺 ' + miss.length) : '') + '</td>'
        + '<td class="nowrap">'
        + '<button type="button" class="btn btn--ghost btn--sm" data-mact="' + (openModelIdx === i ? 'close' : 'edit') + '" data-mi="' + i + '">' + (openModelIdx === i ? '收起' : '编辑') + '</button> '
        + '<button type="button" class="btn btn--ghost btn--sm" data-mact="vis" data-mi="' + i + '">' + (m.visible !== false ? '隐藏' : '上架') + '</button> '
        + '<button type="button" class="btn btn--ghost btn--sm" data-mact="dup" data-mi="' + i + '">复制</button> '
        + '<button type="button" class="btn btn--danger btn--sm" data-mact="del" data-mi="' + i + '">删除</button>'
        + '</td></tr>';
      if (openModelIdx === i) {
        h += '<tr class="detail-row" data-model-row="' + i + '"><td colspan="7">' + modelEditorHtml(m, i) + '</td></tr>';
      }
    });
    h += '</tbody></table></div>';
  }
  return h;
}

function filterOptions(key, options) {
  return options.map(function ([value, label]) {
    return '<option value="' + value + '"' + (modelFilter[key] === value ? ' selected' : '') + '>' + label + '</option>';
  }).join('');
}

function applyModelFilters(el) {
  var models = activeModels();
  var query = modelFilter.text.trim().toLowerCase();
  el.querySelectorAll('[data-model-row]').forEach(function (row) {
    var p = models[Number(row.dataset.modelRow)];
    var meta = p.catalogProfile || {};
    var type = p.visible === false ? 'hidden' : 'visible';
    var words = [p.id, p.sku, nm(p.name), p.name?.en, p.name?.ja, meta.brand, meta.model, meta.supplier, meta.spuId,
      ...(meta.categories?.zh || []), ...(p.scenarios || [])].filter(Boolean).join(' ').toLowerCase();
    row.hidden = (query && !words.includes(query)) || (modelFilter.state !== 'all' && modelFilter.state !== type)
      || (modelFilter.mode !== 'all' && !meta.offers?.[modelFilter.mode])
      || (modelFilter.category && !(meta.categories?.zh || []).includes(modelFilter.category));
  });
}
function knowledgePaneHtml() {
  return '<div class="card"><div class="panel__title">交付证据</div>'
    + '<p class="panel__note">技能、地区覆盖、费率和可用时段在小召工作台分开维护。发布时核验机型、任务和证据有效期。</p>'
    + '<button type="button" class="btn" id="openEvidenceWorkspace">打开证据编辑器</button></div>';
}

function syncPaneHtml() {
  var s = S.summary, st = S.status, status = st.status || {}, hist = st.history || [];
  var health = st.health || {}, cat = health.catalog || {};
  var h = '<div class="card"><div class="panel__title">主库快照（base：只读，由同步任务写入）</div>';
  if (!s.base) {
    h += '<div class="panel__note">未接主库：当前没有主库快照，官网使用本地商品库。完成第一次同步后，这里显示主库版本与商品数。</div>';
  } else {
    h += '<div class="row row--wrap row--mb">' + chip('info', '版本 ' + s.base.version)
      + chip('muted', '更新于 ' + fmt(s.base.updatedAt)) + chip('muted', '来源 ' + (s.base.source || '—'))
      + chip('info', '主库 ' + s.base.count + ' 条')
      + (cat.ageHours != null ? chip(cat.ageHours > 72 ? 'warn' : 'muted', '库龄 ' + cat.ageHours + ' 小时') : '')
      + '</div>';
  }
  h += '<div class="row row--wrap row--mb">'
    + chip(s.overlayEnabled ? 'success' : 'warn', s.overlayEnabled ? '已启用覆盖层' : '未开 PRODUCTS_OVERLAY（使用本地库）')
    + chip(st.allowApply ? 'success' : 'warn', st.allowApply ? '允许正式写入 base' : '仅预演模式')
    + chip(st.httpConfigured ? 'info' : 'muted', st.httpConfigured ? '主库接口已配置' : '样例数据演练')
    + '</div>';
  if (s.loadError) h += '<div class="panel__warning">商品库加载失败：' + esc(s.loadError) + '</div>';
  if (cat.quarantined) h += '<div class="panel__warning">主库有 ' + cat.quarantined + ' 条商品被隔离。</div>';
  if (status.error) h += '<div class="panel__warning">上次同步失败：' + esc(status.error) + '</div>';
  h += '<div class="panel__subtitle">触发同步</div>'
    + '<div class="form-grid form-grid--center form-grid--mb">'
    + '<label class="form-field">来源<select id="psync-source"><option value="fixture">样例数据</option><option value="http"' + (st.httpConfigured ? '' : ' disabled') + '>主库接口</option></select></label>'
    + '<label class="form-field">样例<select id="psync-fixture"><option value="valid">正常（2 条）</option><option value="partial">部分损坏</option><option value="empty">空</option></select></label>'
    + '<button class="btn btn--ghost" id="psync-dry">预演（不写盘）</button>'
    + '<button class="btn" id="psync-apply">正式同步</button></div>'
    + '<div id="psync-out"' + (lastSync ? '' : ' class="is-hidden"') + '>' + (lastSync ? syncHtml(lastSync) : '') + '</div>';
  if (hist.length) {
    h += '<div class="panel__subtitle">历史版本回滚（最多 3 份）</div>'
      + '<div class="form-grid form-grid--center"><label class="form-field">版本<select id="phistory">'
      + hist.map(function (x) { return '<option value="' + esc(x.name) + '">' + esc(x.name.replace(/^base-|\.json$/g, '')) + ' · ' + esc(x.version || '—') + ' · ' + x.count + ' 条</option>'; }).join('')
      + '</select></label><button class="btn btn--ghost" id="prollback">回滚到所选版本</button></div>';
  }
  h += '</div>';

  h += '<div class="card"><div class="toolbar"><span class="panel__title">主库商品覆盖（只写 overrides）</span>'
    + '<span class="toolbar__group">' + chip('info', '覆盖 ' + Object.keys(items).length + ' 条')
    + '<span id="perr" class="danger-small"></span><button class="btn" id="psave">保存官网差异</button></span></div>';
  if (!s.products.length) h += '<p class="empty-state">暂无主库商品。</p>';
  else {
    h += '<div class="table-wrap"><table class="table"><thead><tr><th>SKU</th><th>名称</th><th>日租金</th><th>前台</th><th>排序</th><th>状态</th><th></th></tr></thead><tbody>';
    s.products.forEach(function (r) {
      h += '<tr><td class="nowrap"><code>' + esc(r.sku || r.key) + '</code></td>'
        + '<td>' + esc(nm(r.effective.name) || '—') + '</td>'
        + '<td class="nowrap">' + esc(rate(r.effective.dailyRate)) + '</td>'
        + '<td>' + chip(r.visible ? 'success' : 'muted', r.visible ? '显示' : '隐藏') + '</td>'
        + '<td>' + esc(r.effective.sort) + '</td>'
        + '<td data-pstat="' + esc(r.key) + '">' + (r.overridden ? chip('info', '已覆盖') + ' ' : '') + (r.issue ? chip('danger', '覆盖无效') : '') + '</td>'
        + '<td class="nowrap"><button class="btn btn--ghost btn--sm" data-pact="' + (openKey === r.key ? 'close' : 'edit') + '" data-key="' + esc(r.key) + '">' + (openKey === r.key ? '收起' : '编辑') + '</button> '
        + '<button class="btn btn--ghost btn--sm" data-pact="vis" data-key="' + esc(r.key) + '">' + (r.visible ? '隐藏' : '显示') + '</button> '
        + (r.overridden ? '<button class="btn btn--danger btn--sm" data-pact="restore" data-key="' + esc(r.key) + '">恢复主库值</button>' : '')
        + '</td></tr>';
      if (openKey === r.key) h += '<tr class="detail-row"><td colspan="7">' + editorHtml(r) + '</td></tr>';
    });
    h += '</tbody></table></div>';
  }
  if (s.orphans && s.orphans.length) {
    h += '<div class="panel__subtitle">孤儿差异</div><div class="row row--wrap">'
      + s.orphans.map(function (k) { return chip('warn', k) + ' <button class="btn btn--ghost btn--sm" data-pact="droporph" data-key="' + esc(k) + '">删除</button>'; }).join('') + '</div>';
  }
  return h + '</div>';
}

function draw(el) {
  el.innerHTML = ''
    + '<div class="subnav" id="prodSubnav">'
    + '<button type="button" class="subnav__btn' + (prodSub === 'models' ? ' is-active' : '') + '" data-prsub="models">自建机型目录 (' + activeModels().length + ')</button>'
    + '<button type="button" class="subnav__btn' + (prodSub === 'kb' ? ' is-active' : '') + '" data-prsub="kb">可核验能力库 (P3)</button>'
    + '<button type="button" class="subnav__btn' + (prodSub === 'sync' ? ' is-active' : '') + '" data-prsub="sync">主库同步与覆盖</button>'
    + '</div>'
    + '<div class="subpane' + (prodSub === 'models' ? ' is-active' : '') + '" data-prpane="models">' + modelsPaneHtml() + '</div>'
    + '<div class="subpane' + (prodSub === 'kb' ? ' is-active' : '') + '" data-prpane="kb">' + knowledgePaneHtml() + '</div>'
    + '<div class="subpane' + (prodSub === 'sync' ? ' is-active' : '') + '" data-prpane="sync">' + syncPaneHtml() + '</div>';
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
      h += '<div class="rule-row"><span class="rule-lang">' + L[1].slice(0, 2) + '</span><input class="w-full" data-pf="i18n" data-f="' + f + '" data-lg="' + lg + '" value="' + esc(ev) + '" placeholder="' + esc(nm(r.base[f])) + '"/></div>';
    });
    h += '</div>';
  });
  h += '<div class="rule-group"><div class="rule-label">关键词（逗号分隔）</div>'
    + '<input class="w-full input-code" data-pf="scenarios" value="' + esc((r.effective.scenarios || []).join(', ')) + '"/></div>'
    + '<div class="form-grid">'
    + '<label class="form-field">数量<input class="min-110" data-pf="qty" value="' + esc(r.effective.qty || '') + '"/></label>'
    + '<label class="form-field">日租金<input class="min-110" data-pf="dailyRate" value="' + (r.effective.dailyRate === null ? '' : esc(r.effective.dailyRate)) + '"/></label>'
    + '<label class="checkbox-line"><input type="checkbox" data-pf="rateNull"' + (r.effective.dailyRate === null ? ' checked' : '') + '/> 面议</label>'
    + '<label class="form-field">排序<input class="min-110" data-pf="sort" value="' + esc(r.effective.sort) + '"/></label>'
    + '<label class="checkbox-line"><input type="checkbox" data-pf="visible"' + (r.effective.visible ? ' checked' : '') + '/> 前台显示</label>'
    + '</div>';
  return h;
}

function wantFromEditor(el, row) {
  var want = JSON.parse(JSON.stringify(row.effective));
  el.querySelectorAll('[data-pf="i18n"]').forEach(function (inp) {
    var f = inp.dataset.f, lg = inp.dataset.lg, cur = want[f];
    want[f] = (cur && typeof cur === 'object') ? cur : { zh: nm(cur) };
    want[f][lg] = inp.value.trim();
  });
  var q = function (f) { var n = el.querySelector('[data-pf="' + f + '"]'); return n ? n.value.trim() : ''; };
  want.scenarios = q('scenarios').split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
  want.qty = q('qty'); want.sort = q('sort');
  want.dailyRate = el.querySelector('[data-pf="rateNull"]').checked ? null : q('dailyRate');
  want.visible = el.querySelector('[data-pf="visible"]').checked;
  return want;
}

function readModelFromEditor(el, m) {
  var copy = JSON.parse(JSON.stringify(m));
  el.querySelectorAll('[data-mf="i18n"]').forEach(function (inp) {
    var f = inp.dataset.f, lg = inp.dataset.lg;
    copy[f] = (copy[f] && typeof copy[f] === 'object') ? copy[f] : { zh: nm(copy[f]), en: '', ja: '' };
    copy[f][lg] = inp.value.trim();
  });
  var idInp = el.querySelector('[data-mf="id"]');
  if (idInp) {
    copy.id = idInp.value.trim();
    if (!stableModelIds.has(m.id)) copy.sourceSkuId = copy.id;
  }
  var skuInp = el.querySelector('[data-mf="sku"]');
  if (skuInp) copy.sku = skuInp.value.trim() || copy.id;
  var qtyInp = el.querySelector('[data-mf="qty"]'); if (qtyInp) copy.qty = qtyInp.value.trim();
  var scInp = el.querySelector('[data-mf="scenarios"]'); if (scInp) copy.scenarios = scInp.value.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
  var rn = el.querySelector('[data-mf="rateNull"]'), dr = el.querySelector('[data-mf="dailyRate"]');
  if (rn && rn.checked) copy.dailyRate = null;
  else if (dr && dr.value.trim() !== '') copy.dailyRate = Number(dr.value.trim());
  else copy.dailyRate = null;
  var vis = el.querySelector('[data-mf="visible"]'); if (vis) copy.visible = vis.checked;
  var control = key => el.querySelector('[data-commercial="' + key + '"]');
  if (control('enabled')?.checked) {
    var text = key => control(key).value.trim();
    var lines = key => text(key).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    var localized = (key, transform = value => value) => Object.fromEntries(
      LANGS.map(([lang]) => [lang, transform(text(key + '-' + lang))]));
    var offers = {};
    if (control('rent').checked) offers.rent = localized('rentTerms');
    if (control('buy').checked) offers.buy = localized('buyTerms');
    copy.catalogProfile = {
      v: 1, spuId: text('spuId'), model: text('model'), brand: text('brand'), supplier: text('supplier'),
      categories: localized('categories', value => value.split(/[\/／]/).map(s => s.trim())),
      specification: localized('specification'), images: lines('images'), documents: lines('documents'), offers,
    };
  } else delete copy.catalogProfile;
  return copy;
}

function syncHtml(r) {
  var d = r.diff || {};
  var h = '<div class="row row--wrap row--mb">' + chip(r.ok ? 'success' : 'danger', r.ok ? (r.written ? '已写入 base' : '预演完成，未写盘') : '失败 ' + (r.code || ''))
    + chip('muted', '来源 ' + (r.source || '')) + chip('muted', r.ok ? (r.count + ' 条') : '')
    + (r.ok ? chip('info', '差异 +' + cnt(d.added) + ' ~' + cnt(d.updated) + ' −' + cnt(d.removed)) : '') + '</div>';
  if (!r.ok) h += '<div class="hint danger">' + esc(r.error || '') + '</div>';
  return h;
}

function markDirty() { var b = document.getElementById('psave'); if (b) { b.textContent = '保存官网差异 ●'; b.classList.add('btn--dirty'); } }
function markModelDirty() { modelDirty = true; var b = document.getElementById('msave'); if (b) { b.textContent = '保存机型库 ●'; b.classList.add('btn--dirty'); } }

function bind(el) {
  var errEl = function () { return document.getElementById('perr'); };
  var merrEl = function () { return document.getElementById('merr'); };
  applyModelFilters(el);
  el.oninput = function (event) {
    if (event.target.dataset.modelFilter) {
      modelFilter[event.target.dataset.modelFilter] = event.target.value;
      applyModelFilters(el);
    } else if (event.target.dataset.commercial) markModelDirty();
  };

  var subnav = document.getElementById('prodSubnav');
  if (subnav) {
    subnav.onclick = function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-prsub]') : null;
      if (!b) return;
      prodSub = b.dataset.prsub;
      subnav.querySelectorAll('[data-prsub]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.prsub === prodSub); });
      el.querySelectorAll('[data-prpane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.prpane === prodSub); });
    };
  }

  var evidence = document.getElementById('openEvidenceWorkspace');
  if (evidence) evidence.onclick = function () {
    var tab = document.querySelector('[data-tab="rules"]');
    if (!tab) return;
    document.getElementById('tab-rules').dataset.openEvidence = 'true';
    tab.click();
  };

  var madd = document.getElementById('madd');
  if (madd) madd.onclick = function () {
    var list = activeModels();
    list.push(newBlankModel(list.length));
    openModelIdx = list.length - 1;
    markModelDirty(); draw(el);
  };
  var msave = document.getElementById('msave');
  if (msave) msave.onclick = function () {
    if (merrEl()) merrEl().textContent = '';
    var list = activeModels();
    if (openModelIdx >= 0 && list[openModelIdx]) list[openModelIdx] = readModelFromEditor(el, list[openModelIdx]);
    for (var i = 0; i < list.length; i++) {
      var miss = modelMiss(list[i]);
      if (miss.length) {
        openModelIdx = i; draw(el);
        if (merrEl()) merrEl().textContent = '第 ' + (i + 1) + ' 款待补：' + miss.slice(0, 6).join('、');
        return;
      }
    }
    msave.disabled = true;
    var req = useSiteOnly()
      ? api('/api/admin/products/overrides', { method: 'PUT', body: JSON.stringify({
        expectedVersion: S.summary.overrides.version, overrides: { items: items, siteOnly: siteOnly }
      }) })
      : api('/api/admin/products/local', { method: 'PUT', body: JSON.stringify({
        expectedVersion: S.summary.localVersion, products: localModels
      }) });
    req.then(function () { modelDirty = false; toast('机型库已保存：' + list.length + ' 款'); renderProducts(); })
      .catch(function (e) { if (merrEl()) merrEl().textContent = e.message; })
      .finally(function () { msave.disabled = false; });
  };

  function doSync(dryRun) {
    var out = document.getElementById('psync-out');
    var src = document.getElementById('psync-source').value;
    var body = { dryRun: dryRun, source: src };
    if (src === 'fixture') body.fixture = document.getElementById('psync-fixture').value;
    out.classList.remove('is-hidden'); out.innerHTML = '<p class="hint">' + (dryRun ? '预演中…' : '同步中…') + '</p>';
    api('/api/admin/products/sync', { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { lastSync = r; S.summary = null; prodSub = 'sync'; renderProducts(); if (!dryRun) toast('同步完成：' + r.count + ' 条'); })
      .catch(function (e) { lastSync = { ok: false, code: 'REQUEST', error: e.message }; out.classList.remove('is-hidden'); out.innerHTML = syncHtml(lastSync); });
  }
  document.getElementById('psync-dry').onclick = function () { doSync(true); };
  document.getElementById('psync-apply').onclick = function () {
    if (!confirm('正式同步会用主库快照替换 base，官网差异保留。继续？')) return;
    doSync(false);
  };
  var rb = document.getElementById('prollback');
  if (rb) rb.onclick = function () {
    var name = document.getElementById('phistory').value;
    if (!confirm('回滚 base 到 ' + name + '？')) return;
    api('/api/admin/products/rollback', { method: 'POST', body: JSON.stringify({ name: name }) })
      .then(function (r) { lastSync = { ok: true, written: true, source: 'history', count: r.count, diff: {} }; prodSub = 'sync'; renderProducts(); toast('已回滚：' + r.count + ' 条'); })
      .catch(function (e) { toast('回滚失败：' + e.message); });
  };
  document.getElementById('psave').onclick = function () {
    errEl().textContent = '';
    api('/api/admin/products/overrides', { method: 'PUT', body: JSON.stringify({
      expectedVersion: S.summary.overrides.version, overrides: { items: items, siteOnly: siteOnly }
    }) })
      .then(function (r) { toast('官网差异已保存：' + r.items + ' 条'); renderProducts(); })
      .catch(function (e) { errEl().textContent = e.message; });
  };

  el.onclick = function (ev) {
    var ml = ev.target.closest ? ev.target.closest('[data-mltab]') : null;
    if (ml) {
      modelLang = ml.dataset.mltab;
      el.querySelectorAll('[data-mltab]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.mltab === modelLang); });
      el.querySelectorAll('[data-mlpane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.mlpane === modelLang); });
      return;
    }

    var mb = ev.target.closest ? ev.target.closest('[data-mact]') : null;
    if (mb) {
      var list = activeModels(), mi = +mb.dataset.mi, mact = mb.dataset.mact;
      if (mact === 'edit') { openModelIdx = mi; draw(el); }
      else if (mact === 'close') { openModelIdx = -1; draw(el); }
      else if (mact === 'vis' && list[mi]) { list[mi].visible = !(list[mi].visible !== false); markModelDirty(); draw(el); }
      else if (mact === 'dup' && list[mi]) {
        var copy = JSON.parse(JSON.stringify(list[mi]));
        copy.id = 'P-model-' + Date.now().toString(36) + '-' + (list.length + 1);
        copy.sku = copy.id; copy.sourceSkuId = copy.id;
        if (copy.name && copy.name.zh) copy.name.zh += '（副本）';
        list.splice(mi + 1, 0, copy); openModelIdx = mi + 1; markModelDirty(); draw(el);
      } else if (mact === 'del' && list[mi]) {
        if (!confirm('删除机型「' + (nm(list[mi].name) || list[mi].id) + '」？保存后生效。')) return;
        list.splice(mi, 1); openModelIdx = -1; markModelDirty(); draw(el);
      } else if (mact === 'filllang' && list[mi]) {
        var cur = list[mi];
        I18N.forEach(function (F) {
          var f = F[0];
          cur[f] = (cur[f] && typeof cur[f] === 'object') ? cur[f] : { zh: nm(cur[f]), en: '', ja: '' };
          if (cur[f].zh) { if (!cur[f].en) cur[f].en = cur[f].zh; if (!cur[f].ja) cur[f].ja = cur[f].zh; }
        });
        markModelDirty(); draw(el); toast('已用中文补齐空白英/日字段');
      }
      return;
    }

    var b = ev.target.closest ? ev.target.closest('[data-pact]') : null;
    if (!b) return;
    var act = b.dataset.pact, key = b.dataset.key || '';
    if (act === 'edit') { openKey = key; draw(el); }
    else if (act === 'close') { openKey = ''; draw(el); }
    else if (act === 'restore') {
      if (!confirm('清除这条的全部官网差异，恢复主库值？')) return;
      delete items[key]; markDirty(); draw(el);
    } else if (act === 'vis') {
      var row = rowOf(key); if (!row) return;
      var want = JSON.parse(JSON.stringify(row.effective)); want.visible = !row.visible;
      setWant(key, want); markDirty(); draw(el);
    } else if (act === 'droporph') { delete items[key]; markDirty(); draw(el); }
  };

  el.onchange = function (ev) {
    var t = ev.target;
    if (t.dataset.modelFilter) {
      modelFilter[t.dataset.modelFilter] = t.value;
      applyModelFilters(el);
      return;
    }
    if ((t.dataset.mf || t.dataset.commercial) && openModelIdx >= 0) {
      var list = activeModels();
      if (list[openModelIdx]) { list[openModelIdx] = readModelFromEditor(el, list[openModelIdx]); markModelDirty(); }
      return;
    }
    if (!t.dataset || !t.dataset.pf || !openKey) return;
    var row = rowOf(openKey); if (!row) return;
    setWant(openKey, wantFromEditor(el, row));
    markDirty();
    var cell = el.querySelector('[data-pstat="' + openKey + '"]');
    if (cell) cell.innerHTML = items[openKey] ? chip('info', '已覆盖') : '';
  };
}
