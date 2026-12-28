/* 每次只滚动一张，指针停留、键盘操作和触屏拖动时让用户接管。 */
(function () {
  'use strict';
  var track = document.getElementById('solTrack');
  var toggle = document.getElementById('solToggle');
  if (!track || !toggle) return;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var paused = reduced.matches, visible = !window.IntersectionObserver;
  var timer, hovering = false, dragging = false;

  function updateButton() {
    var key = paused ? 'sol.play' : 'sol.pause';
    toggle.dataset.i18nAria = key;
    toggle.setAttribute('aria-label', window.I18N.t(key));
    toggle.querySelector('path').setAttribute('d', paused ? 'M5 2l11 7-11 7z' : 'M5 3h3v12H5zM11 3h3v12h-3z');
  }
  function schedule() {
    clearTimeout(timer);
    var max = track.scrollWidth - track.clientWidth;
    toggle.hidden = max < 2;
    if (toggle.hidden || paused || !visible || dragging || hovering || document.hidden || track.matches(':focus-within')) return;
    timer = setTimeout(function () {
      var card = track.firstElementChild;
      if (!card) return;
      var step = card.getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
      track.scrollTo({ left: track.scrollLeft >= max - 2 ? 0 : track.scrollLeft + step, behavior: 'auto' });
    }, 6000);
  }
  toggle.addEventListener('click', function () { paused = !paused; updateButton(); schedule(); });
  track.addEventListener('pointerenter', function (e) { hovering = e.pointerType === 'mouse'; schedule(); });
  track.addEventListener('pointerleave', function () { hovering = false; schedule(); });
  track.addEventListener('pointerdown', function () { dragging = true; schedule(); });
  function release() { if (dragging) { dragging = false; schedule(); } }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  track.addEventListener('focusin', schedule);
  track.addEventListener('focusout', function () { requestAnimationFrame(schedule); });
  track.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  document.addEventListener('visibilitychange', schedule);
  if (reduced.addEventListener) reduced.addEventListener('change', function () {
    if (reduced.matches) { paused = true; updateButton(); schedule(); }
  });
  if (window.IntersectionObserver) new IntersectionObserver(function (entries) {
    visible = entries[0].isIntersecting;
    schedule();
  }).observe(track);
  updateButton();
  schedule();
})();
