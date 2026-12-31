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
  var lastRawInput = '';       // 生成 lastPayload 时输入框原始文本

  var SUMMON_TIMEOUT_MS = 8000;
  function makeRef() { return 'REF SM-' + (1000 + Math.floor(Math.random() * 9000)); }

  var advisorSession = null;
  var pendingProject = null;
  var projectProtocol = 0;
  var frozenProject = null;
  var pendingContactReview = null;
  var PROJECT_RETRY_KEY = 'sm-project-retry';
  var PROJECT_RETRY_MS = 2 * 60 * 60 * 1000;
  var CONSULT_DRAFT_KEY = 'sm-advisor-drafts';
  var consultDrafts = [];
  var consentVersion = '';
  var remoteConsent = null;
  var advisorReqSeq = 0;

  function advisorLabels() {
    var lg = window.I18N ? window.I18N.lang : 'zh';
    if (lg === 'en') {
      return {
        btn: 'Refine with Xiaozhao',
        submit: 'Confirm & Submit Project',
        direct: 'Talk to an advisor',
        skip: 'Skip',
        send: 'Apply',
        title: 'Xiaozhao Advisor Brief',
        stageClarify: 'Refining needs',
        stageReview: 'Draft ready',
        stageHandoff: 'Ready for advisor',
        confirmed: 'Confirmed details',
        options: 'Matched / target robots',
        estimate: 'Reference estimate',
        estimateNote: 'Automated reference only · final quote confirmed by advisor',
        costItems: 'Itemised cost scope',
        steps: 'Recommended next steps',
        pending: 'To be verified',
      };
    }
    if (lg === 'ja') {
      return {
        btn: '小召で詳細を詰める',
        submit: '内容を確認して案件送信',
        direct: '担当者に直接相談',
        skip: 'スキップ',
        send: '反映',
        title: '小召アドバイザー初案',
        stageClarify: '条件ヒアリング中',
        stageReview: '初案作成完了',
        stageHandoff: '担当者引継ぎ準備完了',
        confirmed: '確認済み条件',
        options: '対象・候補ロボット',
        estimate: '参考試算',
        estimateNote: '参考試算（確定金額は担当者が正式見積り）',
        costItems: '費用の内訳項目',
        steps: '推奨ステップ',
        pending: '要確認項目',
      };
    }
    return {
      btn: '进入小召多轮细化',
      submit: '确认初案并立项咨询',
      direct: '直接联系顾问',
      skip: '跳过',
      send: '更新方案',
      title: '小召 AI 方案顾问初案',
      stageClarify: '多轮细化中',
      stageReview: '初案已就绪',
      stageHandoff: '待转人工顾问',
      confirmed: '已确认条件',
      options: '推荐 / 核验机型',
      estimate: '参考测算区间',
      estimateNote: '仅供参考测算 · 非最终人工正式报价',
      costItems: '分项费用构成',
      steps: '建议执行步骤',
      pending: '待核实清单',
    };
  }

  var ADVISOR_FACT_LABELS = {
    ownership: { zh: '设备归属', en: 'Ownership', ja: '機材区分' },
    model: { zh: '型号', en: 'Model', ja: '機種' },
    firmware: { zh: '固件版本', en: 'Firmware', ja: 'ファームウェア' },
    quantity: { zh: '台数', en: 'Units', ja: '台数' },
    attendees: { zh: '人数', en: 'Attendees', ja: '人数' },
    city: { zh: '城市', en: 'City', ja: '都市' },
    rawDate: { zh: '预期日期', en: 'Target date', ja: '予定時期' },
    durationDays: { zh: '周期', en: 'Duration', ja: '期間' },
    actMinutes: { zh: '表演时长', en: 'Performance', ja: '演出時間' },
    budget: { zh: '预算', en: 'Budget', ja: 'ご予算' },
    sdkAccess: { zh: '接口权限', en: 'SDK access', ja: 'SDK権限' },
    hardwareTest: { zh: '真机测试', en: 'Hardware test', ja: '実機テスト' },
    hostCue: { zh: '主持配合', en: 'Host cues', ja: '司会連携' },
    contentLangs: { zh: '讲解语言', en: 'Languages', ja: '対応言語' },
    exclusions: { zh: '排除项', en: 'Exclusions', ja: '除外項目' },
    serviceOnly: { zh: '专项服务', en: 'Service scope', ja: '対象範囲' },
    taskGoal: { zh: '核心目标', en: 'Goal', ja: '目的' },
    triggerMode: { zh: '触发方式', en: 'Trigger', ja: '起動方式' },
    rehearsalWindow: { zh: '彩排窗口', en: 'Rehearsal', ja: 'リハーサル' },
    venueArea: { zh: '场地面积', en: 'Floor area', ja: '清掃面積' },
    floorType: { zh: '地面材质', en: 'Floor type', ja: '床材' },
    shifts: { zh: '班次', en: 'Shifts', ja: 'シフト' },
    studentsCount: { zh: '学生人数', en: 'Students', ja: '学生数' },
    curriculumGoal: { zh: '教学目标', en: 'Curriculum', ja: '教育目的' },
    payloadKg: { zh: '搬运载荷', en: 'Payload', ja: '搬送重量' },
    tasksPerHour: { zh: '频次', en: 'Trips/hr', ja: '稼働回数' },
    elevatorAccess: { zh: '梯控对接', en: 'Elevator', ja: 'EV連携' },
    aisleWidth: { zh: '通道宽度', en: 'Aisle width', ja: '通路幅' },
  };

  var ADVISOR_ENUM_LABELS = {
    ownership: {
      owned: { zh: '已有设备', en: 'Owned', ja: '所有済み' },
      rent: { zh: '租赁', en: 'Rental', ja: 'レンタル' },
      buy: { zh: '采购', en: 'Purchase', ja: '購入' },
      unknown: { zh: '待确认', en: 'TBD', ja: '未確認' },
    },
    sdkAccess: {
      yes: { zh: '已具备', en: 'Available', ja: 'あり' },
      none: { zh: '暂无权限', en: 'None', ja: 'なし' },
      unknown: { zh: '待确认', en: 'TBD', ja: '未確認' },
    },
    hardwareTest: {
      available: { zh: '可提供真机', en: 'Available', ja: '可能' },
      unavailable: { zh: '暂无真机', en: 'Unavailable', ja: '不可' },
      unknown: { zh: '待确认', en: 'TBD', ja: '未確認' },
    },
    serviceOnly: {
      training: { zh: '仅师资培训', en: 'Training only', ja: '教員研修のみ' },
      rehearsal: { zh: '仅彩排支持', en: 'Rehearsal only', ja: 'リハ支援のみ' },
      narration: { zh: '仅讲解定制', en: 'Narration only', ja: '案内のみ' },
    },
    triggerMode: {
      operator_cue: { zh: '操作员触发', en: 'Operator cue', ja: '手動トリガー' },
      voice_cue: { zh: '语音触发', en: 'Voice cue', ja: '音声トリガー' },
      timer: { zh: '定时脚本', en: 'Timed script', ja: 'タイムライン' },
    },
    elevatorAccess: {
      yes: { zh: '需对接电梯', en: 'Needed', ja: '必要' },
      no: { zh: '仅单层', en: 'Single floor', ja: 'ワンフロア' },
      unknown: { zh: '待确认', en: 'TBD', ja: '未確認' },
    },
    contentLangs: {
      bilingual: { zh: '双语', en: 'Bilingual', ja: '二言語' },
      zh: { zh: '中文', en: 'Chinese', ja: '中国語' },
      en: { zh: '英文', en: 'English', ja: '英語' },
      ja: { zh: '日文', en: 'Japanese', ja: '日本語' },
    },
    exclusions: {
      dancing: { zh: '不跳舞', en: 'No dancing', ja: 'ダンスなし' },
      travel: { zh: '差旅另计', en: 'Travel extra', ja: '旅費別' },
    },
  };

  function pickLangObj(obj, lg) {
    if (!obj) return '';
    return obj[lg] || obj.zh || obj.en || '';
  }

  function formatBudgetValue(b, lg) {
    if (!b || typeof b !== 'object') return String(b);
    if (b.status === 'undecided') {
      return lg === 'en' ? 'Undecided' : (lg === 'ja' ? '未定' : '待定');
    }
    if (typeof b.amountMinor === 'number' && b.currency) {
      var val = b.currency === 'JPY' ? b.amountMinor : (b.amountMinor / 100);
      var num = Number.isInteger(val) ? val.toLocaleString('en-US') : val.toFixed(2);
      var unit = b.basis === 'daily'
        ? (lg === 'en' ? '/day' : (lg === 'ja' ? '/日' : '/天'))
        : (b.basis === 'total' ? (lg === 'en' ? ' total' : (lg === 'ja' ? ' 総額' : ' 总预算')) : '');
      return b.currency + ' ' + num + unit;
    }
    return '';
  }

  function formatAdvisorFactValue(key, val, lg, allFacts) {
    if (val === undefined || val === null || val === '') return '';
    if (key === 'budget') return formatBudgetValue(val, lg);
    if (key === 'city') {
      return (allFacts && allFacts.state) ? (String(val) + ', ' + String(allFacts.state)) : String(val);
    }
    if (key === 'durationDays') {
      return String(val) + (lg === 'en' ? (Number(val) === 1 ? ' day' : ' days') : (lg === 'ja' ? '日間' : ' 天'));
    }
    if (key === 'quantity') {
      return String(val) + (lg === 'en' ? (Number(val) === 1 ? ' unit' : ' units') : ' 台');
    }
    if (key === 'attendees' || key === 'studentsCount') {
      return String(val) + (lg === 'en' ? ' people' : ' 人');
    }
    if (key === 'actMinutes') {
      return String(val) + (lg === 'en' ? ' min' : (lg === 'ja' ? '分' : ' 分钟'));
    }
    if (key === 'hostCue') {
      if (val === true) return lg === 'en' ? 'Required' : (lg === 'ja' ? '必要' : '需要');
      return lg === 'en' ? 'No' : (lg === 'ja' ? '不要' : '不需要');
    }
    if (Array.isArray(val)) {
      var arrMap = ADVISOR_ENUM_LABELS[key] || {};
      return val.map(function (item) {
        return arrMap[item] ? pickLangObj(arrMap[item], lg) : String(item);
      }).join(' / ');
    }
    var enumMap = ADVISOR_ENUM_LABELS[key];
    if (enumMap && enumMap[val]) return pickLangObj(enumMap[val], lg);
    if (typeof val === 'object') return '';
    return String(val);
  }

  function makeSubmissionId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'prj-' + window.crypto.randomUUID();
    }
    return 'prj-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function ensureAdvisorBox() {
    var box = $('#advisorBox');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'advisorBox';
    box.className = 'advisor-box';
    result.appendChild(box);
    return box;
  }

  function showFactEditor(box, key, value, label, lang) {
    if (busy) return;
    var previous = $('.advisor-fact-edit', box);
    if (previous) previous.remove();
    var editor = document.createElement('div');
    editor.className = 'advisor-fact-edit advisor-actions';
    var fieldLabel = document.createElement('label');
    fieldLabel.textContent = label;
    var enums = ADVISOR_ENUM_LABELS[key];
    var boolean = typeof value === 'boolean';
    var many = Array.isArray(value);
    var numeric = typeof value === 'number';
    var field = document.createElement(enums || boolean ? 'select' : 'input');
    field.className = 'advisor-input';
    field.dataset.fact = key;
    if (enums || boolean) {
      field.multiple = many;
      (boolean ? ['true', 'false'] : Object.keys(enums)).forEach(function (v) {
        var option = document.createElement('option');
        option.value = v;
        option.textContent = boolean ? t(v === 'true' ? 'advisor.yes' : 'advisor.no') : pickLangObj(enums[v], lang);
        option.selected = many ? value.includes(v) : String(value) === v;
        field.appendChild(option);
      });
    } else {
      field.required = true;
      field.type = numeric ? 'number' : 'text';
      if (numeric) { field.min = '1'; field.step = '1'; }
      field.value = key === 'budget' ? (value.original || formatBudgetValue(value, 'en')) : value;
    }
    var save = document.createElement('button');
    save.type = 'button';
    save.className = 'advisor-btn';
    save.textContent = t('advisor.saveFact');
    save.onclick = function () {
      if (!field.reportValidity() || (!many && !field.value.trim())) { field.focus(); return; }
      var val = many ? Array.from(field.selectedOptions).map(function (o) { return o.value; })
        : boolean ? field.value === 'true' : numeric ? Number(field.value) : field.value.trim();
      answerAdvisor({ id: key }, val);
    };
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
    fieldLabel.appendChild(field);
    editor.appendChild(fieldLabel);
    editor.appendChild(save);
    $('.advisor-chips', box).insertAdjacentElement('afterend', editor);
    field.focus();
  }

  function renderModelConsent(version) {
    consentVersion = typeof version === 'string' ? version : '';
    if (!consentVersion && remoteConsent) {
      remoteConsent.closest('label').remove();
      remoteConsent = null;
    }
    if (!consentVersion || remoteConsent) return;
    var label = document.createElement('label');
    label.className = 'advisor-confirm';
    remoteConsent = document.createElement('input');
    remoteConsent.type = 'checkbox';
    remoteConsent.id = 'advisorModelConsent';
    label.appendChild(remoteConsent);
    var copy = document.createElement('span');
    copy.setAttribute('data-i18n', 'advisor.modelConsent');
    copy.textContent = t('advisor.modelConsent');
    label.appendChild(copy);
    form.insertAdjacentElement('afterend', label);
    remoteConsent.addEventListener('change', function () {
      var session = advisorSession;
      if (remoteConsent.checked || !session) return;
      if (session.remoteRequest && busy) {
        if (session.cancel) session.cancel();
        sendNextTurn(session);
        return;
      }
      if (session.data) {
        session.data.proposed = [];
        session.data.conflicts = [];
        if (!busy) paintTurn(session.data);
      }
    });
  }

  function showModelCandidates(box, session, response, lg) {
    var entries = (response.proposed || []).concat((response.conflicts || []).map(function (c) {
      return { field: c.field, value: c.proposed, evidence: c.evidence, conflict: true };
    }));
    if (!session.rejectedModel) session.rejectedModel = {};
    entries.forEach(function (entry) {
      if (!ADVISOR_FACT_LABELS[entry.field]) return;
      var key = JSON.stringify([entry.field, entry.value, entry.evidence]);
      if (session.rejectedModel[key]) return;
      var row = document.createElement('div');
      row.className = 'advisor-plan adviser-model-candidate';
      var label = document.createElement('p');
      var display = formatAdvisorFactValue(entry.field, entry.value, lg, response.confirmed);
      label.textContent = t(entry.conflict ? 'advisor.modelConflict' : 'advisor.modelSuggestion') + ' · ' +
        pickLangObj(ADVISOR_FACT_LABELS[entry.field], lg) + ' ' + display;
      row.appendChild(label);
      var cite = document.createElement('p');
      cite.textContent = t('advisor.modelEvidence') + ' “' + entry.evidence + '”';
      row.appendChild(cite);
      [true, false].forEach(function (accepted) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'advisor-btn';
        button.dataset.modelCandidate = accepted ? 'accept' : 'reject';
        button.textContent = t(accepted ? 'advisor.modelAccept' : 'advisor.modelReject');
        button.addEventListener('click', function () {
          if (session !== advisorSession || busy) return;
          session.rejectedModel[key] = true;
          if (accepted) answerAdvisor({ id: entry.field }, entry.value);
          row.remove();
        });
        row.appendChild(button);
      });
      box.appendChild(row);
    });
  }

  function renderAdvisorBox() {
    if (!result || (location.protocol !== 'http:' && location.protocol !== 'https:')) return;
    var box = ensureAdvisorBox();
    var L = advisorLabels();
    var lg = window.I18N ? window.I18N.lang : 'zh';
    box.textContent = '';
    if (!advisorSession || !advisorSession.data) return;
    var d = advisorSession.data;
    var head = document.createElement('div');
    head.className = 'advisor-box__head';
    var ttl = document.createElement('strong');
    ttl.textContent = (d.draft && d.draft.headline) ? d.draft.headline : L.title;
    var stagePill = document.createElement('span');
    stagePill.className = 'advisor-stage';
    stagePill.textContent = d.stage === 'review' ? L.stageReview : (d.stage === 'handoff' ? L.stageHandoff : L.stageClarify);
    head.appendChild(ttl);
    head.appendChild(stagePill);
    box.appendChild(head);

    var facts = d.confirmed || {};
    var fKeys = Object.keys(facts).filter(function (k) {
      return k !== 'state' && k !== 'market';
    });
    if (fKeys.length) {
      var chips = document.createElement('div');
      chips.className = 'advisor-chips';
      fKeys.forEach(function (k) {
        var valTxt = formatAdvisorFactValue(k, facts[k], lg, facts);
        if (!valTxt) return;
        var labelTxt = ADVISOR_FACT_LABELS[k] ? pickLangObj(ADVISOR_FACT_LABELS[k], lg) : k;
        var sp = document.createElement('button');
        sp.type = 'button';
        sp.className = 'advisor-chip';
        sp.dataset.editFact = k;
        sp.setAttribute('aria-label', t('advisor.editFact').replace('{field}', labelTxt));
        sp.addEventListener('click', function () { showFactEditor(box, k, facts[k], labelTxt, lg); });
        var sk = document.createElement('span');
        sk.className = 'advisor-chip__k';
        sk.textContent = labelTxt + (lg === 'en' ? ': ' : '：');
        var sv = document.createElement('span');
        sv.className = 'advisor-chip__v';
        sv.textContent = valTxt;
        sp.appendChild(sk);
        sp.appendChild(sv);
        chips.appendChild(sp);
      });
      if (chips.childNodes.length) box.appendChild(chips);
    }

    /* P3 规划结果：推荐/核验机型、参考测算、分项费用、执行步骤 */
    var draft = d.draft || {};
    var hasPlan = (Array.isArray(draft.options) && draft.options.length)
      || draft.referenceEstimate
      || (Array.isArray(draft.costItems) && draft.costItems.length)
      || (Array.isArray(draft.steps) && draft.steps.length);
    if (hasPlan) {
      var planCard = document.createElement('div');
      planCard.className = 'advisor-plan';

      if (Array.isArray(draft.options) && draft.options.length) {
        var optSec = document.createElement('div');
        optSec.className = 'advisor-plan__sec';
        var optK = document.createElement('span');
        optK.className = 'advisor-plan__k';
        optK.textContent = L.options;
        var optList = document.createElement('div');
        optList.className = 'advisor-models';
        var allowed = draft.options.slice(0, 2);
        if (!allowed.some(function (o) { return o.id === advisorSession.selectedOption; })) advisorSession.selectedOption = '';
        [{ id: '', label: t('advisor.manualOption') }].concat(allowed).forEach(function (o) {
          var badgeEl = document.createElement('label');
          badgeEl.className = 'advisor-model';
          var radio = document.createElement('input');
          radio.type = 'radio';
          radio.name = 'advisor-plan-choice';
          radio.value = o.id;
          radio.checked = o.id === (advisorSession.selectedOption || '');
          radio.addEventListener('change', function () {
            if (radio.checked && advisorSession && advisorSession.data === d) {
              advisorSession.selectedOption = o.id;
              var confirm = $('#advisorReviewConfirm', box);
              if (confirm) confirm.checked = false;
            }
          });
          badgeEl.appendChild(radio);
          badgeEl.appendChild(document.createTextNode((o.label || o.id) + (o.reason ? ' · ' + o.reason : '')));
          optList.appendChild(badgeEl);
        });
        optSec.appendChild(optK);
        optSec.appendChild(optList);
        planCard.appendChild(optSec);
      }

      if (draft.referenceEstimate && draft.referenceEstimate.display) {
        var est = document.createElement('div');
        est.className = 'advisor-estimate';
        var amt = document.createElement('span');
        amt.className = 'advisor-estimate__amt';
        amt.textContent = L.estimate + ' · ' + draft.referenceEstimate.display;
        var note = document.createElement('span');
        note.className = 'advisor-estimate__note';
        note.textContent = [draft.referenceEstimate.basis, draft.referenceEstimate.scope,
          typeof draft.referenceEstimate.taxIncluded === 'boolean'
            ? t(draft.referenceEstimate.taxIncluded ? 'advisor.taxIncluded' : 'advisor.taxExcluded') : '',
          L.estimateNote].filter(Boolean).join(' · ');
        est.appendChild(amt);
        est.appendChild(note);
        planCard.appendChild(est);
      }

      if (Array.isArray(draft.costItems) && draft.costItems.length) {
        var costSec = document.createElement('div');
        costSec.className = 'advisor-plan__sec';
        var costK = document.createElement('span');
        costK.className = 'advisor-plan__k';
        costK.textContent = L.costItems;
        var costUl = document.createElement('ul');
        costUl.className = 'advisor-costs';
        draft.costItems.forEach(function (it) {
          var li = document.createElement('li');
          li.textContent = it;
          costUl.appendChild(li);
        });
        costSec.appendChild(costK);
        costSec.appendChild(costUl);
        planCard.appendChild(costSec);
      }

      if (Array.isArray(draft.steps) && draft.steps.length) {
        var stSec = document.createElement('div');
        stSec.className = 'advisor-plan__sec';
        var stK = document.createElement('span');
        stK.className = 'advisor-plan__k';
        stK.textContent = L.steps;
        var stOl = document.createElement('ol');
        stOl.className = 'advisor-steps';
        draft.steps.forEach(function (s) {
          var li = document.createElement('li');
          li.textContent = s;
          stOl.appendChild(li);
        });
        stSec.appendChild(stK);
        stSec.appendChild(stOl);
        planCard.appendChild(stSec);
      }
      if (draft.acceptance) {
        var acceptance = document.createElement('p');
        acceptance.textContent = t('advisor.acceptance') + ' ' + draft.acceptance;
        planCard.appendChild(acceptance);
      }
      if (draft.exclusions && draft.exclusions.length) {
        var exclusions = document.createElement('p');
        exclusions.textContent = pickLangObj(ADVISOR_FACT_LABELS.exclusions, lg) + ' ' +
          draft.exclusions.map(function (name) { return pickLangObj(ADVISOR_ENUM_LABELS.exclusions[name], lg) || name; }).join('、');
        planCard.appendChild(exclusions);
      }

      box.appendChild(planCard);
    }

    if (Array.isArray(d.nextQuestions) && d.nextQuestions.length) {
      var qWrap = document.createElement('div');
      qWrap.className = 'advisor-qs';
      d.nextQuestions.forEach(function (q) {
        var row = document.createElement('div');
        row.className = 'advisor-q';
        var ql = document.createElement('div');
        ql.className = 'advisor-q__label';
        ql.textContent = q.label;
        row.appendChild(ql);
        var act = document.createElement('div');
        act.className = 'advisor-q__act';
        if (Array.isArray(q.options) && q.options.length) {
          q.options.forEach(function (opt) {
            var ob = document.createElement('button');
            ob.type = 'button';
            ob.className = 'advisor-opt';
            ob.textContent = opt.label;
            ob.addEventListener('click', function () {
              answerAdvisor(q, opt.value);
            });
            act.appendChild(ob);
          });
        } else {
          var qi = document.createElement('input');
          qi.type = q.type === 'number' ? 'number' : 'text';
          qi.className = 'advisor-input';
          qi.setAttribute('aria-label', q.label);
          if (q.type === 'number') { qi.min = '1'; qi.step = '1'; }
          qi.value = advisorSession.inputs[q.id] || '';
          qi.addEventListener('input', function () { advisorSession.inputs[q.id] = qi.value; });
          qi.placeholder = t('directory.answer');
          var submitVal = function () {
            var val = qi.value.trim();
            if (!val) return;
            if (q.type === 'number' && !qi.reportValidity()) return;
            answerAdvisor(q, q.type === 'number' ? Number(val) : val, val);
          };
          var sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'advisor-opt';
          sb.textContent = L.send;
          sb.addEventListener('click', submitVal);
          qi.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              submitVal();
            }
          });
          act.appendChild(qi);
          act.appendChild(sb);
        }
        if (q.skippable) {
          var sk = document.createElement('button');
          sk.type = 'button';
          sk.className = 'advisor-skip';
          sk.textContent = L.skip;
          sk.addEventListener('click', function () {
            answerAdvisor(q, '__skip__');
          });
          act.appendChild(sk);
        }
        row.appendChild(act);
        qWrap.appendChild(row);
      });
      box.appendChild(qWrap);
    }

    if (Array.isArray(draft.pending) && draft.pending.length) {
      var pend = document.createElement('div');
      pend.className = 'advisor-pending';
      pend.textContent = L.pending + '：' + draft.pending.join('；');
      box.appendChild(pend);
    }

    showModelCandidates(box, advisorSession, d, lg);
    var actions = document.createElement('div');
    actions.className = 'advisor-actions';
    var review = document.createElement('label');
    review.className = 'advisor-confirm';
    var reviewed = document.createElement('input');
    reviewed.type = 'checkbox';
    reviewed.id = 'advisorReviewConfirm';
    review.appendChild(reviewed);
    review.appendChild(document.createTextNode(t('advisor.confirmFacts')));
    box.appendChild(review);

    var cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'advisor-btn advisor-btn--primary';
    cta.textContent = L.submit;
    cta.addEventListener('click', function () {
      if (!reviewed.checked) {
        toast(t('advisor.confirmFacts'));
        reviewed.focus();
        return;
      }
      if (frozenProject && !window.confirm(t('modal.projectNew'))) {
        resumeProject();
        return;
      }
      forgetProject();
      trackConsultation('confirm', advisorSession);
      pendingProject = {
        submissionId: makeSubmissionId(),
        draftId: advisorSession.draftId,
        lang: d.lang,
        project: {
          v: 1,
          market: d.market === 'US' ? 'US' : 'global',
          flow: d.flow || 'other',
          cardId: selection && selection.source && !selection.catalogProduct ? selection.source.replace(/^card:/, '') : '',
          revision: d.revision || 0,
          original: advisorSession.original || lastNeed || input.value.trim(),
          facts: d.confirmed || {},
          selectedIds: advisorSession.selectedOption ? [advisorSession.selectedOption] : [],
          pending: (d.draft && Array.isArray(d.draft.pending)) ? d.draft.pending.slice(0, 30) : [],
          customerConfirmed: reviewed.checked,
          catalogVersion: d.catalogVersion,
          knowledgeVersion: d.knowledgeVersion,
        },
      };
      window.__smSource = 'advisor:' + (d.flow || 'other') + ':' + (d.market || 'global');
      if (pendingContactReview && pendingContactReview.draftId === pendingProject.draftId) {
        try { sessionStorage.setItem(DRAFT_KEY + ':project:' + pendingProject.submissionId, pendingContactReview.draft); }
        catch (error) { /* 当前输入仍可继续填写 */ }
        pendingContactReview = null;
      }
      openModal('client');
      var summary = [
        d.draft && d.draft.headline ? d.draft.headline : '',
        advisorDetails(),
        advisorSession.original ? t('advisor.original') + ' ' + advisorSession.original : '',
        (d.draft && d.draft.pending && d.draft.pending.length) ? (L.pending + ': ' + d.draft.pending.join('; ')) : '',
      ].filter(Boolean).join('\n');
      applyContactPrefill(summary);
    });
    actions.appendChild(cta);

    var directBtn = document.createElement('button');
    directBtn.type = 'button';
    directBtn.className = 'advisor-btn advisor-btn--ghost';
    directBtn.textContent = L.direct;
    directBtn.addEventListener('click', function () {
      if (selection) contactForService();
      else contactForFree(advisorSession.original || input.value.trim());
    });
    actions.appendChild(directBtn);

    box.appendChild(actions);
  }

  function clearAdvisor(keepDraft) {
    if (advisorSession && !keepDraft) removeConsultDraft(advisorSession.draftId);
    advisorReqSeq++;
    if (advisorSession && advisorSession.cancel) advisorSession.cancel();
    advisorSession = null;
    if (metricDraftObserver) metricDraftObserver.disconnect();
    pendingProject = null;
    lastPayload = null;
    lastNeed = lastRawInput = '';
    setMatching(false);
    live.textContent = '';
    refEl.textContent = 'REF —';
    badge.textContent = t('summon.ready');
    form.classList.remove('is-done');
    result.classList.remove('is-done', 'is-shown', 'is-unavailable');
    var box = $('#advisorBox');
    if (box) box.textContent = '';
    drawConsultDrafts();
  }

  function writeConsultDrafts() {
    try {
      if (consultDrafts.length) sessionStorage.setItem(CONSULT_DRAFT_KEY, JSON.stringify(consultDrafts));
      else sessionStorage.removeItem(CONSULT_DRAFT_KEY);
    } catch (error) { /* 内存草稿仍可用 */ }
    drawConsultDrafts();
  }

  function removeConsultDraft(id) {
    if (!id) return;
    consultDrafts = consultDrafts.filter(function (d) { return d.id !== id; });
    writeConsultDrafts();
  }

  function rememberConsultation(session) {
    var d = session.data;
    var draft = { id: session.draftId, original: session.original, raw: lastRawInput, flow: d.flow,
      market: session.market, source: session.source, revision: d.revision, facts: d.confirmed, skipped: d.skipped,
      expires: Date.now() + PROJECT_RETRY_MS };
    consultDrafts = [draft].concat(consultDrafts.filter(function (v) { return v.id !== draft.id && v.expires > Date.now(); })).slice(0, 4);
    writeConsultDrafts();
  }

  function openConsultDraft(draft) {
    if (draft.expires <= Date.now()) { removeConsultDraft(draft.id); return; }
    clearAdvisor(true);
    market.value = draft.market;
    applyMarket();
    selection = draft.source ? { flow: draft.flow, source: draft.source } : null;
    updatePrompt();
    input.value = lastRawInput = draft.raw;
    input.dataset.auto = '0';
    lastNeed = draft.original;
    advisorSession = {
      draftId: draft.id, original: draft.original, lang: window.I18N.lang, market: draft.market,
      flow: draft.flow, source: draft.source, queue: [], inputs: {}, freshCheck: true,
      data: { flow: draft.flow, confirmed: draft.facts, skipped: draft.skipped, revision: draft.revision },
    };
    sendNextTurn(advisorSession);
  }

  function drawConsultDrafts() {
    if (!/^https?:$/.test(location.protocol)) return;
    var panel = $('#smConsultDrafts');
    if (regionalAdvisorEnabled() || !consultDrafts.length) { if (panel) panel.remove(); return; }
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'smConsultDrafts';
      panel.className = 'advisor-actions';
      form.insertAdjacentElement('afterend', panel);
    }
    panel.textContent = '';
    function action(label, key, handler, target) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'advisor-btn';
      button.dataset.consultAction = key;
      button.textContent = label;
      button.onclick = handler;
      target.appendChild(button);
    }
    consultDrafts.forEach(function (draft, i) {
      var active = advisorSession && advisorSession.draftId === draft.id;
      var row = document.createElement('span');
      row.dataset.consultId = draft.id;
      if (!active) action(t('advisor.resumeDraft') + ' ' + (i + 1) + ' · ' + t('directory.' + draft.flow), 'resume',
        function () { openConsultDraft(draft); }, row);
      action(t('advisor.clearDraft') + ' ' + (i + 1), 'clear', function () {
        if (active) { clearAdvisor(); input.value = ''; }
        else removeConsultDraft(draft.id);
      }, row);
      panel.appendChild(row);
    });
    if (advisorSession) action(t('advisor.newDraft'), 'new', function () {
      clearAdvisor(true);
      selection = null;
      updatePrompt();
      input.value = '';
      input.focus();
    }, panel);
  }

  function setMatching(active) {
    busy = active;
    btn.disabled = active;
    stateEl.textContent = active ? 'MATCHING' : 'READY';
    stateEl.classList.toggle('is-busy', active);
    form.classList.toggle('is-busy', active);
    result.setAttribute('aria-busy', String(active));
    steps.forEach(function (step, i) { step.classList.toggle('is-on', active && i === 0); });
    var submit = $('.advisor-btn--primary', result);
    if (submit) submit.disabled = active;
  }

  function paintTurn(d) {
    var facts = d.confirmed;
    var lg = d.lang;
    function fact(k) { return formatAdvisorFactValue(k, facts[k], lg, facts); }
    var summary = {
      robot: [fact('model') || fact('ownership'), fact('quantity')].filter(Boolean).join(' · '),
      scene: t('directory.' + d.flow),
      deploy: fact('city'),
      delivery: [fact('rawDate'), fact('durationDays')].filter(Boolean).join(' · ')
    };
    $$('.rcell__v', result).forEach(function (el) {
      el.textContent = summary[el.getAttribute('data-slot')] || t('summon.unknown');
    });
    lastPayload = { ref: makeRef() };
    refEl.textContent = lastPayload.ref;
    badge.textContent = t('summon.done');
    result.classList.remove('is-unavailable');
    result.classList.add('is-done', 'is-shown');
    form.classList.add('is-done');
    live.textContent = [badge.textContent, summary.scene, summary.robot, summary.deploy].filter(Boolean).join(' · ');
    renderAdvisorBox();
    watchConsultationDraft(advisorSession);
  }

  function showTurnError(session, invalid) {
    lastPayload = null;
    refEl.textContent = 'REF —';
    badge.textContent = t('summon.unavailable');
    result.classList.remove('is-done');
    result.classList.add('is-shown', 'is-unavailable');
    form.classList.remove('is-done');
    var box = ensureAdvisorBox();
    box.textContent = '';
    var notice = document.createElement('p');
    notice.textContent = t(invalid ? 'summon.correct' : 'summon.failed');
    live.textContent = notice.textContent;
    box.appendChild(notice);
    var actions = document.createElement('div');
    actions.className = 'advisor-actions';
    function action(label, click) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'advisor-btn';
      b.textContent = label;
      b.addEventListener('click', click);
      actions.appendChild(b);
    }
    var onlinePage = /^https?:$/.test(location.protocol);
    if (onlinePage && !invalid) action(t('summon.retry'), function () {
      if (advisorSession !== session || busy) return;
      $$('button', actions).forEach(function (b) { b.disabled = true; });
      sendNextTurn(session);
    });
    if (invalid && session.data) action(t('summon.edit'), function () {
      session.queue = [];
      paintTurn(session.data);
    });
    action(advisorLabels().direct, function () {
      if (selection) contactForService();
      else contactForFree(session.original);
    });
    var mail = document.createElement('a');
    mail.textContent = contactEmailFallback();
    mail.href = 'mailto:' + mail.textContent;
    actions.appendChild(mail);
    box.appendChild(actions);
  }

  // 同屏两问按点击顺序串行写入，每次只以刚确认的服务端事实构造下一轮。
  function answerAdvisor(q, value, text) {
    var session = advisorSession;
    if (!session || !session.data || session.queue.some(function (a) { return a.field === q.id; })) return;
    session.queue.push({ field: q.id, value: value, text: text || '' });
    if (!busy) sendNextTurn(session);
  }

  function sendNextTurn(session) {
    if (regionalAdvisorEnabled()) { clearAdvisor(true); return; }
    var seq = ++advisorReqSeq;
    var prev = session.data;
    var item = session.queue[0];
    var body = {
      v: 1, lang: session.lang, market: session.market, original: session.original,
      flow: prev ? prev.flow : session.flow, facts: prev ? prev.confirmed : (session.prefillFacts || {}),
      skipped: prev ? prev.skipped : [],
      utterance: item ? item.text : session.freshCheck ? '' : (session.catalogUtterance ?? session.original),
      revision: prev ? prev.revision + 1 : 0, turnCount: prev ? prev.revision + 2 : 1,
      remoteAllowed: !!(remoteConsent && remoteConsent.checked && consentVersion && !item && !session.freshCheck)
    };
    if (body.remoteAllowed) body.consentVersion = consentVersion;
    session.remoteRequest = body.remoteAllowed;
    if (item) body.answer = { field: item.field, value: item.value };
    if (session.freshCheck) body.turnCount = Math.min(1001, body.turnCount);
    setMatching(true);
    live.textContent = badge.textContent = t('summon.matching');
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer;
    function finish(data, invalid) {
      if (session !== advisorSession || seq !== advisorReqSeq) return;
      advisorReqSeq++;
      clearTimeout(timer);
      session.cancel = null;
      setMatching(false);
      if (!data || data.v !== 1 || data.revision !== body.revision || data.market !== body.market ||
          data.lang !== body.lang || !data.flow || !data.confirmed || !data.draft ||
          !Array.isArray(data.missing) || !Array.isArray(data.nextQuestions) || !Array.isArray(data.draft.steps) ||
          !data.nextQuestions.every(function (q) { return q && q.id && typeof q.label === 'string'; })) {
        showTurnError(session, invalid);
        return;
      }
      session.data = data;
      session.freshCheck = false;
      if (item) {
        session.queue.shift();
        if (!data.missing.includes(item.field)) delete session.inputs[item.field];
      }
      if (session.queue.length) sendNextTurn(session);
      else {
        rememberConsultation(session);
        paintTurn(data);
      }
    }
    if (!/^https?:$/.test(location.protocol) || !window.fetch) { finish(null); return; }
    session.cancel = function () { clearTimeout(timer); if (ctrl) ctrl.abort(); };
    timer = setTimeout(function () {
      if (ctrl) ctrl.abort();
      finish(null);
    }, SUMMON_TIMEOUT_MS);
    fetch('/api/advisor/turn', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) { finish(null, r.status === 400 || r.status === 413); return; }
      return r.json().then(function (data) { finish(data); });
    })['catch'](function () { finish(null); });
  }

  function regionalAdvisorEnabled() {
    return document.documentElement.hasAttribute('data-pc-advisor');
  }
  document.addEventListener('pc:reset', function (e) {
    if (!regionalAdvisorEnabled()) return;
    if (e.detail === 'change' || e.detail === 'leave') {
      clearAdvisor(true);
      input.value = '';
      answers.clear();
      selection = null;
      updatePrompt();
    }
  });
  function runSummon(text) {
    var raw = (text || '').trim();
    var title = selection ? (selection.name || t('directory.' + selection.flow)) : '';
    var need = raw && title ? (title + '：' + raw) : (raw || title);
    if (!need) {
      input.focus();
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    if (regionalAdvisorEnabled()) {
      var chosen = selection?.flow;
      var pc = window.Pc;
      if (!pc || !window.PcAdvisor) { live.textContent = t('summon.failed'); return; }
      var at = pc.epoch;
      Promise.resolve(pc.ready).then(function () {
        if (at !== pc.epoch) return;
        if (!pc.context) { pc.choose(); return; }
        clearAdvisor(true);
        window.PcAdvisor.start({ utterance: need, selected: chosen });
      }).catch(function () { live.textContent = pc.unavailable(); });
      return;
    }
    if (busy && lastNeed === need) return;
    clearAdvisor();
    input.removeAttribute('aria-invalid');
    lastNeed = need;
    lastRawInput = raw;
    if (selection) answers.set(selection.source, input.value);
    advisorSession = {
      draftId: makeSubmissionId(), original: need, lang: window.I18N ? window.I18N.lang : 'zh',
      market: market.value, flow: selection ? selection.flow : undefined,
      source: selection ? selection.source : '', data: null, queue: [], inputs: {},
      catalogUtterance: selection?.catalogProduct ? raw : undefined,
      prefillFacts: selection?.catalogProduct ? { model: selection.catalogProduct, ownership: selection.flow } : null
    };
    trackConsultation('start', advisorSession);
    sendNextTurn(advisorSession);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    runSummon(input.value);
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
    var cur = input.value.trim();
    if (advisorSession && cur !== lastRawInput) clearAdvisor();
  });
  input.addEventListener('focus', function () { form.classList.add('is-expanded'); });

  /* Ctrl / ⌘ + Enter 提交（单行 <input> 的 Enter 已由表单原生处理） */
  input.addEventListener('keydown', function (e) {
    if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  /* 语言切换：重绘或复位 */
  document.addEventListener('langchange', function () {
    if (input.dataset.auto === '1') input.value = '';

    if (advisorSession && advisorSession.lang !== window.I18N.lang) {
      var draft = consultDrafts.find(function (d) { return d.id === advisorSession.draftId; });
      if (draft) openConsultDraft(draft);
      else clearAdvisor(true);
    }
    drawConsultDrafts();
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
  var modalEpoch = 0;
  var modalDraftKey = '';

  function setModalMode(m, role) {
    mode = m === 'partner' ? 'partner' : 'client';
    var P = mode === 'partner';

    $('#modalKind').setAttribute('data-i18n', role ? 'partner.' + role : P ? 'modal.labelPartner' : 'modal.label');
    $('#modalTitle').setAttribute('data-i18n', P ? 'modal.titlePartner' : 'modal.title');
    $('.modal__sub').setAttribute('data-i18n', P ? 'modal.subPartner' : 'modal.sub');
    msgLabel.setAttribute('data-i18n', P ? 'modal.msgPartner' : 'modal.msg');
    $('textarea[name="message"]', contactForm)
      .setAttribute('data-i18n-placeholder', role ? 'partner.' + role + '.example' : P ? 'modal.msgPartnerPh' : 'modal.msgPh');
    submitBtn.setAttribute('data-i18n', P ? 'modal.submitPartner' : 'modal.submit');

    window.I18N.apply(window.I18N.lang);
  }

  /* D5: 表单草稿自动保存（sessionStorage）—— 误关弹窗/刷新不丢已填内容 */
  var DRAFT_KEY = 'sm-contact-draft';
  var lastPrefill = '';
  function sessionStorageSafe(key) {
    try { return sessionStorage.getItem(key); } catch (error) { return null; }
  }
  function activeProject() {
    return mode === 'client' && pendingProject && /^advisor:/.test(window.__smSource || '');
  }
  function draftKey() {
    var ctx = regionalDraft();
    if (ctx) return [DRAFT_KEY, 'pc', ctx.region, ctx.market, ctx.area.area_ref, ctx.subject_ref, mode].join(':');
    if (activeProject()) return DRAFT_KEY + ':project:' + pendingProject.submissionId;
    return DRAFT_KEY + ':' + mode + ':' + (window.__smSource || 'contact');
  }

  function forgetProject() {
    try {
      if (frozenProject) sessionStorage.removeItem(DRAFT_KEY + ':project:' + frozenProject.snapshot.submissionId);
      sessionStorage.removeItem(PROJECT_RETRY_KEY);
    } catch (error) { /* 会话存储不可用时仍清理内存 */ }
    frozenProject = null;
    drawProjectRetry();
  }

  function resumeProject() {
    if (!frozenProject) return;
    if (frozenProject.expires <= Date.now()) { forgetProject(); return; }
    pendingProject = frozenProject.snapshot;
    window.__smSource = frozenProject.source;
    openModal('client');
    setFormError('modal.projectReceipt');
  }

  function drawProjectRetry() {
    var retry = $('#smProjectRetry');
    if (!frozenProject) { if (retry) retry.remove(); return; }
    if (!retry) {
      retry = document.createElement('div');
      retry.id = 'smProjectRetry';
      retry.className = 'advisor-actions';
      form.insertAdjacentElement('afterend', retry);
    }
    retry.textContent = '';
    [
      ['modal.projectResume', resumeProject],
      ['modal.projectDiscard', function () {
        if (!window.confirm(t('modal.projectDiscardConfirm'))) return;
        if (pendingProject && pendingProject.submissionId === frozenProject.snapshot.submissionId) pendingProject = null;
        forgetProject();
      }],
    ].forEach(function (entry) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'advisor-btn';
      button.textContent = t(entry[0]);
      button.onclick = entry[1];
      retry.appendChild(button);
    });
  }

  async function contactSignature(payload) {
    if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) return null;
    var text = JSON.stringify([payload.name, payload.email.toLowerCase(), payload.company, payload.message, payload.lang]);
    var bytes = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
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
      if (!saved && !selection && !regionalDraft()) {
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

  // 保留未选区和旧项目协议。已选定的新受理方不能在失败时切回旧站。
  var regionalReceipt = null;
  function showRegionalContact() {
    if (!window.Pc || !contactForm || !document.documentElement.hasAttribute('data-pc-inquiries')) return;
    var prior = contactForm.querySelector('[data-pc-consent]');
    if (prior) prior.remove();
    var ctx = window.Pc.context;
    if (activeProject() || !ctx) return;
    if (!ctx.inquiries?.kinds?.includes(mode)) {
      submitBtn.before(Pc.el('p', { 'data-pc-consent': true, role: 'status' },
        Pc.t('此服务地暂未开放此类咨询。', 'This inquiry type is unavailable here.', '選択地域ではこの相談を受け付けていません。')));
      submitBtn.disabled = true;
      return;
    }
    var wording = Pc.t('我同意将本次咨询提交到所选服务地，适用隐私条款版本 ',
      'I consent to sending this inquiry to the selected area under privacy revision ',
      '選択した地域への相談送信とプライバシーポリシーに同意します。版 ');
    var label = Pc.el('label', { 'data-pc-consent': true, class: 'pc-contact-opt' },
      Pc.el('input', { type: 'checkbox', required: true }), Pc.label(ctx.area) + ' · ' + wording + ctx.inquiries.consent_rev);
    submitBtn.before(label);
  }
  document.addEventListener('pc:reset', function (event) {
    var label = contactForm.querySelector('[data-pc-consent]');
    if (label) label.remove();
    if (event.detail === 'change') {
      regionalReceipt = null;
      if (!modal.hidden && !activeProject()) { contactForm.reset(); closeModal(); }
    }
  });
  async function sendContactToOwner(payload, project) {
    if (project || !document.documentElement.hasAttribute('data-pc-inquiries')) {
      return submitContact(payload, project && canTrackConsultation() ? metricSessionId(project.draftId) : '');
    }
    if (!window.Pc) throw new Error('Regional intake unavailable');
    await Pc.ready;
    var ctx = Pc.context;
    var label = contactForm.querySelector('[data-pc-consent]');
    if (!label && ctx?.inquiries?.kinds?.includes(payload.kind)) {
      showRegionalContact();
      throw new Error('Consent required');
    }
    if (!label && !regionalReceipt && !ctx) return submitContact(payload, '');
    if (!label || !ctx || !label.querySelector('input')?.checked || !ctx.inquiries.kinds.includes(payload.kind)) {
      throw new Error('Regional confirmation required');
    }
    regionalReceipt = ctx.market;
    var ack = await Pc.accept({ kind: payload.kind, source: 'site.contact', locale: payload.lang,
      area_ref: ctx.area.area_ref, consent_rev: ctx.inquiries.consent_rev, website: payload.website,
      contact: { name: payload.name, email: payload.email, company: payload.company }, message: payload.message });
    Pc.stage('last_receipt', ack.ref, 86400000);
    regionalReceipt = null;
    return { ok: true, regional: true, id: ack.ref, replayed: ack.replayed };
  }


  function regionalDraft() {
    return !activeProject() && document.documentElement.hasAttribute('data-pc-inquiries') && window.Pc?.context;
  }
  document.addEventListener('pc:context', function () {
    if (modal.hidden || activeProject() || !document.documentElement.hasAttribute('data-pc-inquiries')) return;
    if (modalDraftKey !== draftKey()) {
      contactForm.reset();
      modalDraftKey = draftKey();
      restoreDraft();
    }
    submitBtn.disabled = false;
    showRegionalContact();
  });

  function openModal(m, role) {
    var opening = ++modalEpoch;
    setModalMode(m, role);
    var key = draftKey();
    if (key !== modalDraftKey) contactForm.reset();
    modalDraftKey = key;
    submitBtn.disabled = false;
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('is-locked');
    restoreDraft();                       // D5: 回填草稿
    showRegionalContact();
    requestAnimationFrame(function () {
      if (opening === modalEpoch) modal.classList.add('is-open');
    });
    setTimeout(function () {
      if (opening !== modalEpoch) return;
      var first = $('input[name="name"]', contactForm);
      if (first) first.focus();
    }, 260);
  }

  function closeModal() {
    var closing = ++modalEpoch;
    modal.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    setTimeout(function () {
      if (closing !== modalEpoch) return;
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
      pendingProject = null;
      openModal('client');
    });
  });
  $$('[data-open-partner]').forEach(function (b) {
    b.addEventListener('click', function () {
      var role = b.dataset.openPartner;
      pendingProject = null;
      // 沿用线索来源区分合作方向，草稿和去重也随来源隔离。
      window.__smSource = role ? 'partner:' + role : 'partner';
      openModal('partner', role);
    });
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

  /* 只有后端确认接收才能显示成功。 */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var CONTACT_ENDPOINT = (location.protocol === 'http:' || location.protocol === 'https:')
    ? '/api/contact'
    : '';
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

  function showProjectUnavailable() {
    setFormError('modal.projectUnavailable');
    if (!formErr) return;
    var fallback = document.createElement('button');
    fallback.type = 'button';
    fallback.className = 'advisor-btn';
    fallback.dataset.projectFallback = '1';
    fallback.textContent = t('modal.projectFallback');
    fallback.onclick = function () {
      if (pendingProject && frozenProject && pendingProject.submissionId === frozenProject.snapshot.submissionId &&
          !window.confirm(t('modal.projectDiscardConfirm'))) return;
      var oldKey = draftKey();
      forgetProject();
      pendingProject = null;
      window.__smSource = 'contact';
      try { sessionStorage.removeItem(oldKey); } catch (error) { /* noop */ }
      saveDraft();
      setFormError('');
      submitBtn.focus();
    };
    formErr.appendChild(fallback);
  }

  function submitContact(payload, advisorSessionId) {
    if (!CONTACT_ENDPOINT) return Promise.reject(new Error('static'));
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, CONTACT_TIMEOUT_MS);
    var headers = { 'Content-Type': 'application/json' };
    if (advisorSessionId) headers['X-SM-Advisor-Session'] = advisorSessionId;
    return fetch(CONTACT_ENDPOINT, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      if (r.status === 202) return r.json().then(function (body) {
        if (!body || body.ok !== true || typeof body.id !== 'string' || !body.id.trim()) throw new Error('missing receipt');
        if (payload.project && body.projectVersion !== payload.project.v) {
          var err = new Error('missing project receipt');
          err.code = 'project_receipt_missing';
          throw err;
        }
        return body;
      });
      return r.json().then(function (d) {
        var err = new Error('HTTP ' + r.status);
        err.status = r.status;
        if (r.status === 400 && d && d.error === 'message too long') err.code = 'message_too_long';
        if (r.status === 409 && ['WRITER_PAUSED', 'SUBMISSION_DELETED', 'SUBMISSION_CONFLICT'].includes(d?.code)) err.code = d.code;
        if (r.status === 409 && d?.code === 'PROJECT_REVIEW_REQUIRED') {
          err.code = d.code;
          err.review = d.review;
        }
        throw err;
      }, function () {
        var err = new Error('HTTP ' + r.status);
        err.status = r.status;
        throw err;
      });
    })['catch'](function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  contactForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (submitBtn.disabled) return;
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
      toast(t(bad === nameEl ? 'modal.errName' : 'modal.errEmail'));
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
    var project = activeProject() ? pendingProject : null;
    if (project) {
      if (projectProtocol !== pendingProject.project.v) {
        showProjectUnavailable();
        return;
      }
      payload.lang = project.lang;
      payload.submissionId = project.submissionId;
      payload.project = project.project;
    }

    var epoch = modalEpoch;
    var originalKey = draftKey();
    saveDraft();
    submitBtn.disabled = true;
    var originalLabel = submitBtn.textContent;
    submitBtn.textContent = t('modal.sending');
    setFormError('');
    if (project) {
      var signature = null;
      try { signature = await contactSignature(payload); } catch (error) { /* 同一编号仍由服务器保护 */ }
      if (epoch !== modalEpoch) return;
      if (frozenProject && frozenProject.snapshot.submissionId === project.submissionId &&
          signature && frozenProject.signature && signature !== frozenProject.signature) {
        if (!window.confirm(t('modal.projectChanged'))) {
          done(false, { status: 409 });
          return;
        }
        forgetProject();
        project = Object.assign({}, project, { submissionId: makeSubmissionId() });
        pendingProject = project;
        payload.submissionId = project.submissionId;
        originalKey = draftKey();
        saveDraft();
      }
      if (!frozenProject || frozenProject.snapshot.submissionId !== project.submissionId) {
        frozenProject = { snapshot: JSON.parse(JSON.stringify(project)), signature: signature,
          source: payload.source, expires: Date.now() + PROJECT_RETRY_MS };
        try { sessionStorage.setItem(PROJECT_RETRY_KEY, JSON.stringify(frozenProject)); } catch (error) { /* noop */ }
        drawProjectRetry();
      }
    }
    function done(ok, err, receipt) {
      if (ok) {
        try { sessionStorage.removeItem(originalKey); } catch (error) { /* noop */ }
        if (project && frozenProject && frozenProject.snapshot.submissionId === project.submissionId) forgetProject();
        if (project) removeConsultDraft(project.draftId);
      }
      if (epoch !== modalEpoch) return;
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
      if (ok) {
        clearDraft();
        if (pendingProject && /^advisor:/.test(window.__smSource || '')) {
          pendingProject = null;
          if (project && advisorSession && advisorSession.draftId === project.draftId) clearAdvisor();
        }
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
        toast((project || receipt?.regional) && receipt ? t('advisor.projectReceived').replace('{id}', receipt.id)
          : t(mode === 'partner' ? 'toast.okPartner' : 'toast.ok'));
        return;
      }
      /* 失败绝不能伪装成功：弹窗保持打开，草稿留在本地，给出重试与邮件兜底。 */
      if (err && ['WRITER_PAUSED', 'SUBMISSION_DELETED'].includes(err.code)) {
        var copy = err.code === 'SUBMISSION_DELETED' ? {
          zh: '原提交已删除，无法再次受理。', en: 'The original submission was deleted and cannot be reopened.',
          ja: '元の送信内容が削除されたため再受付できません。'
        } : {
          zh: '此入口已暂停接收，草稿已保留。请先核对原回执。', en: 'Intake is paused. Your draft is saved. Check your original receipt first.',
          ja: '受付を一時停止中です。下書きは保存済みです。元の受付票をご確認ください。'
        };
        if (!formErr) { toast(copy[payload.lang] || copy.en); return; }
        formErr.textContent = copy[payload.lang] || copy.en;
        formErr.hidden = false;
        return;
      }
      if (err && ['SUBMISSION_CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(err.code)) {
        setFormError('modal.projectChanged');
        return;
      }
      if (err && err.code === 'project_receipt_missing') {
        setFormError('modal.projectReceipt');
        return;
      }
      if (project && err?.code === 'PROJECT_REVIEW_REQUIRED') {
        setFormError('advisor.reviewChanged');
        var hint = document.createElement('p');
        var details = err.review || {};
        var options = Array.isArray(details.options) ? details.options.map(function (o) { return o.label; }).join('、') : '';
        hint.textContent = [options, details.referenceEstimate?.display].filter(Boolean).join(' · ');
        formErr.appendChild(hint);
        var review = document.createElement('button');
        review.type = 'button';
        review.className = 'advisor-btn';
        review.textContent = t('advisor.reviewCurrent');
        review.addEventListener('click', function () {
          var originalContact = sessionStorageSafe(originalKey);
          if (originalContact) pendingContactReview = { draftId: project.draftId, draft: originalContact };
          forgetProject();
          closeModal();
          var draft = consultDrafts.find(function (d) { return d.id === project.draftId; });
          var p = project.project;
          openConsultDraft(draft || { id: project.draftId || makeSubmissionId(), source: '',
            original: p.original, raw: p.original, market: p.market, flow: p.flow, revision: p.revision,
            facts: p.facts, skipped: [], expires: Date.now() + PROJECT_RETRY_MS });
        });
        formErr.appendChild(review);
        review.focus();
        return;
      }
      if (project && err && err.status) {
        var messages = { 400: 'modal.projectBad', 409: 'modal.projectConflict', 413: 'modal.errTooLong',
          429: 'modal.projectRate' };
        if (messages[err.status]) { setFormError(messages[err.status]); return; }
      }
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
    sendContactToOwner(payload, project).then(function (receipt) {
      done(true, null, receipt);
    })['catch'](function (err) {
      done(false, err);
    });
  });

  /* D5: 任意字段变化即存草稿（含报价预填的触发），并清掉上一次的提交错误 */
  contactForm.addEventListener('input', function () { setFormError(''); saveDraft(); });
  try {
    frozenProject = JSON.parse(sessionStorage.getItem(PROJECT_RETRY_KEY) || 'null');
    if (frozenProject && (!frozenProject.snapshot || frozenProject.expires <= Date.now())) forgetProject();
  } catch (error) { frozenProject = null; }
  drawProjectRetry();
  document.addEventListener('langchange', drawProjectRetry);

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
      track.scrollBy({ left: dir * step(), behavior: 'auto' });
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
       （自动翻页由 carousel.js 驱动） */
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
      track.scrollTo({ left: Math.round(track.scrollLeft / step()) * step(), behavior: 'auto' });
    });
    track.addEventListener('click', function (e) {
      if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; }
    }, true);

    // 横向滚动交给浏览器，纵向滚轮仍可正常浏览下一段。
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
      projectProtocol = d && d.capabilities && d.capabilities.projectVersion;
      renderModelConsent(d?.capabilities?.advisor?.consentVersion);
      metricsEnabled = d?.capabilities?.consultationMetrics === true;
      if (canTrackConsultation()) {
        watchConsultationCards();
        if (advisorSession) {
          trackConsultation('start', advisorSession);
          watchConsultationDraft(advisorSession);
        }
      }
      var c = ((d || {}).settings || {}).contact || {};
      var eb = $('#siteEmailBiz'), e = $('#siteEmail'), p = $('#sitePhone');
      if (eb && c.email) { eb.textContent = c.email; eb.href = 'mailto:' + c.email; }
      if (e && c.coopEmail) { e.textContent = c.coopEmail; e.href = 'mailto:' + c.coopEmail; }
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

  var metricsEnabled = false, metricCardObserver, metricDraftObserver;
  var metricsSent = new Set();
  var metricsTabId = '';

  function canTrackConsultation() {
    return metricsEnabled && /^https?:$/.test(location.protocol) &&
      navigator.doNotTrack !== '1' && window.doNotTrack !== '1' && navigator.globalPrivacyControl !== true;
  }

  function metricSessionId(draftId) {
    var id = typeof draftId === 'string' ? draftId.replace(/^prj-/, '') : '';
    return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : '';
  }

  function sendMetric(event, id, flow, region, entry, card) {
    if (regionalAdvisorEnabled() || !id || !canTrackConsultation()) return;
    var key = id + ':' + event + (card ? ':' + region + ':' + card : '');
    if (metricsSent.has(key)) return;
    metricsSent.add(key);
    var body = { v: 1, event: event, session: id, flow: flow, market: region, entry: entry };
    if (card) body.card = card;
    fetch('/api/advisor/events', { method: 'POST', keepalive: true, credentials: 'omit',
      referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (response) { if (!response.ok) metricsSent.delete(key); })
      .catch(function () { metricsSent.delete(key); });
  }

  function trackConsultation(event, session) {
    if (!session) return;
    var entry = (session.source || 'free').split(':')[0];
    sendMetric(event, metricSessionId(session.draftId),
      session.data?.flow || session.flow || 'other', session.market, entry);
  }

  function watchConsultationDraft(session) {
    if (metricDraftObserver) metricDraftObserver.disconnect();
    if (!canTrackConsultation() || !session?.data?.draft || !('IntersectionObserver' in window)) return;
    var target = $('.result__grid', result);
    if (!target) return;
    metricDraftObserver = new IntersectionObserver(function (entries) {
      if (advisorSession !== session || !result.classList.contains('is-done') || document.hidden) return;
      if (entries.some(function (entry) { return entry.isIntersecting && entry.intersectionRatio >= 0.25; })) {
        trackConsultation('draft', session);
      }
    }, { threshold: 0.25 });
    metricDraftObserver.observe(target);
  }

  function watchConsultationCards() {
    if (metricCardObserver) metricCardObserver.disconnect();
    if (!canTrackConsultation() || !('IntersectionObserver' in window)) return;
    if (!metricsTabId) {
      try {
        metricsTabId = metricSessionId(sessionStorage.getItem('sm-consultation-metrics')) || metricSessionId(makeSubmissionId());
        if (metricsTabId) sessionStorage.setItem('sm-consultation-metrics', metricsTabId);
      } catch (error) { metricsTabId ||= metricSessionId(makeSubmissionId()); }
    }
    var region = market.value;
    metricCardObserver = new IntersectionObserver(function (entries) {
      if (region !== market.value || document.hidden) return;
      entries.forEach(function (entry) {
        var card = entry.target;
        if (!entry.isIntersecting || entry.intersectionRatio < 0.35 || !card.isConnected) return;
        sendMetric('impression', metricsTabId, $('button[data-flow]', card)?.dataset.flow || 'other',
          region, 'card', card.dataset.card);
      });
    }, { threshold: 0.35 });
    $$('#solTrack article[data-card], #robotGrid article[data-card]').forEach(function (card) { metricCardObserver.observe(card); });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !canTrackConsultation()) return;
    watchConsultationCards();
    watchConsultationDraft(advisorSession);
  });

  /* ── 场景方案卡：后台「场景方案」可编辑/添加，保存后前台动态渲染。
     拉取失败（静态托管 / file://）时保留 index.html 内置的静态卡片。 ── */
  var solutionData = null;    // 后端返回的卡数组；语言切换时按当前语言重绘
  var pick = function (obj) {
    if (!obj) return '';
    var lang = window.I18N ? window.I18N.lang : 'zh';
    return obj[lang] || obj.zh || obj.en || '';
  };
  // 静态图与后台选图复用同一版本、尺寸和替代文本，避免重复下载。
  function cardPhoto(path) {
    for (var i = 0; i < staticCards.length; i++) {
      var photo = $('img', staticCards[i]);
      if (photo && new URL(photo.src).pathname === path) return photo;
    }
  }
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
    var photo = cardPhoto(cleanWebp);
    var verSrc = photo ? photo.getAttribute('src') : webpSrc;
    var dimAttr = photo ? ' width="' + photo.getAttribute("width") + '" height="' + photo.getAttribute("height") + '"' : '';
    var alt = (c.alt && c.alt[window.I18N.lang] || '').trim() || pick(c.name);
    var img = imgSrc
      ? '<div class="media__photo"><img src="' + escHTML(verSrc) + '"' +
        (cleanWebp !== imgSrc.split('?')[0] ? ' data-jpg="' + escHTML(imgSrc) + '"' : '') +
        ' alt="' + escHTML(alt) + '"' + dimAttr + ' loading="lazy" decoding="async"></div>'
      : '';
    var flow = c.flow || (original && $('button', original).dataset.flow) || 'other';
    var action = t('directory.' + (c.action || (c.robot ? 'device' : 'ask')));
    var metaHtml = '';
    if (Array.isArray(c.models) && c.models.length) {
      metaHtml = '<div class="ind__models">' + c.models.slice(0, 12).map(function (m) {
        return '<span class="ind__model">' + escHTML(m) + '</span>';
      }).join('') + '</div>';
    } else if (original) {
      var origMeta = $('.ind__meta', original);
      if (origMeta) {
        var pills = $$('[data-i18n]', origMeta).map(function (el) {
          var cls = el.classList.contains('ind__pill--mode') ? 'ind__pill ind__pill--mode' : 'ind__pill';
          return '<span class="' + cls + '">' + escHTML(t(el.dataset.i18n)) + '</span>';
        }).join('');
        if (pills) metaHtml = '<div class="ind__meta">' + pills + '</div>';
      }
    }
    return '<article data-card="' + escHTML(id) + '" class="ind' + (c.robot ? ' ind--robot' : '') + ' reveal in">'
      + '<div class="ind__media media"><div class="art art--' + escHTML(c.art) + '"></div>' + img
      + (c.assessment ? '' : '<span class="ind__type t-' + escHTML(c.type || 'rent') + '">' + escHTML(t('directory.' + ({sale:'buy', custom:'develop', rent:'rent'}[c.type] || 'assess'))) + '</span>') + '</div>'
      + '<div class="ind__body">'
      + '<span class="tag">' + escHTML(pick(c.tag)) + '</span>'
      + '<h3>' + escHTML(pick(c.name)) + '</h3>'
      + '<p>' + escHTML(pick(c.desc)) + '</p>'
      + metaHtml
      + '<button type="button" class="card__quote" data-flow="' + escHTML(flow) + '" data-name="' + escHTML(pick(c.name)) + '">' + escHTML(action) + '</button>'
      + '</div></article>';
  }
  function escHTML(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }
  var curatedProducts = [];
  function addCatalogCards(grid) {
    if (!curatedProducts.length) return;
    var lang = window.I18N.lang;
    var fragment = document.createDocumentFragment();
    curatedProducts.forEach(function (product) {
      var name = pickLangObj(product.name, lang) || product.id;
      var card = document.createElement('article');
      card.className = 'ind ind--robot in';
      card.dataset.catalogId = product.id;
      if (Array.isArray(product.images) && typeof product.images[0] === 'string' && product.images[0].startsWith('/assets/img/')) {
        var media = document.createElement('div');
        media.className = 'ind__media';
        var image = document.createElement('img');
        image.src = product.images[0];
        image.alt = name;
        image.loading = 'lazy';
        image.width = 1280;
        image.height = 720;
        media.appendChild(image);
        card.appendChild(media);
      }
      var body = document.createElement('div');
      body.className = 'ind__body';
      function paragraph(tag, text, className) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        el.textContent = text;
        body.appendChild(el);
      }
      paragraph('span', (product.categories?.[lang] || []).join(' / '), 'tag');
      paragraph('h3', name);
      paragraph('p', [product.brand, product.model].filter(Boolean).join(' · '));
      paragraph('p', pickLangObj(product.specification, lang));
      (product.documents || []).slice(0, 6).forEach(function (path) {
        if (typeof path !== 'string' || !/^(?:https:\/\/|\/assets\/docs\/)/i.test(path)) return;
        var doc = document.createElement('a');
        doc.href = path;
        doc.target = '_blank';
        doc.rel = 'noopener noreferrer';
        doc.textContent = t('robot.catalogDocument');
        body.appendChild(doc);
      });
      ['rent', 'buy'].forEach(function (mode) {
        if (!product.offers?.[mode]) return;
        paragraph('p', pickLangObj(product.offers[mode], lang));
        var action = document.createElement('button');
        action.type = 'button';
        action.className = 'card__quote';
        action.dataset.flow = mode;
        action.dataset.name = name;
        action.dataset.catalogProduct = product.id;
        action.textContent = t('directory.' + mode);
        body.appendChild(action);
      });
      card.appendChild(body);
      fragment.appendChild(card);
    });
    grid.prepend(fragment);
    grid.closest('section').hidden = false;
  }
  // 新增或更换卡片后同样生效。原图也不可用时保留底层插画。
  document.addEventListener('error', function (e) {
    var im = e.target;
    if (!im.matches || !im.matches('.ind__media img')) return;
    if (im.dataset.jpg) {
      var fallback = im.dataset.jpg;
      delete im.dataset.jpg;
      im.src = fallback;
    } else {
      // 新图缺失时可继续使用旧版场地照片，并切回卡片标题作通用说明。
      var previous = { 'scene-events.webp': 'sol-events.webp', 'scene-hospitality.webp': 'sol-hospitality.webp' };
      var file = new URL(im.src).pathname.split('/').pop();
      if (Object.hasOwn(previous, file)) {
        im.alt = im.closest('.ind').querySelector('h3').textContent;
        im.src = new URL(previous[file], im.src).href;
      } else im.parentElement.hidden = true;
    }
  }, true);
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
        // 图片说明允许比卡片标题更具体，静态页保留对应语言的原文。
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
        container.replaceChildren.apply(container, group.map(function (c) {
          if (c.node) return c.node;
          var tmp = document.createElement('div');
          tmp.innerHTML = cardHTML(c);
          return tmp.firstElementChild;
        }));
        $$('.reveal', container).forEach(function (el) { el.classList.add('in'); });
      } else {
        container.replaceChildren.apply(container, group.map(function (c) { return c.node; }));
      }
    });
    addCatalogCards(grid);
    watchConsultationCards();
    $('.directory a').hidden = $('#robots').hidden;
    track.scrollLeft = 0;
    track.dispatchEvent(new Event('scroll'));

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
  var directBar = $('#serviceDirectBar');
  var directAdvisorBtn = $('#directAdvisorBtn');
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
    if (directBar) directBar.hidden = !selection;
    form.classList.toggle('has-service', !!selection);
    $('.console__label', form).textContent = t(selection ? 'directory.q.' + selection.flow : 'summon.label');
    input.placeholder = t(selection ? 'directory.answer' : 'summon.placeholder');
    $('span', btn).textContent = t('summon.btn');
    if (selection) {
      $('strong', context).textContent = selection.name || t('directory.' + selection.flow);
    }
    $$('.directory button[data-flow]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(!!selection && selection.flow === button.dataset.flow));
    });
  }

  function selectService(item) {
    var previous = selection ? selection.source : 'free';
    if (input.dataset.auto !== '1') answers.set(previous, input.value);
    selection = item;
    input.value = answers.get(item ? item.source : 'free') || '';
    input.dataset.auto = '0';
    clearAdvisor();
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

  function advisorDetails() {
    if (!advisorSession) return '';
    var lg = advisorSession.lang;
    var facts = advisorSession.data ? advisorSession.data.confirmed : {};
    var extra = [];
    function line(k, v) {
      var label = ADVISOR_FACT_LABELS[k];
      var value = formatAdvisorFactValue(k, v, lg, facts);
      if (label && value && k !== 'state' && k !== 'market') {
        extra.push(pickLangObj(label, lg) + (lg === 'en' ? ': ' : '：') + value);
      }
    }
    Object.keys(facts).forEach(function (k) { line(k, facts[k]); });
    advisorSession.queue.forEach(function (item) {
      if (item.value !== '__skip__') {
        if (item.text) extra.push(item.text);
        else line(item.field, item.value);
      }
    });
    return extra.join('\n');
  }

  function contactForFree(freeText) {
    var parts = [
      t('directory.market') + ' · ' + market.selectedOptions[0].textContent,
      freeText, advisorDetails()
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
    var parts = [title, t('directory.market') + ' · ' + market.selectedOptions[0].textContent,
      input.value.trim(), advisorDetails()];
    if (lastPayload && result.classList.contains('is-shown') && lastPayload.ref) {
      parts.push(lastPayload.ref);
    }
    var summary = parts.filter(Boolean).join('\n');
    window.__smSource = selection.source + ':' + market.value;
    openModal('client');
    applyContactPrefill(summary);
  }

  $('button', context).addEventListener('click', function () { selectService(null); });
  if (directAdvisorBtn) {
    directAdvisorBtn.addEventListener('click', function () {
      if (selection) contactForService();
      else contactForFree(input.value.trim());
    });
  }
  market.addEventListener('change', function () {
    clearAdvisor();
    applyMarket();
    if (selection && selection.name) selectService(null);
  });
  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-flow]');
    if (!button || !button.closest('.directory, #solutions, #robots')) return;
    if (button.matches('.directory__grid--services a[data-pc-flow]')) return;
    var card = button.closest('[data-card]');
    selectService({
      flow: button.dataset.flow,
      name: button.dataset.device ? button.textContent : button.dataset.name,
      source: button.dataset.catalogProduct ? 'catalog:' + button.dataset.catalogProduct
        : card ? 'card:' + card.dataset.card : 'directory:' + (button.dataset.device || button.dataset.flow),
      catalogProduct: button.dataset.catalogProduct
    });
  });
  document.addEventListener('langchange', updatePrompt);
  // 动态业务页的普通联系入口。仅打开表单，不复制咨询数据、不发送请求。
  function openPcContact() {
    if (location.hash === '#pc-contact') openModal('client');
  }
  window.addEventListener('hashchange', openPcContact);
  safe(openPcContact);
  safe(applyMarket);
  if (/^https?:$/.test(location.protocol)) {
    fetch('/api/content/catalog').then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (!Array.isArray(data?.items)) return;
      curatedProducts = data.items.filter(function (product) { return product && typeof product.id === 'string'; });
      renderSolutions();
    })['catch'](function () { /* 静态类型卡保持可用 */ });
  }
  try {
    var savedConsultations = JSON.parse(sessionStorage.getItem(CONSULT_DRAFT_KEY) || '[]');
    if (Array.isArray(savedConsultations)) consultDrafts = savedConsultations.filter(function (d) {
      return d && typeof d.id === 'string' && typeof d.original === 'string' && typeof d.raw === 'string' &&
        typeof d.flow === 'string' && typeof d.source === 'string' && Array.isArray(d.skipped) &&
        Number.isInteger(d.revision) && d.facts && typeof d.facts === 'object' && d.expires > Date.now();
    }).slice(0, 4);
  } catch (error) { /* 无会话存储仍可直接咨询 */ }
  writeConsultDrafts();
  /* D1: 地图脚本空闲加载 —— #network 在首屏之外，没必要抢首屏带宽 */
  function loadMapScript() {
    if (window.__smMapLoaded || document.querySelector('script[src*="map.js"]')) return;
    window.__smMapLoaded = true;
    var s = document.createElement('script');
    var cur = document.querySelector('script[src*="main.js"]');
    var mapVer = '7771c4b70cd6';
    s.src = (cur && cur.src.indexOf('file:') === 0)
      ? 'assets/js/map.js?v=' + mapVer
      : '/assets/js/map.js?v=' + mapVer;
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
    safe(function(){   // F4: FAQ 手风琴（首项默认展开） + 零依赖分类筛选
      var faqItems = $$('.faq__item');
      faqItems.forEach(function (el, i) {
        var h3 = $('h3', el);
        var p = $('p', el);
        if (!h3 || !p) return;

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

      var faqTabs = $$('.faq__tab[data-faq-filter]');
      faqTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          var filter = tab.getAttribute('data-faq-filter') || 'all';
          faqTabs.forEach(function (tb) {
            tb.setAttribute('aria-selected', tb === tab ? 'true' : 'false');
          });
          var firstVisible = null;
          var hasOpenVisible = false;
          faqItems.forEach(function (el) {
            var match = filter === 'all' || el.classList.contains('faq__item--' + filter);
            el.hidden = !match;
            if (match) {
              if (!firstVisible) firstVisible = el;
              if (el.classList.contains('is-open')) hasOpenVisible = true;
            }
          });
          if (firstVisible && !hasOpenVisible) {
            var fh3 = $('h3', firstVisible);
            firstVisible.classList.add('is-open');
            if (fh3) fh3.setAttribute('aria-expanded', 'true');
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
