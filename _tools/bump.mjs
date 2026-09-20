#!/usr/bin/env node
/* bump.mjs — 一键升级全站 HTML 里的 CSS/JS 版本参数（防浏览器缓存）
   用法：node _tools/bump.mjs  → 版本号设为当前时间戳（YYYYMMDDHHMM）

   遍历根目录下所有 .html，跳过 _ 前缀的生成物（_shot.html / _dbg.html，
   它们是截图工具产物且被 .gitignore，改了没意义）。

   ⚠ 新增页面必须「带 ?v= 出厂」：下面的正则只重写已经存在的 ?v=，
     没写版本号的引用不会被补上，会永久停在无版本状态。 */
import fs from 'node:fs';

const v = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 12);
const files = fs.readdirSync('.').filter((f) => f.endsWith('.html') && !f.startsWith('_'));

if (!files.length) {
  console.error('✗ 根目录没有找到 .html，检查工作目录是否是仓库根');
  process.exit(1);
}

let total = 0;
for (const f of files) {
  const h = fs.readFileSync(f, 'utf8');
  let n = 0;
  const out = h.replace(/([.](?:css|js))[?]v=[a-zA-Z0-9]*/g, (m, ext) => {
    n++;
    return ext + '?v=' + v;
  });
  if (n) fs.writeFileSync(f, out);
  console.log('  ' + f.padEnd(16) + n + ' refs');
  total += n;
}
console.log('bumped ' + total + ' refs in ' + files.length + ' files -> ?v=' + v);
