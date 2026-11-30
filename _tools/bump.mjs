#!/usr/bin/env node
/* bump.mjs — 一键升级全站 HTML 里的 CSS/JS 版本参数（防浏览器缓存）
   用法：node _tools/bump.mjs  → 版本号设为当前时间戳（YYYYMMDDHHMM）

   遍历根目录下所有 .html，跳过 _ 前缀的生成物（_shot.html / _dbg.html，
   它们是截图工具产物且被 .gitignore，改了没意义）。

   ⚠ 新增页面必须「带 ?v= 出厂」：下面的正则只重写已经存在的 ?v=，
     没写版本号的引用不会被补上，会永久停在无版本状态。 */
import fs from 'node:fs';
import path from 'node:path';

const v = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 12);
const SKIP = new Set(['.git', 'node_modules', '.shots', '_tools', 'data', 'backup', 'archive']);

/* 必须递归：en/ 与 ja/ 是子目录里的独立 HTML，只扫根目录会让它们的 ?v= 永远停在
   旧值 —— 改了 CSS 之后中英日看到的就不是同一套样式，这正是"两个子站跑偏"的来源之一。 */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP.has(e.name) || e.name.startsWith('.') || e.name.startsWith('_')) continue;
      walk(path.join(dir, e.name), out);
    } else if (e.name.endsWith('.html') && !e.name.startsWith('_')) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

const files = walk('.');
if (!files.length) {
  console.error('✗ 没有找到 .html，检查工作目录是否是仓库根');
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
  console.log('  ' + f.padEnd(24) + n + ' refs');
  total += n;
}
console.log('bumped ' + total + ' refs in ' + files.length + ' files -> ?v=' + v);
