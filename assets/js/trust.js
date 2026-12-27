/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — trust.js
   文档页（信任 / 隐私 / 条款 / SLA）专用脚本。

   为什么单独一个文件：这四个页面不加载 main.js —— main.js 顶层无保护地访问
   #burger / #summonForm / #modal 等首页专属元素，少一个就整文件停摆，连页脚
   邮箱都填不上。所以页脚填充、公告条、AI 披露收窄在这里各实现一份。

   数据来源：GET /api/settings（公开只读，无鉴权）。所有事实值在 HTML 里出厂带
   hidden，配置存在才取消隐藏 —— 未配置就整块消失，永远不显示假数据。
   后端不可达时静默降级：静态内容完整可读，不出现任何错误态。
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* 配置未加载完成前保持 null —— 所有渲染都以此为准，避免「空配置」与
     「没配置」被混为一谈。 */
  var settings = null;

  /* ══ 取值 ══ */

  /* 'trust.entity.legalName' → settings.trust.entity.legalName */
  function get(path) {
    var cur = settings;
    var parts = String(path || '').split('.');
    for (var i = 0; i < parts.length; i++) {
      if (!cur || typeof cur !== 'object') return '';
      cur = cur[parts[i]];
    }
    return cur;
  }

  /* 事实值可以是字符串，也可以是 {zh,en,ja} 三语对象。
     空串、空对象、数组一律视为「未配置」。 */
  function pick(v) {
    if (typeof v === 'string') return v.trim();
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      var s = window.I18N ? window.I18N.pick(v) : (v.zh || v.en || '');
      return typeof s === 'string' ? s.trim() : '';
    }
    return '';
  }

  /* 外链白名单：配置值只允许这几种协议，防止 javascript: 之类被写进 href。 */
  function safeUrl(u) {
    return /^(https?:|mailto:|tel:|\/)/i.test(u) ? u : '';
  }

  function rowsOf(v) {
    return Array.isArray(v) ? v.filter(function (it) { return it && typeof it === 'object'; }) : [];
  }

  /* ══ 渲染 ══ */

  /* 单值槽位：<div class="fact" data-fact="trust.entity.legalName" hidden> */
  function renderFacts() {
    $$('[data-fact]').forEach(function (el) {
      var val = pick(get(el.getAttribute('data-fact')));
      if (!val) {
        if (!el.hasAttribute('data-static-default')) el.hidden = true;
        return;
      }
      var v = $('.fact__v', el);
      if (v) v.textContent = val; else el.textContent = val;
      el.hidden = false;
    });
  }

  /* 列表槽位：宿主 [data-fact-list="cases"] 内含 <template>，
     模板里每个字段标 data-f="字段名"（相对条目），可选 data-f-href="字段名" 取链接。
     整条字段全空的行会被跳过，不产生空卡片。 */
  function renderLists() {
    $$('[data-fact-list]').forEach(function (host) {
      var tpl = $('template', host);
      /* 先清掉上一轮渲染的行，保证 langchange 重渲染是幂等的 */
      $$('[data-row]', host).forEach(function (n) { n.parentNode.removeChild(n); });
      if (!tpl) { host.hidden = true; return; }

      var items = rowsOf(get(host.getAttribute('data-fact-list')));
      var staticRows = $$('[data-static-row]', host);
      if (items.length === 0 && staticRows.length > 0) {
        host.hidden = false;
        return;
      }
      staticRows.forEach(function (n) { n.parentNode.removeChild(n); });
      var rendered = 0;

      items.forEach(function (item) {
        var row = tpl.content.cloneNode(true);
        var anyFilled = false;

        /* <template> 的内容不在 document 树里，i18n.js 的 apply() 用
           document.querySelectorAll 遍历不到它 —— 模板内的标签必须在这里自己翻译。
           每次 langchange 都会重跑 renderAll → renderLists 重新克隆，所以三语仍然同步。 */
        if (window.I18N) {
          $$('[data-i18n]', row).forEach(function (n) {
            n.textContent = window.I18N.t(n.getAttribute('data-i18n'));
          });
        }

        $$('[data-f]', row).forEach(function (f) {
          var val = pick(item[f.getAttribute('data-f')]);
          var hrefKey = f.getAttribute('data-f-href');
          var href = hrefKey ? safeUrl(pick(item[hrefKey])) : '';

          /* 需要链接的字段：label 或 url 缺一就不显示（避免半截死链） */
          if (hrefKey ? (!val || !href) : !val) { f.hidden = true; return; }

          anyFilled = true;
          f.textContent = val;
          if (hrefKey) f.setAttribute('href', href);
        });

        /* 标签+值同行的结构：值没了就把整行（含标签）一起隐藏，
           否则会留下「行业：」这种只剩标签的空行。 */
        $$('[data-f-wrap]', row).forEach(function (w) {
          var hasVisible = $$('[data-f]', w).some(function (f) { return !f.hidden; });
          w.hidden = !hasVisible;
        });

        if (!anyFilled) return;
        var root = row.firstElementChild;
        if (!root) return;
        root.setAttribute('data-row', '');
        host.appendChild(row);
        rendered++;
      });

      host.hidden = rendered === 0;
    });
  }

  /* 分组与「待补充」提示：
     一组里没有任何可见事实时整组隐藏；只要有任意一组被隐藏，
     就显示中性兜底说明（绝不出现「XX：____」这种半截占位）。 */
  function updateGroups() {
    var anyHidden = false;
    $$('[data-fact-group]').forEach(function (g) {
      var visible = $$('[data-fact]', g).filter(function (n) { return !n.hidden; }).length +
                    $$('[data-row], [data-static-row]', g).length;
      g.hidden = visible === 0;
      if (visible === 0) anyHidden = true;
    });
    var pend = $('[data-fact-pending]');
    if (pend) pend.hidden = !anyHidden;
  }

  /* 页脚 / 公告条 / AI 披露 —— 与 main.js loadSiteSettings 同口径，
     文档页无法复用 main.js，所以这里独立实现。 */
  function renderChrome() {
    var s = settings || {};
    var c = s.contact || {};

    var eb = $('#siteEmailBiz');
    if (eb && c.email) { eb.textContent = c.email; eb.href = 'mailto:' + c.email; }
    var e = $('#siteEmail');
    if (e && c.coopEmail) { e.textContent = c.coopEmail; e.href = 'mailto:' + c.coopEmail; }

    /* 电话：未配置保持隐藏。此前页脚显示的 +86 000 0000 0000 是占位号，
       假号码本身就是「官网还没上线」的信号，必须消失而不是留着。 */
    var p = $('#sitePhone');
    if (p && c.phone) {
      p.textContent = c.phone;
      p.href = 'tel:' + String(c.phone).replace(/[^\d+]/g, '');
      p.hidden = false;
    }

    /* 备案号：后台「联系方式」可覆盖，但 HTML 出厂已带真实 ICP 号。
       以前是「后端没配就 hidden」—— 纯静态托管、后端不可达、后台漏配
       三种情况下备案号都不出现。未备案是硬伤，不能靠一个可能不存在的
       接口来决定显不显示。所以这里只做覆盖，不负责隐藏。 */
    var b = document.getElementById('footerBeian');
    var bi = document.getElementById('beianIcp');
    var bp = document.getElementById('beianPs');
    var beian = s.beian || {};
    if (b && beian.icp && bi) { bi.textContent = beian.icp; bi.hidden = false; }
    if (b && beian.ps && bp) { bp.textContent = beian.ps; bp.hidden = false; }

    var ann = s.announcement;
    var n = document.getElementById('siteNotice');
    if (n && ann && ann.enabled && ann.text) { n.textContent = ann.text; n.hidden = false; }

    /* AI 数据处理披露：HTML 出厂携带「过度披露」版本（会发给服务器，启用大模型时
       也会发给模型服务商）。只有在能证明 llmEnabled === false 时才收窄。
       证明不了（后端挂了 / 字段缺失）就保持强声明 —— 宁可多披露，不可少披露。
       收窄用的 key 由元素上的 data-ai-note-local 指定，便于不同页面用不同措辞。 */
    var note = $('[data-ai-note]');
    if (note && s.ai && s.ai.llmEnabled === false && window.I18N) {
      var nk = note.getAttribute('data-ai-note-local') || 'htt.aiNoteLocal';
      note.setAttribute('data-i18n', nk);
      note.textContent = window.I18N.t(nk);
    }
  }

  function renderAll() {
    renderFacts();
    renderLists();
    updateGroups();
    renderChrome();
  }

  /* ══ 启动 ══ */

  function boot() {
    /* 双击本地文件打开时不发请求，保持静态内容（与首页静默降级哲学一致） */
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    fetch('/api/settings')
      .then(function (r) { if (!r.ok) throw new Error('settings ' + r.status); return r.json(); })
      .then(function (d) {
        var s = d && d.settings;
        /* 非对象（含 null / 数组 / 字符串）一律当作未配置 */
        settings = (s && typeof s === 'object' && !Array.isArray(s)) ? s : {};
        renderAll();
      })
      ['catch'](function () { /* 无后端：静态内容与隐藏槽位即最终状态 */ });
  }

  /* 切语言后重渲染三语事实值。settings 未加载时不动作，
     否则会用空配置把所有分组刷成隐藏。 */
  document.addEventListener('langchange', function () {
    if (settings) renderAll();
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
