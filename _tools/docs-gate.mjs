#!/usr/bin/env node
/* docs-gate.mjs — README 目录树 / _tools 索引不漂移
   ─────────────────────────────────────────────────────────────
   只约束“文件是否被索引”，不约束描述文案：
   1. README 第 2 节目录树必须列出 server/ 下每个根文件、admin-ui/store 子目录；
   2. README 必须指向 _tools/README.md；
   3. _tools/README.md 必须提到 _tools/ 下每个文件（README 自身除外）。
   新增文件不更新索引，npm test 就会红。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const toolsReadmePath = path.join(ROOT, '_tools', 'README.md');
const toolsReadme = fs.existsSync(toolsReadmePath) ? fs.readFileSync(toolsReadmePath, 'utf8') : '';

const treeMatch = readme.match(/## 2\. 目录结构[\s\S]*?```([\s\S]*?)```/);
const tree = treeMatch ? treeMatch[1] : '';
const missing = [];

if (!tree) missing.push('README 第 2 节目录树代码块');
for (const name of ['privacy.html', 'terms.html', 'sla.html', 'trust.html', 'llms.txt', 'en/', 'ja/']) {
  if (!tree.includes(name)) missing.push('README 目录树缺 ' + name);
}
for (const name of ['carousel.js', 'flags.js', 'trust.js']) {
  if (!tree.includes(name)) missing.push('README 目录树缺 assets/js/' + name);
}

const serverRoot = path.join(ROOT, 'server');
for (const ent of fs.readdirSync(serverRoot, { withFileTypes: true })) {
  if (ent.isFile()) {
    if (!tree.includes(ent.name)) missing.push('README 目录树缺 server/' + ent.name);
  }
}
for (const sub of ['admin-ui', 'store', 'data']) {
  if (!tree.includes(sub + '/')) missing.push('README 目录树缺 server/' + sub + '/');
}
for (const sub of ['admin-ui', 'store']) {
  for (const ent of fs.readdirSync(path.join(serverRoot, sub), { withFileTypes: true })) {
    if (ent.isFile() && !tree.includes(ent.name)) missing.push('README 目录树缺 server/' + sub + '/' + ent.name);
  }
}
if (!tree.includes('_tools/README.md')) missing.push('README 目录树缺 _tools/README.md');

if (!toolsReadme) missing.push('_tools/README.md 不存在或为空');
const toolFiles = fs.readdirSync(path.join(ROOT, '_tools'), { withFileTypes: true })
  .filter((ent) => ent.isFile() && ent.name !== 'README.md')
  .map((ent) => ent.name)
  .sort();
for (const name of toolFiles) {
  if (!toolsReadme.includes(name)) missing.push('_tools/README.md 缺 ' + name);
}

if (missing.length) {
  console.error('✗ 文档结构门禁失败 ' + missing.length + ' 项：');
  for (const m of missing) console.error('  - ' + m);
  process.exit(1);
}
console.log('✅ 文档结构门禁通过：README 覆盖 server/ 根文件与子目录，_tools/README.md 覆盖 ' +
  toolFiles.length + ' 个文件');
