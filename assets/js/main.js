/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — main.js
   导航 / 滚动动效 / 场景切换 / AI 召唤演示 / 表单弹窗
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
/* 灵动岛布局预览钩子：?safearea=1 模拟 59px 安全区（仅验证用） */
if(/[?&]safearea=1/.test(location.search)){document.documentElement.classList.add('sa-preview');}


  var $  = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var t  = function (k) { return window.I18N ? window.I18N.t(k) : k; };
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ───────────── 1. 入场动画序次 ───────────── */
  $$('.anim').forEach(function (el) {
    el.style.setProperty('--i', el.getAttribute('data-anim') || 1);
  });

  /* ───────────── 2. 滚动进入 ───────────── */
  var revealIO = null;
  function initReveal() {
    var items = $$('.reveal');
    if (!items.length) return;

    /* 同一父级内错开 70ms */
    var groups = new Map();
    items.forEach(function (el) {
      var p = el.parentElement;
      if (!groups.has(p)) groups.set(p, []);
      groups.get(p).push(el);
    });
    groups.forEach(function (list) {
      list.forEach(function (el, i) {
        el.style.setProperty('--d', Math.min(i, 6) * 70 + 'ms');
      });
    });

    if (!('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('in'); });
      $$('[data-count]').forEach(countUp);
      return;
    }

    revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        $$('[data-count]', en.target).forEach(countUp);
        revealIO.unobserve(en.target);
      });
    }, { threshold: 0.14, rootMargin: '0px 0px -8% 0px' });

    items.forEach(function (el) { revealIO.observe(el); });
  }

  /* 数字滚动 */
  function countUp(el) {
    if (el.dataset.counted) return;
    el.dataset.counted = '1';

    var target = parseFloat(el.dataset.count) || 0;
    var suffix = el.dataset.suffix || '';
    var pad = parseInt(el.dataset.pad || '0', 10);
    var dur = reduced ? 0 : 1700;
    var t0 = null;

    function paint(v) {
      var s = pad ? String(v).padStart(pad, '0') : String(v);
      el.textContent = s + suffix;
    }
    if (!dur) { paint(target); return; }

    function step(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      paint(Math.round(target * e));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ───────────── 3. 导航 ───────────── */
  var nav = $('#nav');
  var burger = $('#burger');
  var progress = $('#progress');
  var lastY = -1;

  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    if (y === lastY) return;
    lastY = y;

    nav.classList.toggle('is-stuck', y > 24);

    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    progress.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';

    /* Hero 轻微视差 */
    if (!reduced && y < window.innerHeight * 1.2) {
      var art = $('#heroArt');
      if (art) art.style.transform = 'translate3d(0,' + (y * 0.08).toFixed(1) + 'px,0) scale(1.04)';
    }
  }
  window.addEventListener('scroll', function () {
    window.requestAnimationFrame(onScroll);
  }, { passive: true });

  /* 汉堡菜单 */
  function closeMenu() {
    nav.classList.remove('is-menu');
    burger.classList.remove('is-open');
    burger.setAttribute('aria-expanded', 'false');
  }
  burger.addEventListener('click', function () {
    var open = nav.classList.toggle('is-menu');
    burger.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  $$('#navMenu a').forEach(function (a) { a.addEventListener('click', closeMenu); });

  /* 当前区块高亮 */
  var navLinks = $$('#navMenu a');
  /* 只对页内锚点做 querySelector：跨页链接（如 trust.html）不是合法选择器，
     直接传进去会抛 SyntaxError，而这里是顶层代码、不在 safe() 包裹内，
     一旦抛出，本文件后面所有模块（弹窗、表单、页脚填充）全部不会执行。 */
  var sections = navLinks.map(function (a) {
    var href = a.getAttribute('href') || '';
    if (href.charAt(0) !== '#') return null;
    try { return document.querySelector(href); } catch (e) { return null; }
  }).filter(Boolean);

  if ('IntersectionObserver' in window && sections.length) {
    var secIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) {
          a.classList.toggle('is-current', a.getAttribute('href') === '#' + en.target.id);
        });
      });
    }, { rootMargin: '-46% 0px -50% 0px', threshold: 0 });
    sections.forEach(function (s) { secIO.observe(s); });
  }

  /* ───────────── 4. Hero 场景轮播 ─────────────
     4 个真实部署场景自动循环：交叉淡入 + 慢速推拉 + 换场光扫。
     用户点场景按钮 = 接管控制权，自动播放停止。 */
  var DWELL = 7000;                                   // 每个场景停留时长
  var SCENE_ORDER = ['mall', 'hotel', 'expo', 'event'];

  var hero = $('#hero');
  var heroArt = $('#heroArt');
  var heroReel = $('#heroReel');
  var heroSweep = $('#heroSweep');
  var sceneProg = $('#sceneProg');
  var sceneLayers = heroReel ? $$('.hero__scene', heroReel) : [];

  var sceneIdx = 0;
  var autoPlay = !reduced && sceneLayers.length > 1;
  var dwellTimer = null;
  var heroVisible = true;

  if (hero) hero.style.setProperty('--dwell', DWELL + 'ms');

  /* 重新触发一次性 CSS 动画：必须先摘掉类并强制重排 */
  function restart(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function showScene(index, animate) {
    if (!sceneLayers.length) return;
    sceneIdx = (index + SCENE_ORDER.length) % SCENE_ORDER.length;
    var key = SCENE_ORDER[sceneIdx];

    hero.setAttribute('data-scene', key);
    heroArt.className = 'art art--sc-' + key;

    sceneLayers.forEach(function (el) {
      var on = el.getAttribute('data-scene') === key;
      // 同一层被重复选中时也要重启动画，否则推拉会停住
      if (on && el.classList.contains('is-on')) restart(el, 'is-on');
      else el.classList.toggle('is-on', on);
    });

    if (animate) restart(heroSweep, 'is-run');
    if (autoPlay) restart(sceneProg, 'is-run');
  }

  function startAuto() {
    if (!autoPlay || !heroVisible || document.hidden) return;
    clearInterval(dwellTimer);
    dwellTimer = setInterval(function () { showScene(sceneIdx + 1, true); }, DWELL);
    restart(sceneProg, 'is-run');
  }

  function stopAuto() {
    clearInterval(dwellTimer);
    dwellTimer = null;
    if (sceneProg) sceneProg.classList.remove('is-run');
  }

  /* 首屏滚出视口 / 切到别的标签页 → 暂停轮播 */
  if ('IntersectionObserver' in window && hero) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        heroVisible = en.isIntersecting;
        if (heroVisible) startAuto(); else stopAuto();
      });
    }, { threshold: 0.12 }).observe(hero);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopAuto(); else startAuto();
  });

  startAuto();

  /* ───────────── 4b. Hero 背景视频 ─────────────
     策略：静态大图先上屏（LCP），视频在页面加载完成后再起播；
     仅在桌面端 + 未开启减弱动效 + 非省流模式下加载 */
  var heroVideo = $('#heroVideo');

  /* hero.mp4 已物理裁切为可见的 6s 片段（原片 9–15s，去除前 9s 过曝白帧）。
     改这两个数就能换镜头段（单位：秒）。 */
  var VID_SEGMENT = { start: 0, end: 6 };

  /* 播完停在最后一帧的停留时长（需求：3 秒），停完再从头重播。
     注意 <video> 上不能有 loop 属性，否则浏览器立刻重播，停留不会发生。 */
  var HOLD_MS = 3000;

  /* 视频只是「可选增强」：文件不存在 / 解码失败 / 自动播放被拒时，
     直接从 DOM 里摘掉，Hero 交给场景轮播。绝不留下一个空的黑框。 */
  function dropHeroVideo() {
    if (heroVideo && heroVideo.parentNode) heroVideo.parentNode.removeChild(heroVideo);
    heroVideo = null;
  }

  function initHeroVideo() {
    if (!heroVideo) return;

    var v = heroVideo;
    v.addEventListener('error', dropHeroVideo);
    $$('source', v).forEach(function (s) {
      s.addEventListener('error', dropHeroVideo);
    });

    if (reduced) return dropHeroVideo();
    if (window.innerWidth <= 1024) return dropHeroVideo();
    if (navigator.connection && navigator.connection.saveData) return dropHeroVideo();

    var started = false;
    var holding = false;   // 停留中：已暂停在最后一帧，等 HOLD_MS 后重播

    /* 播到片尾 → 停在最后一帧停留 HOLD_MS → 回到 start 重播。
       不是「到点立刻跳回」的瞬时循环。 */
    function holdAndReplay() {
      if (holding) return;
      holding = true;
      v.pause();                                    // 停在最后一帧
      setTimeout(function () {
        holding = false;
        if (!heroVideo) return;                     // 已被 dropHeroVideo 摘掉
        if (heroVideo.classList.contains('is-off')) return;
        try { heroVideo.currentTime = VID_SEGMENT.start; } catch (e) { /* noop */ }
        // 已滚出视口/切到别的标签页：停在片头，等回到视口由下面的 IO 起播
        if (!heroVisible || document.hidden) return;
        var p = heroVideo.play();
        if (p && p.catch) p.catch(function () { /* 自动播放被拒 → 维持现状 */ });
      }, HOLD_MS);
    }
    v.addEventListener('timeupdate', function () {
      if (holding || !v.duration) return;
      if (v.currentTime >= VID_SEGMENT.end) holdAndReplay();
    });
    v.addEventListener('ended', holdAndReplay);
    v.addEventListener('playing', function () {
      v.classList.add('is-on');
      // 视频盖在上面时，底下那套场景轮播不该继续空转（进度条会误导）
      stopAuto();
      if (sceneProg) sceneProg.classList.add('is-hidden');
    }, { once: true });
    v.addEventListener('loadedmetadata', function () {
      if (v.duration && v.duration > VID_SEGMENT.start) v.currentTime = VID_SEGMENT.start;
    }, { once: true });

    function start() {
      if (started || !heroVideo) return;
      started = true;
      try { heroVideo.currentTime = VID_SEGMENT.start; } catch (e) { /* 元数据还没到 */ }
      var p = heroVideo.play();
      if (p && p.catch) p.catch(function () { /* 自动播放被拒 → 场景轮播继续，无影响 */ });
    }

    // 加载完成后延迟起播，避免和首屏渲染抢带宽
    var kick = function () { setTimeout(start, 500); };
    if (document.readyState === 'complete') kick();
    else window.addEventListener('load', kick, { once: true });

    // 滚出视口就暂停，省电省流量
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!heroVideo) return;
          // 停留中不要起播，否则会从片尾接着跑到 ended
          if (en.isIntersecting) { if (started && !holding) heroVideo.play().catch(function () {}); }
          else { heroVideo.pause(); }
        });
      }, { threshold: 0.05 }).observe($('#hero'));
    }
  }

  /* ───────────── 5. 首屏 AI 匹配（提问条） ─────────────
     原为页面中段的独立区块 #summon，2026-09 合并进 Hero 左栏。 */
  var form = $('#summonForm');
  var input = $('#summonInput');
  var btn = $('#summonBtn');
  var result = $('#summonResult');
  var badge = $('#resultBadge span');
  var refEl = $('#resultId');
  var stateEl = $('#consoleState');
  var live = $('#summonLive');
  var steps = $$('#summonSteps .step');
  var busy = false;
  var lastPayload = null;      // 语言切换时按新语言重绘用
  var lastNeed = '';           // 生成 lastPayload 时对应的提问原话（改口后清除旧 ref 关联）

  /* ═══════════ AI 接入点 ═══════════
     把 SUMMON_ENDPOINT 填上后端地址即走真实 AI；留空则走本地关键词演示。
     填了之后其余代码一行都不用改。

     后端契约：
       POST JSON  { need: "用户原话", lang: "zh" | "en" }
       → 200 JSON { robot, scene, deploy, delivery, ref? }
       四个字段可以是纯字符串，也可以是 { zh, en } 对象 —— readSlot 两种都吃。
       ref 缺省时前端自生成 REF SM-####。

     后端不可用（超时 / 非 2xx / 断网）会静默降级成本地演示结果，
     绝不让首屏出现错误态。 */
  var SUMMON_ENDPOINT = '';
  /* http(s) 环境下默认走同源后端；file:// 本地双击打开时保持本地关键词演示。
     部署到别的域名时把这里的 '/api/recommend' 换成完整地址即可。 */
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    SUMMON_ENDPOINT = '/api/recommend';
  }
  var SUMMON_TIMEOUT_MS = 8000;

  /* 统一取值：后端纯字符串 与 前端 {zh,en} 通吃。
     ⚠️ 不能直接用 I18N.pick —— 它按 obj[lang] || obj.zh 取值，
     传入字符串会全取到 undefined，结果一片空白。 */
  function readSlot(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    var lang = window.I18N ? window.I18N.lang : 'zh';
    return v[lang] || v.zh || v.en || '';
  }

  function makeRef() { return 'REF SM-' + (1000 + Math.floor(Math.random() * 9000)); }

  /* 关键词 → 结果集（本地演示用） */
  function pickSet(text) {
    var s = (text || '').toLowerCase();
    var S = window.I18N ? window.I18N.sets : null;
    if (!S) return null;
    if (/商场|购物|开业|零售|mall|shopping|retail|store/.test(s)) return S.mall;
    if (/酒店|客房|接待|hotel|hospitality|concierge/.test(s)) return S.hotel;
    if (/展会|展台|展览|导览|expo|exhibition|booth|guide/.test(s)) return S.expo;
    return S.default;
  }

  /* 本地演示：包成与后端同形的 Promise */
  function localSolution(need) {
    var set = pickSet(need) || window.I18N.sets.default;
    return Promise.resolve({
      robot: set.robot, scene: set.scene, deploy: set.deploy, delivery: set.delivery,
      ref: makeRef()
    });
  }

  /* 唯一请求函数：接真实 AI 只需改它上面那个常量 */
  function requestSolution(need) {
    if (!SUMMON_ENDPOINT) return localSolution(need);

    var lang = window.I18N ? window.I18N.lang : 'zh';
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, SUMMON_TIMEOUT_MS);

    return fetch(SUMMON_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ need: need, lang: lang }),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      clearTimeout(timer);
      d = d || {};
      if (!d.ref) d.ref = makeRef();
      return d;
    })['catch'](function () {
      clearTimeout(timer);
      return localSolution(need);        // 后端挂了 → 静默降级，不打断演示
    });
  }

  /* 渲染结果。语言切换时用同一份 payload 重跑，{zh,en} 会跟着换语言，
     后端返回的纯字符串则原样保留。 */
  function paint(p) {
    lastPayload = p;
    $$('.rcell__v', result).forEach(function (el) {
      el.textContent = readSlot(p[el.getAttribute('data-slot')]);
    });
    refEl.textContent = p.ref || (p.ref = makeRef());
    badge.textContent = t('summon.done');
    result.classList.add('is-done', 'is-shown');
    form.classList.add('is-done');       // 提问条收成一条，给结果腾高度
    live.textContent = t('summon.done') + ' · ' + readSlot(p.robot) + ' · ' + readSlot(p.deploy);
  }

  function runSummon(text) {
    if (busy) return;
    var need = (text || '').trim();
    if (!need) {                          // 空输入不给默认结果，把焦点收回输入框
      input.focus();
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.removeAttribute('aria-invalid');
    busy = true;
    lastNeed = need;

    var t0 = Date.now();

    /* 复位 */
    result.classList.remove('is-done', 'is-shown');
    form.classList.remove('is-done');    // 展开提问条的标签行与示例/步骤行
    steps.forEach(function (c) { c.classList.remove('is-on'); });
    form.classList.add('is-busy');
    btn.disabled = true;
    stateEl.textContent = 'MATCHING';
    stateEl.classList.add('is-busy');
    badge.textContent = t('summon.matching');
    refEl.textContent = 'REF —';
    live.textContent = t('summon.matching');

    var step = reduced ? 60 : 460;
    steps.forEach(function (c, i) {
      setTimeout(function () { c.classList.add('is-on'); }, step * (i + 1));
    });

    requestSolution(need).then(function (payload) {
      /* 与步骤点同节奏收尾，避免后端秒回时"闪一下" */
      var wait = Math.max(0, step * (steps.length + 1.6) - (Date.now() - t0));
      setTimeout(function () {
        paint(payload);
        steps.forEach(function (c) { c.classList.remove('is-on'); });
        form.classList.remove('is-busy');
        stateEl.textContent = 'READY';
        stateEl.classList.remove('is-busy');
        btn.disabled = false;
        busy = false;
      }, wait);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (selection) contactForService();
    else runSummon(input.value);
  });

  /* 示例胶囊：填入 + 直接生成 */
  var EX_MAP = { mall: 'summon.s1', hotel: 'summon.s2', expo: 'summon.s3' };
  $$('.ex').forEach(function (b) {
    b.addEventListener('click', function () {
      var key = EX_MAP[b.getAttribute('data-example')];
      if (key) { input.value = t(key); input.dataset.auto = '1'; }
      runSummon(input.value);
    });
  });
  /* 用户自己改过内容后，切语言就不再清空（只清"示例填入"的值）；改口后清除旧建议关联 */
  input.addEventListener('input', function () {
    input.dataset.auto = '0';
    if (!selection && input.value.trim() !== lastNeed) {
      lastNeed = '';
      lastPayload = null;
      result.classList.remove('is-done', 'is-shown');
      form.classList.remove('is-done');
    }
  });
  input.addEventListener('focus', function () { form.classList.add('is-expanded'); });

  /* Ctrl / ⌘ + Enter 提交（单行 <input> 的 Enter 已由表单原生处理） */
  input.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  /* 语言切换：重绘或复位 */
  document.addEventListener('langchange', function () {
    if (input.dataset.auto === '1') input.value = '';

    if (lastPayload && result.classList.contains('is-shown')) {
      paint(lastPayload);                 // 用同一份数据按新语言重绘
    } else {
      badge.textContent = t('summon.ready');
      refEl.textContent = 'REF —';
      result.classList.remove('is-done', 'is-shown');
      form.classList.remove('is-done');
    }
    steps.forEach(function (c) { c.classList.remove('is-on'); });
    /* #consoleState 是英文终端装饰、没有 data-i18n，必须在这里显式复位，
       否则会停在上一次的 MATCHING 字面值（原实现就有这个小瑕疵） */
    if (!busy) stateEl.textContent = 'READY';
    live.textContent = '';
  });

  /* ───────────── 6. 联系 / 合作弹窗 ───────────── */
  var modal = $('#modal');
  var modalBg = $('.modal__bg');
  var panel = $('.modal__panel');
  var contactForm = $('#contactForm');
  var msgLabel = $('#msgLabel');
  var submitBtn = $('#contactForm button[type="submit"]');
  var lastFocus = null;
  var mode = 'client';

  function setModalMode(m) {
    mode = m === 'partner' ? 'partner' : 'client';
    var P = mode === 'partner';

    $('#modalKind').setAttribute('data-i18n', P ? 'modal.labelPartner' : 'modal.label');
    $('#modalTitle').setAttribute('data-i18n', P ? 'modal.titlePartner' : 'modal.title');
    $('.modal__sub').setAttribute('data-i18n', P ? 'modal.subPartner' : 'modal.sub');
    msgLabel.setAttribute('data-i18n', P ? 'modal.msgPartner' : 'modal.msg');
    $('textarea[name="message"]', contactForm)
      .setAttribute('data-i18n-placeholder', P ? 'modal.msgPartnerPh' : 'modal.msgPh');
    submitBtn.setAttribute('data-i18n', P ? 'modal.submitPartner' : 'modal.submit');

    window.I18N.apply(window.I18N.lang);
  }

  /* D5: 表单草稿自动保存（sessionStorage）—— 误关弹窗/刷新不丢已填内容 */
  var DRAFT_KEY = 'sm-contact-draft';
  var lastPrefill = '';
  function draftKey() {
    return DRAFT_KEY + ':' + mode + ':' + (window.__smSource || 'contact');
  }
  function saveDraft() {
    try {
      sessionStorage.setItem(draftKey(), JSON.stringify({
        name: $('input[name="name"]', contactForm).value,
        email: $('input[name="email"]', contactForm).value,
        company: $('input[name="company"]', contactForm).value,
        message: $('textarea[name="message"]', contactForm).value,
        prefill: lastPrefill,
        mode: mode,
      }));
    } catch (e) { /* 隐私模式 noop */ }
  }
  function restoreDraft() {
    lastPrefill = '';
    try {
      var saved = sessionStorage.getItem(draftKey());
      if (!saved && !selection) {
        var legacy = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
        if (legacy && legacy.mode === mode) {
          saved = JSON.stringify(legacy);
          sessionStorage.setItem(draftKey(), saved);
          sessionStorage.removeItem(DRAFT_KEY);
        }
      }
      var d = JSON.parse(saved || 'null');
      if (!d) return;
      $('input[name="name"]', contactForm).value = d.name || '';
      $('input[name="email"]', contactForm).value = d.email || '';
      $('input[name="company"]', contactForm).value = d.company || '';
      $('textarea[name="message"]', contactForm).value = d.message || '';
      lastPrefill = d.prefill || '';
    } catch (e) { /* noop */ }
  }
  function clearDraft() {
    lastPrefill = '';
    try { sessionStorage.removeItem(draftKey()); } catch (e) { /* noop */ }
  }

  function openModal(m) {
    setModalMode(m);
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('is-locked');
    restoreDraft();                       // D5: 回填草稿
    requestAnimationFrame(function () { modal.classList.add('is-open'); });
    setTimeout(function () {
      var first = $('input[name="name"]', contactForm);
      if (first) first.focus();
    }, 260);
  }

  function closeModal() {
    modal.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    setTimeout(function () {
      modal.hidden = true;
      contactForm.reset();
      $$('.field', contactForm).forEach(function (f) { f.classList.remove('is-error'); });
    }, 340);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  $$('[data-open-contact]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (selection) {
        contactForService();
        return;
      }
      var freeText = input.value.trim();
      if (freeText) {
        contactForFree(freeText);
        return;
      }
      window.__smSource = 'cta';
      openModal('client');
    });
  });
  $$('[data-open-partner]').forEach(function (b) {
    b.addEventListener('click', function () { window.__smSource = 'partner'; openModal('partner'); });
  });
  $$('[data-close-modal]').forEach(function (b) {
    b.addEventListener('click', closeModal);
  });
  modalBg.addEventListener('click', closeModal);

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!modal.hidden) closeModal();
    closeMenu();
  });

  /* 焦点锁在弹窗内 */
  modal.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var f = $$('a[href],button,input,textarea,select', panel)
      .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* 提交：本地校验 → POST /api/contact（http(s) 环境下）→ 成功/失败提示。
     后端不可达（静态托管 / file:// / 断网）时静默回退为原本地成功体验，
     绝不让用户卡在报错上。 */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var CONTACT_ENDPOINT = (location.protocol === 'http:' || location.protocol === 'https:')
    ? '/api/contact'
    /* file:// 本地双击打开：尽力提交到本机 8788 开发服务（后端会带 CORS 放行），
       服务没起则明确报错，不再伪装成提交成功。生产静态托管不受影响。 */
    : (location.protocol === 'file:' ? 'http://localhost:8788/api/contact' : '');
  var CONTACT_TIMEOUT_MS = 8000;
  var pageLoadedAt = Date.now();   // 蜜罐：正常人类从打开页面到提交总得花几秒
  var formErr = $('#formErr');

  /* 失败时给用户一个真实可用的兜底邮箱：企业咨询用业务邮箱，合作申请用合作邮箱。 */
  function contactEmailFallback() {
    var el = $(mode === 'partner' ? '#siteEmail' : '#siteEmailBiz') || $('#siteEmail');
    var v = el && (el.textContent || '').trim();
    return v || '1@summonai.cn';
  }

  function setFormError(key) {
    if (!formErr) return;
    formErr.textContent = '';
    if (!key) { formErr.hidden = true; return; }
    var email = contactEmailFallback();
    var msg = t(key).replace('{email}', email);
    var at = msg.indexOf(email);
    if (at < 0) {
      formErr.textContent = msg;
    } else {
      formErr.appendChild(document.createTextNode(msg.slice(0, at)));
      var a = document.createElement('a');
      a.href = 'mailto:' + email;
      a.textContent = email;
      formErr.appendChild(a);
      formErr.appendChild(document.createTextNode(msg.slice(at + email.length)));
    }
    formErr.hidden = false;
  }

  function submitContact(payload) {
    if (!CONTACT_ENDPOINT) return Promise.reject(new Error('static'));
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, CONTACT_TIMEOUT_MS);
    return fetch(CONTACT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      if (r.ok || r.status === 202) return true;
      return r.json().then(function (d) {
        var err = new Error('HTTP ' + r.status);
        if (r.status === 400 && d && d.error === 'message too long') err.code = 'message_too_long';
        throw err;
      }, function () {
        throw new Error('HTTP ' + r.status);
      });
    })['catch'](function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  contactForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var nameEl = $('input[name="name"]', contactForm);
    var mailEl = $('input[name="email"]', contactForm);
    var ok = true;

    [ [nameEl, !!nameEl.value.trim()], [mailEl, EMAIL_RE.test(mailEl.value.trim())] ]
      .forEach(function (pair) {
        var wrap = pair[0].closest('.field');
        wrap.classList.toggle('is-error', !pair[1]);
        if (!pair[1]) ok = false;
      });

    if (!ok) {
      var bad = $('.field.is-error input', contactForm);
      if (bad) bad.focus();
      toast(t(mode === 'partner' ? 'modal.errName' : 'modal.errEmail'));
      return;
    }

    var payload = {
      name: nameEl.value.trim(),
      email: mailEl.value.trim(),
      company: ($('input[name="company"]', contactForm).value || '').trim(),
      message: ($('textarea[name="message"]', contactForm).value || '').trim(),
      kind: mode,
      source: window.__smSource || 'contact',
      referrer: (document.referrer || '').slice(0, 200),
      lang: window.I18N ? window.I18N.lang : 'zh',
      website: ($('input[name="website"]', contactForm) || {}).value || '',
      elapsedMs: Date.now() - pageLoadedAt
    };

    submitBtn.disabled = true;
    var originalLabel = submitBtn.textContent;
    submitBtn.textContent = t('modal.sending');
    setFormError('');
    function done(ok, err) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
      if (ok) {
        clearDraft();
        if (selection && window.__smSource === selection.source + ':' + market.value) {
          input.value = '';
          answers.delete(selection.source);
        } else if (!selection && window.__smSource === 'free:' + market.value) {
          input.value = '';
          answers.delete('free');
          lastPayload = null;
          lastNeed = '';
        }
        setFormError('');
        closeModal();
        toast(t(mode === 'partner' ? 'toast.okPartner' : 'toast.ok'));
        return;
      }
      /* 失败绝不能伪装成功：弹窗保持打开，草稿留在本地，给出重试与邮件兜底。 */
      if (err && err.code === 'message_too_long') {
        setFormError('modal.errTooLong');
        toast(t('modal.errTooLong'));
        var msgEl = $('textarea[name="message"]', contactForm);
        if (msgEl) msgEl.focus();
        return;
      }
      setFormError(mode === 'partner' ? 'modal.failPartner' : 'modal.fail');
      toast(t(mode === 'partner' ? 'toast.failPartner' : 'toast.fail').replace('{email}', contactEmailFallback()));
    }
    submitContact(payload).then(function () {
      done(true);
    })['catch'](function (err) {
      done(false, err);
    });
  });

  /* D5: 任意字段变化即存草稿（含报价预填的触发），并清掉上一次的提交错误 */
  contactForm.addEventListener('input', function () { setFormError(''); saveDraft(); });

  /* ───────────── 7. Toast ───────────── */
  var toastEl = $('#toast');
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 4600);
  }

  /* ───────────── 8. 方案轮播 ───────────── */
  function initCarousel() {
    var track = $('#solTrack');
    if (!track) return;
    var prev = $('#solPrev');
    var next = $('#solNext');

    function step() {
      var card = track.firstElementChild;
      var gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      return (card ? card.getBoundingClientRect().width : 320) + gap;
    }
    function update() {
      var max = track.scrollWidth - track.clientWidth - 1;
      prev.disabled = track.scrollLeft <= 1;
      next.disabled = track.scrollLeft >= max;
    }
    function go(dir) {
      track.scrollBy({ left: dir * step(), behavior: 'smooth' });
    }
    prev.addEventListener('click', function () { go(-1); });
    next.addEventListener('click', function () { go(1); });
    track.addEventListener('scroll', function () { requestAnimationFrame(update); }, { passive: true });
    window.addEventListener('resize', update);
    /* 键盘左右键：聚焦轮播区域内时可用 */
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft')  { e.preventDefault(); go(-1); }
    });
    track.setAttribute('tabindex', '0');
    track.setAttribute('role', 'region');
    track.setAttribute('aria-label', t('sol.title'));
    document.addEventListener('langchange', function () {
      track.setAttribute('aria-label', t('sol.title'));
    });

    /* 鼠标拖拽滚动：按住卡片即可左右拖。拖拽期间关 smooth 与 snap。
       （自动缓滑由 index.html 内联脚本驱动，见页面底部） */
    var dragging = false, moved = false, startX = 0, startLeft = 0;
    track.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true; moved = false;
      startX = e.clientX; startLeft = track.scrollLeft;
    });
    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 4) {
        moved = true;
        track.classList.add('is-drag');
        try { track.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      }
      if (moved) track.scrollLeft = startLeft - dx;
    });
    window.addEventListener('pointerup', function () {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      track.classList.remove('is-drag');
      track.scrollTo({ left: Math.round(track.scrollLeft / step()) * step(), behavior: 'smooth' });
    });
    track.addEventListener('click', function (e) {
      if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
    }, true);

    /* 鼠标滚轮横滚：滚轮落在轮播上且未到边缘时，纵向滚动转为横向；
       到边缘后放行，把滚动交还给页面。触控板原生 deltaX 不受影响。 */
    track.addEventListener('wheel', function (e) {
      var max = track.scrollWidth - track.clientWidth - 1;
      var d = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d || (d < 0 && track.scrollLeft <= 1) || (d > 0 && track.scrollLeft >= max)) return;
      e.preventDefault();
      track.classList.add('is-drag');      // 复用：关掉 smooth，滚轮才跟手
      track.scrollLeft += d;
      clearTimeout(track.__wheelT);
      track.__wheelT = setTimeout(function () {
        track.classList.remove('is-drag');
        track.scrollTo({ left: Math.round(track.scrollLeft / step()) * step(), behavior: 'smooth' });
      }, 140);
    }, { passive: false });

    update();
  }

  /* ───────────── 9. 启动 ─────────────
     每个模块独立 try/catch：一块出错不连坐其它模块 */
  function safe(fn) {
    try { fn(); } catch (e) {
      if (window.console) console.error('[SM]', e);
      /* 「静默降级」让访客看不到错误态，但也让开发者看不到 —— F4 的 FAQ 手风琴
         因一个 $/$$ 笔误抛错被吞掉，从上线起一直点不开却无人发现。
         这里把失败写进 <html data-sm-errors>：对访客不可见、不产生错误态，
         但 chrome --dump-dom / 自动化检查一眼就能发现。 */
      try {
        var root = document.documentElement;
        var n = (parseInt(root.getAttribute('data-sm-errors'), 10) || 0) + 1;
        root.setAttribute('data-sm-errors', String(n));
        root.setAttribute('data-sm-last-error', String((e && e.message) || e).slice(0, 140));
      } catch (e2) { /* noop */ }
    }
  }

  /* 页脚联系方式：后台「扩展配置 → 联系方式」可改，未配置时用内置默认 */
  function loadSiteSettings() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    fetch('/api/settings').then(function (r) { return r.json(); }).then(function (d) {
      var c = ((d || {}).settings || {}).contact || {};
      var e = $('#siteEmail'), p = $('#sitePhone');
      if (e && c.email) { e.textContent = c.email; e.href = 'mailto:' + c.email; }
      /* 电话：未配置保持隐藏。页脚出厂带 hidden —— 原先显示的
         +86 000 0000 0000 是占位号，假号码本身就是「官网尚未上线」的信号，
         比不显示更伤信用。 */
      if (p && c.phone) {
        p.textContent = c.phone;
        p.href = 'tel:' + String(c.phone).replace(/[^\d+]/g, '');
        p.hidden = false;
      }
      /* 页脚备案号：后台「联系方式」可覆盖，但 HTML 出厂已带真实 ICP 号。
         以前是「后端没配就 hidden」—— 纯静态托管、后端不可达、后台漏配
         三种情况下备案号都不出现。未备案是硬伤，不能靠一个可能不存在的
         接口来决定显不显示。所以这里只做覆盖，不负责隐藏。 */
      var b = document.getElementById('footerBeian');
      var bi = document.getElementById('beianIcp');
      var bp = document.getElementById('beianPs');
      var beian = ((d || {}).settings || {}).beian || {};
      var ann = ((d || {}).settings || {}).announcement;
      var n = document.getElementById('siteNotice');
      if (n && ann && ann.enabled && ann.text) { n.textContent = ann.text; n.hidden = false; }
      if (b && beian.icp && bi) { bi.textContent = beian.icp; bi.hidden = false; }
      if (b && beian.ps && bp) { bp.textContent = beian.ps; bp.hidden = false; }
      /* AI 数据处理披露：HTML 出厂携带过度披露版本。只有在服务端明确回报
         llmEnabled === false 时才收窄措辞；否则（含后端不可达）保持强声明。 */
      var note = $('[data-ai-note]');
      var ai = ((d || {}).settings || {}).ai || {};
      if (note && ai.llmEnabled === false && window.I18N) {
        var nk = note.getAttribute('data-ai-note-local') || 'htt.aiNoteLocal';
        note.setAttribute('data-i18n', nk);
        note.textContent = window.I18N.t(nk);
      }
    })['catch'](function () { /* 无后端则保持内置默认 */ });
  }

  /* ── 场景方案卡：后台「场景方案」可编辑/添加，保存后前台动态渲染。
     拉取失败（静态托管 / file://）时保留 index.html 内置的静态卡片。 ── */
  var solutionData = null;    // 后端返回的卡数组；语言切换时按当前语言重绘
  var pick = function (obj) {
    if (!obj) return '';
    var lang = window.I18N ? window.I18N.lang : 'zh';
    return obj[lang] || obj.zh || obj.en || '';
  };
  var IMG_DIMS = {
    'hero-mall.webp': [1920, 1280],
    'sol-hospitality.webp': [1920, 1417],
    'sol-events.webp': [1280, 853],
    'sol-tourism.webp': [1280, 853],
    'sol-education.webp': [1280, 853],
    'sol-enterprise.webp': [1280, 853],
    'eco-ai.webp': [1280, 854],
    'eco-humanoid.webp': [1280, 720],
    'eco-service.webp': [1280, 848],
    'eco-custom.webp': [1280, 854],
    'eco-industrial.webp': [1280, 853]
  };
  function cardHTML(c) {
    /* 图片用真实 <img>+alt（图片搜索收录）；.jpg 引用自动换 .webp（转码产物），
       其他扩展名（后台自定义上传）原样保留。data-jpg 记录原路径，
       webp 404 时由 renderSolutions 的回退监听换回——后台只传 jpg 也能正常显示 */
    var id = c.id || c.art || 'legacy';
    var original = staticCards.find(function (node) { return node.dataset.card === id; });
    var imgSrc = c.img ? String(c.img) : '';
    /* 后台数据可能存相对路径（assets/img/x.jpg），在 /en/、/ja/ 子目录下会被解析成
       /en/assets/... 而 404。统一补成根路径，站内任意层级都能取到 */
    if (imgSrc && imgSrc.charAt(0) !== '/' && !/^https?:/i.test(imgSrc) && imgSrc.indexOf('data:') !== 0) {
      imgSrc = '/' + imgSrc;
    }
    var webpSrc = imgSrc.replace(/\.jpg$/, '.webp');
    var cleanWebp = webpSrc.split('?')[0];
    var base = cleanWebp.split('/').pop();
    var dim = IMG_DIMS[base];
    var origImg = !dim && original ? $('img', original) : null;
    if (origImg && (origImg.getAttribute('src') || '').split('?')[0] === cleanWebp) {
      var ow = parseInt(origImg.getAttribute('width'), 10);
      var oh = parseInt(origImg.getAttribute('height'), 10);
      if (ow > 0 && oh > 0) dim = [ow, oh];
    }
    var verSrc = webpSrc;
    if (webpSrc.indexOf('?') < 0) {
      for (var si = 0; si < staticCards.length; si++) {
        var simg = $('img', staticCards[si]);
        var ssrc = simg ? (simg.getAttribute('src') || '') : '';
        if (ssrc.split('?')[0] === cleanWebp && ssrc.indexOf('?') >= 0) {
          verSrc = ssrc;
          break;
        }
      }
    }
    var dimAttr = dim ? ' width="' + dim[0] + '" height="' + dim[1] + '"' : '';
    var img = imgSrc
      ? '<div class="media__photo"><img src="' + escHTML(verSrc) + '"' +
        (cleanWebp !== imgSrc.split('?')[0] ? ' data-jpg="' + escHTML(imgSrc) + '"' : '') +
        ' alt="' + escHTML(pick(c.name)) + '"' + dimAttr + ' loading="lazy" decoding="async"></div>'
      : '';
    var flow = c.flow || (original && $('button', original).dataset.flow) || 'other';
    var action = t('directory.' + (c.action || (c.robot ? 'device' : 'ask')));
    return '<article data-card="' + escHTML(id) + '" class="ind' + (c.robot ? ' ind--robot' : '') + ' reveal in">'
      + '<div class="ind__media media"><div class="art art--' + escHTML(c.art) + '"></div>' + img
      + (c.assessment ? '' : '<span class="ind__type t-' + escHTML(c.type || 'rent') + '">' + escHTML(t('directory.' + ({sale:'buy', custom:'develop', rent:'rent'}[c.type] || 'assess'))) + '</span>') + '</div>'
      + '<div class="ind__body">'
      + '<span class="tag">' + escHTML(pick(c.tag)) + '</span>'
      + '<h3>' + escHTML(pick(c.name)) + '</h3>'
      + '<p>' + escHTML(pick(c.desc)) + '</p>'
      + '<button type="button" class="card__quote" data-flow="' + escHTML(flow) + '" data-name="' + escHTML(pick(c.name)) + '">' + escHTML(action) + '</button>'
      + '</div></article>';
  }
  function escHTML(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }
  function renderSolutions() {
    var track = $('#solTrack');
    var grid = $('#robotGrid');
    var us = market.value === 'US';
    var cards = solutionData || staticCards.map(function (node) {
      return Object.assign({ node: node, robot: node.classList.contains('ind--robot'),
        usRank: Number(node.dataset.rank) }, node.dataset);
    });
    if (!solutionData) {
      staticCards.forEach(function (node) {
        $$('[data-i18n]', node).forEach(function (el) { el.textContent = t(el.dataset.i18n); });
        var name = $('h3', node).textContent;
        $('button', node).dataset.name = name;
        if ($('img', node)) $('img', node).alt = name;
        node.classList.add('in');
      });
    }
    var visible = cards.filter(function (c) {
      return !c.market || c.market === 'all' || c.market === market.value;
    });
    var legacy = solutionData && solutionData.length === staticCards.length - 1 &&
      solutionData.every(function (c) { return !c.action && c.id !== 'skills' &&
        staticCards.some(function (node) { return node.dataset.card === c.id; }); });
    if (legacy) {
      var skill = staticCards.find(function (node) { return node.dataset.card === 'skills'; });
      visible.push({ node: skill, robot: false, usRank: Number(skill.dataset.rank) });
    }
    [track, grid].forEach(function (container) {
      var group = visible.filter(function (c) { return !!c.robot === (container === grid); });
      if (us || (legacy && container === grid)) {
        group.sort(function (a, b) { return (a.usRank || 99) - (b.usRank || 99); });
      }
      container.closest('section').hidden = !group.length;
      if (solutionData) {
        container.innerHTML = group.map(function (c) { return c.node ? c.node.outerHTML : cardHTML(c); }).join('');
        $$('.reveal', container).forEach(function (el) { el.classList.add('in'); });
      } else {
        container.replaceChildren.apply(container, group.map(function (c) { return c.node; }));
      }
    });
    $('.directory a').hidden = $('#robots').hidden;
    track.scrollLeft = 0;
    track.dispatchEvent(new Event('scroll'));
    /* webp 缺失回退：后台新图只传了 jpg（未转 webp）时自动换回原路径。
       用外部监听而非内联 onerror——服务器 CSP script-src 'self' 会拦截内联事件 */
    document.querySelectorAll('.ind img[data-jpg]').forEach(function (im) {
      im.addEventListener('error', function () {
        im.src = im.getAttribute('data-jpg');
      }, { once: true });
    });
  }
  function loadSolutions() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    fetch('/api/content/solutions').then(function (r) { return r.json(); }).then(function (d) {
      if (d && Array.isArray(d.solutions) && d.solutions.length) {
        // Old servers may still return cards without market and action metadata.
        solutionData = d.solutions.map(function (card) {
          var original = staticCards.find(function (node) { return node.dataset.card === card.id; });
          if (!original || card.flow || card.market || card.usRank || card.assessment !== undefined) return card;
          return Object.assign({
            flow: $('button', original).dataset.flow,
            usRank: Number(original.dataset.rank),
            market: original.dataset.market,
            assessment: true
          }, card);
        });
        renderSolutions();
      }
    })['catch'](function () { /* 静态兜底 */ });
  }
  var renderedLanguage = window.I18N.lang;
  document.addEventListener('langchange', function () {
    if (renderedLanguage === window.I18N.lang) return;
    renderedLanguage = window.I18N.lang;
    renderSolutions();
  });
  var market = $('#projectMarket');
  var context = $('#serviceContext');
  var selection = null;
  var answers = new Map();
  var marketKey = 'sm-project-market';
  var staticCards = $$('#solTrack article, #robotGrid article');
  var region = new URLSearchParams(location.search).get('market');
  try {
    if (!region) region = sessionStorage.getItem(marketKey);
  } catch (e) { /* Storage can be disabled. */ }
  market.value = region === 'US' ? 'US' : 'global';

  function applyMarket() {
    try { sessionStorage.setItem(marketKey, market.value); } catch (e) { /* session only */ }
    renderSolutions();
  }

  function updatePrompt() {
    context.hidden = !selection;
    form.classList.toggle('has-service', !!selection);
    $('.console__label', form).textContent = t(selection ? 'directory.q.' + selection.flow : 'summon.label');
    input.placeholder = t(selection ? 'directory.answer' : 'summon.placeholder');
    $('span', btn).textContent = t(selection ? 'directory.send' : 'summon.btn');
    if (selection) {
      $('strong', context).textContent = selection.name || t('directory.' + selection.flow);
    }
    $$('.directory [data-flow]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(!!selection && selection.flow === button.dataset.flow));
    });
  }

  function selectService(item) {
    if (busy) return;
    var previous = selection ? selection.source : 'free';
    if (input.dataset.auto !== '1') answers.set(previous, input.value);
    selection = item;
    input.value = answers.get(item ? item.source : 'free') || '';
    input.dataset.auto = '0';
    lastPayload = null;
    lastNeed = '';
    result.classList.remove('is-done', 'is-shown');
    form.classList.remove('is-done');
    input.removeAttribute('aria-invalid');
    updatePrompt();
    if (item) form.classList.add('is-expanded');
    input.focus({ preventScroll: true });
    var isCompact = window.innerWidth <= 1024;
    form.scrollIntoView({ block: isCompact ? 'center' : 'nearest', behavior: reduced ? 'instant' : 'smooth' });
  }

  function applyContactPrefill(summary) {
    var message = $('textarea[name="message"]', contactForm);
    if (!summary) return;
    if (!message.value || (lastPrefill && message.value === lastPrefill)) {
      message.value = summary;
    } else if (message.value !== summary && message.value.indexOf(summary + '\n') !== 0) {
      message.value = summary + '\n\n' + message.value;
    }
    lastPrefill = summary;
    saveDraft();
  }

  function contactForFree(freeText) {
    var parts = [
      t('directory.market') + ' · ' + market.selectedOptions[0].textContent,
      freeText
    ];
    if (lastPayload && lastNeed === freeText && result.classList.contains('is-shown') && lastPayload.ref) {
      parts.push(lastPayload.ref);
    }
    window.__smSource = 'free:' + market.value;
    openModal('client');
    applyContactPrefill(parts.filter(Boolean).join('\n'));
  }

  function contactForService() {
    var title = selection.name || t('directory.' + selection.flow);
    var summary = [title, t('directory.market') + ' · ' + market.selectedOptions[0].textContent,
      input.value.trim()].filter(Boolean).join('\n');
    window.__smSource = selection.source + ':' + market.value;
    openModal('client');
    applyContactPrefill(summary);
  }

  $('button', context).addEventListener('click', function () { selectService(null); });
  market.addEventListener('change', function () {
    applyMarket();
    if (selection && selection.name) selectService(null);
  });
  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-flow]');
    if (!button || !button.closest('.directory, #solutions, #robots')) return;
    var card = button.closest('[data-card]');
    selectService({
      flow: button.dataset.flow,
      name: button.dataset.device ? button.textContent : button.dataset.name,
      source: card ? 'card:' + card.dataset.card : 'directory:' + (button.dataset.device || button.dataset.flow)
    });
  });
  document.addEventListener('langchange', updatePrompt);
  safe(applyMarket);
  /* D1: 地图脚本空闲加载 —— #network 在首屏之外，没必要抢首屏带宽 */
  function loadMapScript() {
    if (window.__smMapLoaded || document.querySelector('script[src*="map.js"]')) return;
    window.__smMapLoaded = true;
    var s = document.createElement('script');
    var cur = document.querySelector('script[src*="main.js"]');
    s.src = cur ? cur.src.replace(/main\.js/, 'map.js') : '/assets/js/map.js';
    document.head.appendChild(s);
  }

  /* ── D3: 前端错误静默上报 ──
     缓冲 + 批量发 /api/log；每页面最多 10 条防风暴；file:// 与静态托管静默跳过。 */
  function initErrorReport() {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    var buf = [], sent = 0, timer = null;
    function push(msg) {
      if (sent >= 10 || buf.length >= 10) return;
      buf.push({
        msg: String(msg).slice(0, 300),
        src: (location.href || '').slice(0, 200),
        page: 'home',
        lang: window.I18N ? window.I18N.lang : 'zh',
      });
      if (!timer) timer = setTimeout(flush, 4000);
    }
    function flush() {
      clearTimeout(timer); timer = null;
      if (!buf.length) return;
      var payload = JSON.stringify({ msgs: buf.splice(0, 10) });
      sent++;
      try {
        if (navigator.sendBeacon) navigator.sendBeacon('/api/log', new Blob([payload], { type: 'application/json' }));
        else fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload })['catch'](function () {});
      }
      catch (e) {
        fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload })['catch'](function () {});
      }
    }
    window.addEventListener('error', function (e) { push(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
    window.addEventListener('unhandledrejection', function (e) { push('promise: ' + (e.reason && e.reason.message || e.reason)); });
  }

  function boot() {
    safe(initReveal);
    safe(initHeroVideo);
    safe(initCarousel);
    safe(onScroll);
    safe(loadSiteSettings);
    safe(loadSolutions);
    safe(initErrorReport);
    safe(function(){   // F4: FAQ 手风琴（首项默认展开）
      /* ⚠ 这里必须用 $$ 而不是 $ —— $ 是 querySelector（返回单个元素），
         单个 Element 没有 .forEach，会抛 TypeError。而本模块包在 safe() 里，
         异常被吞掉 → 卡片照常渲染、点击却毫无反应，从 F4 上线起一直如此。 */
      $$('.faq__item').forEach(function (el, i) {
        var h3 = $('h3', el);
        var p = $('p', el);
        if (!h3 || !p) return;

        /* 无障碍：h3 不是可聚焦元素，必须显式声明为按钮并提供键盘操作，
           否则屏幕阅读器读不到、键盘用户点不开（F6 的无障碍要求）。 */
        if (!p.id) p.id = 'faq-a-' + (i + 1);
        h3.setAttribute('role', 'button');
        h3.setAttribute('tabindex', '0');
        h3.setAttribute('aria-controls', p.id);

        function setOpen(open) {
          el.classList.toggle('is-open', open);
          h3.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        function toggle() { setOpen(!el.classList.contains('is-open')); }

        setOpen(i === 0);
        h3.addEventListener('click', toggle);
        h3.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
            e.preventDefault();
            toggle();
          }
        });
      });
    });
    /* 首屏文案动画需要重排一次，确保语言切换后序次正确 */
    if (window.I18N) window.I18N.apply(window.I18N.lang);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* D1: 地图脚本空闲加载（#network 不在首屏，不抢首屏带宽） */
  if ('requestIdleCallback' in window) {
    requestIdleCallback(loadMapScript, { timeout: 2500 });
  } else {
    setTimeout(loadMapScript, 1500);
  }
})();
