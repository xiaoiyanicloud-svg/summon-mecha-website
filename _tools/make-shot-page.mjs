import fs from 'node:fs';

// 生成截图用临时页 _shot.html
// 背景：站点用了 scroll-behavior:smooth + 首屏入场动画，headless 下锚点滚动不可靠。
// 做法：只渲染目标板块（其余 display:none），并强制显示所有入场元素。
// 用法：_shot.html?e=ecosystem
let s = fs.readFileSync('index.html', 'utf8');

const inject = `<script>
(function () {
  var q = new URLSearchParams(location.search);
  var e = q.get('e');
  var lang = q.get('lang');
  var css = '';
  if (e && e !== 'top') {
    css += 'main > section:not(#' + e + '){display:none !important}'
         + '.band:not(#' + e + '){display:none !important}'
         + '.nav,.progress,.grain{display:none !important}';
  }
  css += '.reveal,.anim{opacity:1 !important;transform:none !important;animation:none !important}';
  document.write('<style>' + css + '<\\/style>');
  if (lang) {
    addEventListener('load', function () {
      if (window.I18N) window.I18N.apply(lang);
    });
  }
  // ?click=<selector> 用来自动触发交互（例如打开联系弹窗）
  var clickSel = q.get('click');
  if (clickSel) {
    addEventListener('load', function () {
      setTimeout(function () {
        var el = document.querySelector(clickSel);
        if (el) el.click();
      }, 300);
    });
  }
})();
</script>
`;

s = s.replace('</head>', inject + '</head>');
fs.writeFileSync('_shot.html', s);
console.log('_shot.html written');
