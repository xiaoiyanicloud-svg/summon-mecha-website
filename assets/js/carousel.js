/* ═══ 方案轮播 · 自动缓速左滑 ═══
   从 index.html 内联迁出：服务器 CSP script-src 'self' 会拦截内联脚本，
   导致自动滑动失效；外部文件不受影响，CSP 可以保持严格。
   默认持续向左缓滑，滑到末尾回到开头循环；悬停不暂停，
   只有拖拽 / 滚轮 / 箭头 / 键盘真正接管时暂停，停手 3 秒恢复。 */
(function () {
  'use strict';
  var track = document.getElementById('solTrack');
  if (!track) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  /* 自动滑动所需的两条样式已放进 site.css；不再运行时注入 <style>，
     否则会被 PUBLIC_HEADERS 的 style-src 'self' 拦掉。 */

  var SPEED = 60;            // px/秒
  var RESUME = 3000;         // 停手后恢复延时 ms
  var visible = true, holding = false, lastTs = null, acc = 0, resumeT = null;

  function pause() { holding = true; clearTimeout(resumeT); track.classList.remove('is-auto'); }
  function resume() {
    clearTimeout(resumeT);
    resumeT = setTimeout(function () {
      holding = false; lastTs = null; acc = 0; track.classList.add('is-auto');
    }, RESUME);
  }
  function step(ts) {
    if (visible && !holding && !document.hidden) {
      if (lastTs != null) {
        var dt = Math.min(64, ts - lastTs);
        var max = track.scrollWidth - track.clientWidth - 1;
        acc += SPEED * dt / 1000;
        if (track.scrollLeft >= max) { track.scrollLeft = 0; acc = 0; }        // 循环
        else if (acc >= 1) {
          var add = Math.floor(acc);
          track.scrollLeft = Math.min(max, track.scrollLeft + add);
          acc -= add;
        }
      }
      lastTs = ts;
    } else { lastTs = null; acc = 0; }
    requestAnimationFrame(step);
  }

  track.addEventListener('pointerdown', pause);
  track.addEventListener('wheel', pause, { passive: true });
  track.addEventListener('pointerup', resume);
  ['solPrev', 'solNext'].forEach(function (id) {
    var b = document.getElementById(id);
    if (b) b.addEventListener('click', function () { pause(); resume(); });
  });
  track.addEventListener('keydown', function () { pause(); resume(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (en) { visible = en.isIntersecting; });
    }, { threshold: 0.15 }).observe(track);
  }
  track.classList.add('is-auto');
  requestAnimationFrame(step);
})();
