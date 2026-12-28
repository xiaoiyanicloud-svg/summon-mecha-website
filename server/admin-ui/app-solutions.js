/* ── 场景与机型：紧凑摘要列表 + 按需展开抽屉 + 三语分段 ── */
import { api, esc, toast } from './app-core.js';

var ARTS = ['custom', 'retail', 'hotel', 'events', 'tourism', 'edu', 'enterprise', 'humanoid', 'service', 'ai', 'industrial'];
var MARKET_LABELS = { all: '全部地区', US: '仅美国', global: '仅全球', hidden: '已下架' };
var solData = [], solDirty = false, solFilter = 'all', solImages = [], solModelOpts = [], solHist = [], solIsCustom = false;
var openSolIdx = -1, solVersion;
var solLangMap = {};

export function renderSolutions() {
  var el = document.getElementById('tab-solutions');
  el.innerHTML = '<p class="hint">加载中…</p>';
  Promise.all([
    api('/api/admin/solutions'),
    api('/api/admin/solutions/history').catch(function () { return { history: [] }; }),
    api('/api/admin/assets/images').catch(function () { return { images: [] }; }),
    api('/api/admin/products').catch(function () { return { products: [], localProducts: [], siteOnly: [] }; }),
  ]).then(function (all) {
    var r = all[0];
    solHist = (all[1] && all[1].history) || [];
    solImages = (all[2] && all[2].images) || [];
    solModelOpts = collectModelNames(all[3], r.solutions || []);
    solData = r.solutions;
    solVersion = r.version;
    solIsCustom = !!r.isCustom;
    drawSol(el, solIsCustom, solHist);
  }).catch(function (e) { el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}

function collectModelNames(prodRes, sols) {
  var seen = {}, out = [];
  function push(s) { var v = String(s || '').trim(); if (!v || seen[v]) return; seen[v] = true; out.push(v); }
  function nameOf(x) { return typeof x === 'string' ? x : ((x && (x.zh || x.en || x.ja)) || ''); }
  if (prodRes) {
    (prodRes.localProducts || []).forEach(function (p) { push(nameOf(p.name)); });
    (prodRes.siteOnly || []).forEach(function (p) { push(nameOf(p.name)); });
    (prodRes.products || []).forEach(function (p) { push(nameOf(p.effective && p.effective.name || p.name)); });
  }
  (sols || []).forEach(function (c) { if (c.robot) push(nameOf(c.name)); });
  return out;
}

function solLangMiss(c) {
  var miss = [];
  [['zh', '中文名', '中文描述'], ['en', '英文名', '英文描述'], ['ja', '日文名', '日文描述']].forEach(function (L) {
    if (!(c.name && c.name[L[0]])) miss.push(L[1]);
    if (!(c.desc && c.desc[L[0]])) miss.push(L[2]);
  });
  return miss;
}

function solMatchesFilter(c) {
  if (solFilter === 'scenario') return !c.robot;
  if (solFilter === 'robot') return !!c.robot;
  if (solFilter === 'hidden') return c.market === 'hidden';
  return true;
}

function solMarkDirty() {
  solDirty = true;
  var b = document.getElementById('solsave');
  if (b) { b.textContent = '保存发布 ●'; b.classList.add('btn--dirty'); }
}

function imgSrcOf(v) {
  if (!v || !/^assets\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:jpe?g|png|webp)$/.test(v)) return '';
  return '/' + v;
}

function solPreview(i) {
  var box = document.querySelector('[data-prevbox="' + i + '"]');
  if (!box) return;
  var img = box.querySelector('img'), hint = box.querySelector('.sol-preview__empty');
  var inp = document.querySelector('[data-sol="' + i + '"][data-f="img"]');
  var v = inp ? inp.value.trim() : '';
  var src = imgSrcOf(v);
  var thumb = document.querySelector('[data-solcard="' + i + '"] .acc-thumb');
  if (thumb && (!!src !== (thumb.tagName === 'IMG'))) {
    var next = document.createElement(src ? 'img' : 'span');
    next.className = src ? 'acc-thumb' : 'acc-thumb acc-thumb--empty';
    if (src) next.alt = ''; else next.textContent = '无图';
    thumb.replaceWith(next);
    thumb = next;
  }
  img.classList.toggle('is-hidden', !src);
  hint.classList.toggle('is-visible', !src);
  if (!src) {
    img.removeAttribute('src');
    hint.textContent = v ? '请填写站内图片路径或从图库选择' : '无图 · 使用内置视觉';
    return;
  }
  img.src = src;
  if (thumb) thumb.src = src;
}

function cardSelect(i, field, label, value, options) {
  var entries = Object.entries(options).map(function (pair) {
    return '<option value="' + pair[0] + '"' + (pair[0] === value ? ' selected' : '') + '>' + pair[1] + '</option>';
  });
  return '<label>' + label + '<select class="w-full" data-sol="' + i + '" data-f="' + field + '">' + entries.join('') + '</select></label>';
}

function showOrder() {
  var el = document.getElementById('solOrder');
  if (!el) return;
  var visible = solData.filter(function (c) { return !c.market || c.market === 'all' || c.market === 'US'; });
  visible.sort(function (a, b) { return (a.usRank || 99) - (b.usRank || 99); });
  var groups = [false, true].map(function (robot) {
    return visible.filter(function (c) { return !!c.robot === robot; }).map(function (c) { return (c.name && c.name.zh) || '未命名'; }).join(' → ') || '—';
  });
  el.textContent = '美国场景 · ' + groups[0] + ' ｜ 美国机型 · ' + groups[1];
}

function drawSol(el, isCustom, hist) {
  hist = hist || solHist || [];
  function f(i, c, field, lg, ph) {
    return '<input data-sol="' + i + '" data-f="' + field + '" data-lg="' + lg + '" class="w-full" value="' + esc((c[field] && c[field][lg]) || '') + '" placeholder="' + ph + '"/>';
  }
  var nScenario = solData.filter(function (c) { return !c.robot; }).length;
  var nRobot = solData.filter(function (c) { return !!c.robot; }).length;
  var nHidden = solData.filter(function (c) { return c.market === 'hidden'; }).length;

  var h = '<div class="toolbar toolbar--sticky">'
    + '<div class="filter-bar mb-0" id="solFilters">'
    + [['all', '全部 (' + solData.length + ')'], ['scenario', '场景方案 (' + nScenario + ')'], ['robot', '机器人机型 (' + nRobot + ')'], ['hidden', '已下架 (' + nHidden + ')']].map(function (p) {
      return '<button type="button" class="filter-pill' + (solFilter === p[0] ? ' is-active' : '') + '" data-filter="' + p[0] + '">' + p[1] + '</button>';
    }).join('')
    + '</div>'
    + '<span class="toolbar__group"><span id="solerr" class="danger-small"></span>'
    + '<button type="button" class="btn btn--ghost" id="soladd">＋ 新增场景</button>'
    + '<button type="button" class="btn btn--ghost" id="soladdRobot">＋ 新增机型</button>'
    + '<button type="button" class="btn' + (solDirty ? ' btn--dirty' : '') + '" id="solsave">' + (solDirty ? '保存发布 ●' : '保存发布') + '</button></span></div>';

  h += '<details class="fold"><summary class="fold__sum">排序预览 · 历史版本回滚 · 恢复内置</summary><div class="fold__body">'
    + '<p id="solOrder" class="hint mb-10"></p>'
    + '<div class="row row--between row--wrap">'
    + '<span class="muted-small">' + (isCustom ? '当前为自定义配置 · <button type="button" id="solreset" class="btn-link">恢复内置默认</button>' : '当前为内置默认配置') + '</span>'
    + (hist.length
      ? '<span class="toolbar__group"><select id="solHistSel" class="fixed-200">'
        + hist.map(function (x) { return '<option value="' + esc(x.name) + '">' + esc((x.savedAt || '').slice(0, 19).replace('T', ' ')) + '（' + esc(x.count) + ' 张）</option>'; }).join('')
        + '</select><button type="button" class="btn btn--ghost btn--sm" id="solRollback">回滚此版本</button></span>'
      : '<span class="hint">暂无历史快照</span>')
    + '</div></div></details>';

  var imgOpts = '<option value="">从站内图库快速选择…</option>' + solImages.map(function (p) {
    return '<option value="' + esc(p) + '">' + esc(p.replace(/^assets\/img\//, '')) + '</option>';
  }).join('');
  var modelOpts = '<option value="">从机型库追加…</option>' + solModelOpts.map(function (m) {
    return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
  }).join('');

  solData.forEach(function (c, i) {
    var miss = solLangMiss(c);
    var name = (c.name && c.name.zh) || '（未命名）';
    var mk = c.market || 'all';
    var isOpen = openSolIdx === i;
    var activeLg = solLangMap[i] || 'zh';
    var hiddenCls = solMatchesFilter(c) ? '' : ' is-hidden';
    var modelsVal = Array.isArray(c.models) ? c.models.join(', ') : '';
    var thumb = c.img
      ? '<img class="acc-thumb" src="' + esc(imgSrcOf(c.img)) + '" alt=""/>'
      : '<span class="acc-thumb acc-thumb--empty">无图</span>';

    h += '<fieldset class="rule-card acc-card' + (isOpen ? ' is-open' : '') + hiddenCls + '" data-solcard="' + i + '">'
      + '<div class="acc-head">'
      + '<div class="acc-head__main">'
      + thumb
      + '<div class="acc-meta">'
      + '<span class="acc-title" data-solname="' + i + '">' + esc(name) + '</span>'
      + '<div class="acc-sub">'
      + '<span class="chip ' + (c.robot ? 'chip--info' : 'chip--muted') + '" data-solkind="' + i + '">' + (c.robot ? '机器人机型' : '场景方案') + '</span>'
      + '<span class="chip ' + (mk === 'hidden' ? 'chip--warn' : 'chip--success') + '" data-solmk="' + i + '">' + (MARKET_LABELS[mk] || mk) + '</span>'
      + (c.id ? '<code>' + esc(c.id) + '</code>' : '')
      + '</div></div></div>'
      + '<span class="toolbar__group">'
      + '<span data-solmiss="' + i + '" class="miss ' + (miss.length ? 'is-warn' : 'is-ok') + '">' + (miss.length ? '待补 ' + miss.length + ' 项' : '三语完整 ✓') + '</span>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-act="toggle" data-i="' + i + '">' + (isOpen ? '收起' : '编辑') + '</button>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-act="dup" data-i="' + i + '">复制</button>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-act="mv" data-i="' + i + '" data-d="-1" title="上移">↑</button>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-act="mv" data-i="' + i + '" data-d="1" title="下移">↓</button>'
      + '<button type="button" class="btn btn--danger btn--sm" data-act="del" data-i="' + i + '">删除</button>'
      + '</span></div>';

    h += '<div class="acc-body"><div class="sol-card__body">';
    /* 左：三语切换标签 + 关联推荐机型 */
    h += '<div class="sol-main">'
      + '<div class="row row--between row--wrap mb-6">'
      + '<div class="lang-tabs">'
      + [['zh', '中文'], ['en', 'English'], ['ja', '日本語']].map(function (L) {
        return '<button type="button" class="lang-tab' + (activeLg === L[0] ? ' is-active' : '') + '" data-sol-ltab="' + i + '" data-lg="' + L[0] + '">' + L[1] + '</button>';
      }).join('')
      + '</div>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-act="filllang" data-i="' + i + '">中文补齐英/日</button>'
      + '</div>';
    [['zh', '中文名称', '如 商业零售 · Retail', '中文描述，一句说清价值'], ['en', 'English name', 'Tag in English', 'English description'], ['ja', '日本語名', 'ラベル', '説明文']].forEach(function (L) {
      var lg = L[0];
      h += '<div class="lang-pane' + (activeLg === lg ? ' is-active' : '') + '" data-sol-lpane="' + i + '" data-lg="' + lg + '">'
        + '<div class="sol-section">'
        + '<label class="form-field mb-6">名称<input data-sol="' + i + '" data-f="name" data-lg="' + lg + '" class="w-full" value="' + esc((c.name && c.name[lg]) || '') + '" placeholder="' + L[1] + '"/></label>'
        + '<label class="form-field mb-6">标签<input data-sol="' + i + '" data-f="tag" data-lg="' + lg + '" class="w-full" value="' + esc((c.tag && c.tag[lg]) || '') + '" placeholder="' + L[2] + '"/></label>'
        + '<label class="form-field">描述<input data-sol="' + i + '" data-f="desc" data-lg="' + lg + '" class="w-full" value="' + esc((c.desc && c.desc[lg]) || '') + '" placeholder="' + L[3] + '"/></label>'
        + '<label class="form-field mt-6">图片说明（可选，留空用卡片名称）<input maxlength="160" data-sol="' + i + '" data-f="alt" data-lg="' + lg + '" class="w-full" value="' + esc((c.alt && c.alt[lg]) || '') + '" placeholder="描述图片中的设备、任务或场景"/></label>'
        + '</div></div>';
    });
    h += '<div class="sol-section mt-10">'
      + '<div class="sol-label">关联推荐机型（可选，逗号分隔，最多 12 个）</div>'
      + '<div class="rule-row"><input data-sol="' + i + '" data-f="models" class="w-full" value="' + esc(modelsVal) + '" placeholder="如：人形机器人 G1, 迎宾服务机器人"/></div>'
      + (solModelOpts.length ? '<div class="sol-picker-row"><select data-sol-addmodel="' + i + '">' + modelOpts + '</select></div>' : '')
      + '</div></div>';

    /* 右：预览 + 图库 + 展示元数据 */
    h += '<div class="sol-side">'
      + '<div class="sol-preview" data-prevbox="' + i + '">'
      + '<img data-prev="' + i + '" class="sol-preview__img" alt="预览"/>'
      + '<div class="sol-preview__empty">无图 · 使用内置视觉</div>'
      + '<div class="sol-preview__note"><div class="sol-label">图片路径（换图会清空旧图说明）</div>'
      + '<input data-sol="' + i + '" data-f="img" class="w-full" value="' + esc(c.img || '') + '" placeholder="assets/img/xx.webp"/>'
      + (solImages.length ? '<div class="sol-picker-row"><select data-sol-pick="' + i + '">' + imgOpts + '</select></div>' : '')
      + '</div></div>'
      + '<div class="sol-visual">'
      + '<label>卡片 ID<input class="w-full" data-sol="' + i + '" data-f="id" value="' + esc(c.id || '') + '"' + (c.id ? ' readonly' : '') + '></label>'
      + cardSelect(i, 'market', '展示地区', mk, { all: '全部', US: '仅美国', global: '仅全球默认', hidden: '下架' })
      + '<label>美国排序（1–99）<input type="number" min="1" max="99" class="w-full" data-sol="' + i + '" data-f="usRank" value="' + esc(String(c.usRank || '')) + '"></label>'
      + cardSelect(i, 'flow', '小召首问', c.flow || '', { '': '自动', rent: '租赁', buy: '选购', skills: '技能升级', develop: '开发', parts: '配件', support: '运维', events: '展会', enterprise: '活动', education: '教育', cleaning: '清洁', retail: '零售', warehouse: '仓储', hospitality: '酒店', restaurant: '餐饮', automation: '工业', healthcare: '医疗配送', other: '其他' })
      + cardSelect(i, 'action', '按钮', c.action || '', { '': '自动', ask: '咨询方案', check: '评估兼容性', plan: '策划活动', lab: '规划实验室', device: '咨询机型' })
      + cardSelect(i, 'type', '服务模式', c.type || 'rent', { rent: '可租', sale: '可售', custom: '可定制' })
      + cardSelect(i, 'art', '内置视觉', c.art || 'custom', ARTS.reduce(function (m, a) { m[a] = a; return m; }, {}))
      + '<label class="sol-check"><input type="checkbox" data-sol="' + i + '" data-f="assessment"' + (c.assessment ? ' checked' : '') + '>仅咨询评估（隐藏角标）</label>'
      + '<label class="sol-check"><input type="checkbox" data-sol="' + i + '" data-f="robot"' + (c.robot ? ' checked' : '') + '>归入机器人机型矩阵</label>'
      + '</div></div></div></div></fieldset>';
  });

  el.innerHTML = h;
  showOrder();

  solData.forEach(function (c, i) {
    var img = el.querySelector('[data-prev="' + i + '"]');
    if (!img) return;
    img.addEventListener('error', function () {
      if (!img.getAttribute('src')) return;
      var hint = img.nextElementSibling;
      img.classList.add('is-hidden');
      hint.classList.add('is-visible');
      hint.textContent = '无法加载图片，请检查路径或从图库选择';
    });
    solPreview(i);
  });

  var filterBar = document.getElementById('solFilters');
  if (filterBar) {
    filterBar.onclick = function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-filter]') : null;
      if (!b) return;
      solFilter = b.dataset.filter;
      filterBar.querySelectorAll('[data-filter]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.filter === solFilter); });
      solData.forEach(function (c, idx) {
        var card = el.querySelector('[data-solcard="' + idx + '"]');
        if (card) card.classList.toggle('is-hidden', !solMatchesFilter(c));
      });
    };
  }

  el.querySelectorAll('[data-sol-pick]').forEach(function (sel) {
    sel.addEventListener('change', function () {
      var i = +sel.dataset.solPick;
      if (!solData[i] || !sel.value) return;
      var inp = el.querySelector('[data-sol="' + i + '"][data-f="img"]');
      if (inp) {
        inp.value = sel.value;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      sel.value = '';
    });
  });

  el.querySelectorAll('[data-sol-addmodel]').forEach(function (sel) {
    sel.addEventListener('change', function () {
      var i = +sel.dataset.solAddmodel;
      var v = sel.value; sel.value = '';
      if (!solData[i] || !v) return;
      var list = Array.isArray(solData[i].models) ? solData[i].models.slice() : [];
      if (list.indexOf(v) < 0 && list.length < 12) list.push(v);
      solData[i].models = list;
      var inp = el.querySelector('[data-sol="' + i + '"][data-f="models"]');
      if (inp) inp.value = list.join(', ');
      solMarkDirty();
    });
  });

  el.querySelectorAll('[data-sol]').forEach(function (inp) {
    inp.addEventListener('input', function () {
      var i = +inp.dataset.sol, f = inp.dataset.f, lg = inp.dataset.lg;
      if (!solData[i]) return;
      if (inp.type === 'checkbox') {
        solData[i][f] = inp.checked;
        if (f === 'robot') {
          var kb = el.querySelector('[data-solkind="' + i + '"]');
          if (kb) { kb.textContent = inp.checked ? '机器人机型' : '场景方案'; kb.className = 'chip ' + (inp.checked ? 'chip--info' : 'chip--muted'); }
        }
        showOrder(); solMarkDirty(); return;
      }
      if (f === 'models') {
        var arr = inp.value.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
        if (arr.length) solData[i].models = arr; else delete solData[i].models;
        solMarkDirty(); return;
      }
      if (f === 'img' && inp.value.trim() !== solData[i].img && solData[i].alt) {
        // 更换图片时移除旧图说明，避免给新图沿用完全不同的描述。
        delete solData[i].alt;
        el.querySelectorAll('[data-sol="' + i + '"][data-f="alt"]').forEach(function (field) { field.value = ''; });
      }
      if (lg) { solData[i][f] = solData[i][f] || {}; solData[i][f][lg] = inp.value; }
      else if (!inp.value && ['usRank', 'flow', 'action', 'id'].includes(f)) delete solData[i][f];
      else solData[i][f] = f === 'usRank' ? Number(inp.value) : inp.value.trim();

      if (f === 'market') {
        var mk = solData[i].market || 'all';
        var mb = el.querySelector('[data-solmk="' + i + '"]');
        if (mb) { mb.textContent = MARKET_LABELS[mk] || mk; mb.className = 'chip ' + (mk === 'hidden' ? 'chip--warn' : 'chip--success'); }
      }
      showOrder();
      if (f === 'img') solPreview(i);
      if (lg === 'zh' && f === 'name') {
        var nm = el.querySelector('[data-solname="' + i + '"]');
        if (nm) nm.textContent = inp.value || '（未命名）';
      }
      var miss = solLangMiss(solData[i]);
      var badge = el.querySelector('[data-solmiss="' + i + '"]');
      if (badge) {
        badge.textContent = miss.length ? '待补 ' + miss.length + ' 项' : '三语完整 ✓';
        badge.classList.toggle('is-warn', !!miss.length);
        badge.classList.toggle('is-ok', !miss.length);
      }
      solMarkDirty();
    });
  });

  el.onclick = function (ev) {
    var lt = ev.target.closest ? ev.target.closest('[data-sol-ltab]') : null;
    if (lt) {
      var ci = +lt.dataset.solLtab, lg = lt.dataset.lg;
      solLangMap[ci] = lg;
      el.querySelectorAll('[data-sol-ltab="' + ci + '"]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.lg === lg); });
      el.querySelectorAll('[data-sol-lpane="' + ci + '"]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.lg === lg); });
      return;
    }
    var b = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!b) return;
    var i = +b.dataset.i, act = b.dataset.act;
    if (act === 'toggle') {
      openSolIdx = openSolIdx === i ? -1 : i;
      el.querySelectorAll('[data-solcard]').forEach(function (card) {
        var ci = +card.dataset.solcard;
        var open = ci === openSolIdx;
        card.classList.toggle('is-open', open);
        var tb = card.querySelector('[data-act="toggle"]');
        if (tb) tb.textContent = open ? '收起' : '编辑';
      });
    } else if (act === 'mv') {
      var j = i + (+b.dataset.d);
      if (j < 0 || j >= solData.length) return;
      var t = solData[i]; solData[i] = solData[j]; solData[j] = t;
      openSolIdx = openSolIdx === i ? j : (openSolIdx === j ? i : openSolIdx);
      drawSol(el, isCustom, hist); solMarkDirty();
    } else if (act === 'del') {
      if (!confirm('删除卡片「' + ((solData[i].name && solData[i].name.zh) || '未命名') + '」？保存后生效。')) return;
      solData.splice(i, 1); openSolIdx = -1;
      drawSol(el, isCustom, hist); solMarkDirty();
    } else if (act === 'dup') {
      var copy = JSON.parse(JSON.stringify(solData[i]));
      delete copy.id;
      if (copy.name && copy.name.zh) copy.name.zh += '（副本）';
      solData.splice(i + 1, 0, copy);
      openSolIdx = i + 1;
      drawSol(el, isCustom, hist); solMarkDirty();
      toast('已复制卡片，修改后记得保存');
    } else if (act === 'filllang') {
      var c = solData[i];
      ['name', 'tag', 'desc'].forEach(function (fld) {
        c[fld] = c[fld] || {};
        var z = c[fld].zh || '';
        if (z) { if (!c[fld].en) c[fld].en = z; if (!c[fld].ja) c[fld].ja = z; }
      });
      drawSol(el, isCustom, hist); solMarkDirty();
      toast('已用中文补齐空白英/日字段');
    }
  };

  document.getElementById('soladd').onclick = function () {
    solFilter = 'all';
    solData.push({
      market: 'all', assessment: true, type: 'rent', robot: false, action: 'ask', flow: 'other',
      art: 'enterprise', img: 'assets/img/sol-enterprise.webp',
      tag: { zh: '场景方案', en: 'Solution', ja: 'ソリューション' },
      name: { zh: '', en: '', ja: '' }, desc: { zh: '', en: '', ja: '' },
    });
    openSolIdx = solData.length - 1;
    drawSol(el, isCustom, hist); solMarkDirty();
    window.scrollTo(0, document.body.scrollHeight);
  };

  document.getElementById('soladdRobot').onclick = function () {
    solFilter = 'all';
    solData.push({
      market: 'all', assessment: false, type: 'rent', robot: true, action: 'device', flow: 'buy',
      art: 'humanoid', img: 'assets/img/eco-humanoid.webp',
      tag: { zh: '机器人矩阵 · Robots', en: 'Robot Matrix · Robots', ja: 'ロボットマトリクス · Robots' },
      name: { zh: '', en: '', ja: '' }, desc: { zh: '', en: '', ja: '' },
    });
    openSolIdx = solData.length - 1;
    drawSol(el, isCustom, hist); solMarkDirty();
    window.scrollTo(0, document.body.scrollHeight);
  };

  document.getElementById('solsave').onclick = function () {
    var errEl = document.getElementById('solerr'); errEl.textContent = '';
    var missAll = [];
    solData.forEach(function (c, i) { var m = solLangMiss(c); if (m.length) missAll.push('第 ' + (i + 1) + ' 张缺 ' + m.join('、')); });
    if (missAll.length) { errEl.textContent = '三种语言都要填：' + missAll.join('；'); return; }
    solData.forEach(function (c) {
      if (!c.id) c.id = (c.robot ? 'robot-' : 'card-') + crypto.getRandomValues(new Uint32Array(2)).join('-');
      if (Array.isArray(c.models) && !c.models.length) delete c.models;
    });
    const save = document.getElementById('solsave');
    save.disabled = true;
    api('/api/admin/solutions', { method: 'PUT', body: JSON.stringify({ solutions: solData, version: solVersion }) })
      .then(function () {
        toast('场景方案已保存，前台已生效'); solDirty = false;
        var b = document.getElementById('solsave'); b.textContent = '保存发布'; b.classList.remove('btn--dirty');
        renderSolutions();
      })
      .catch(function (e) { errEl.textContent = e.message; save.disabled = false; });
  };
  var rs = document.getElementById('solreset');
  if (rs) rs.onclick = function () {
    if (!confirm('恢复为内置默认卡片？当前自定义将被覆盖。')) return;
    rs.disabled = true;
    api('/api/admin/solutions', { method: 'PUT', body: JSON.stringify({ solutions: [], version: solVersion }) })
      .then(function () { toast('已恢复内置默认'); solDirty = false; openSolIdx = -1; renderSolutions(); })
      .catch(function (e) { toast(e.message); rs.disabled = false; });
  };
  var rb = document.getElementById('solRollback');
  if (rb) rb.onclick = function () {
    var sel = document.getElementById('solHistSel'); if (!sel || !sel.value) return;
    if (!confirm('确认回滚到历史版本 ' + sel.value + '？当前版本会自动保留为快照。')) return;
    rb.disabled = true;
    api('/api/admin/solutions/rollback', { method: 'POST', body: JSON.stringify({ name: sel.value, version: solVersion }) })
      .then(function () { toast('已回滚到历史版本'); solDirty = false; openSolIdx = -1; renderSolutions(); })
      .catch(function (e) { toast(e.message); rb.disabled = false; });
  };
}
