/* 给 <html> 打 js 标记：CSS 里所有"等 JS 才显示"的规则都挂在 html.js 下，
   这样脚本被拦/加载失败时，内容仍然可见（否则 .reveal{opacity:0} 会让整页空白） */
document.documentElement.classList.add('js');
