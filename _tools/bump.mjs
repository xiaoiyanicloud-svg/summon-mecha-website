#!/usr/bin/env node
/* bump.mjs — 按文件内容哈希重写全站 HTML/CSS 的本地资源版本参数
   用法：node _tools/bump.mjs
   版本号 = 目标文件 SHA256 前 12 位；文件内容不变，版本号就不变。
   先处理 CSS 里的 url()，再处理 HTML，保证 CSS 自身的哈希包含图片版本。
   新增页面即使忘写 ?v=，这里也会补上；只改资源后必须重跑。

   遍历源目录（跳过 _ 前缀、dist/、.shots/、_tools/ 等）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, rewriteCssRefs, rewriteRefs } from './asset-version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', '.shots', '_tools', 'data', 'backup', 'archive', 'dist', '_scaffold-backup']);

function walk(dir, exts, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP.has(e.name) || e.name.startsWith('.') || e.name.startsWith('_')) continue;
      walk(path.join(dir, e.name), exts, out);
    } else if (exts.has(path.extname(e.name).toLowerCase())) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

const cssFiles = walk(ROOT, new Set(['.css']));
const htmlFiles = walk(ROOT, new Set(['.html']));
if (!htmlFiles.length) {
  console.error('✗ 没有找到 .html，检查工作目录是否是仓库根');
  process.exit(1);
}

let total = 0;
try {
  /* 先 CSS：url() 里的图片版本会改变 CSS 内容，随后 HTML 的 CSS 哈希才会正确。 */
  for (const f of cssFiles) {
    const css = fs.readFileSync(f, 'utf8');
    const r = rewriteCssRefs(css, f, ROOT);
    if (r.count) fs.writeFileSync(f, r.css);
    console.log('  CSS ' + path.relative(ROOT, f).replace(/\\/g, '/').padEnd(22) + r.count + ' refs');
    total += r.count;
  }
  /* 先同步动态加载的 map.js 版本号进 main.js，确保 HTML 里 main.js 的哈希随之更新，
     彻底杜绝“改了 map.js 但浏览器仍吃 1 年 immutable 旧缓存”。 */
  const mainJsPath = path.join(ROOT, 'assets/js/main.js');
  const mapJsPath = path.join(ROOT, 'assets/js/map.js');
  if (fs.existsSync(mainJsPath) && fs.existsSync(mapJsPath)) {
    const mapHash = hashFile(mapJsPath);
    const mainSrc = fs.readFileSync(mainJsPath, 'utf8');
    const nextMain = mainSrc.replace(/var mapVer = '[0-9a-f]{12}';/, "var mapVer = '" + mapHash + "';");
    if (nextMain !== mainSrc) {
      fs.writeFileSync(mainJsPath, nextMain);
      console.log('  JS  assets/js/main.js     mapVer -> ' + mapHash);
      total++;
    }
  }
  for (const f of htmlFiles) {
    const html = fs.readFileSync(f, 'utf8');
    const r = rewriteRefs(html, f, ROOT);
    if (r.count) fs.writeFileSync(f, r.html);
    console.log('  HTML ' + path.relative(ROOT, f).replace(/\\/g, '/').padEnd(21) + r.count + ' refs');
    total += r.count;
  }
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}
console.log('bumped ' + total + ' refs in ' + (cssFiles.length + htmlFiles.length) + ' files（SHA256/12）');
