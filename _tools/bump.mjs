#!/usr/bin/env node
/* bump.mjs — 按文件内容哈希重写全站 HTML 的 CSS/JS 版本参数
   用法：node _tools/bump.mjs
   版本号 = 目标文件 SHA256 前 12 位；文件内容不变，版本号就不变。
   新增页面即使忘写 ?v=，这里也会补上；只改 CSS/JS 后必须重跑。

   遍历根目录下所有 .html，跳过 _ 前缀的生成物（_shot.html / _dbg.html）、
   dist/、.shots/、_tools/ 等非源目录。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewriteRefs } from './asset-version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', '.shots', '_tools', 'data', 'backup', 'archive', 'dist', '_scaffold-backup']);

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

const files = walk(ROOT);
if (!files.length) {
  console.error('✗ 没有找到 .html，检查工作目录是否是仓库根');
  process.exit(1);
}

let total = 0;
try {
  for (const f of files) {
    const h = fs.readFileSync(f, 'utf8');
    const r = rewriteRefs(h, f, ROOT);
    if (r.count) fs.writeFileSync(f, r.html);
    console.log('  ' + path.relative(ROOT, f).replace(/\\/g, '/').padEnd(24) + r.count + ' refs');
    total += r.count;
  }
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}
console.log('bumped ' + total + ' refs in ' + files.length + ' files（SHA256/12）');
