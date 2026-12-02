#!/usr/bin/env node
/* syntax-check.mjs — 把 CI 里的 node --check 收进 npm test
   覆盖：assets/js/*.js、server/*.js、_tools/*.mjs；不递归进备份/发布包。 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GROUPS = [
  ['assets/js/*.js', path.join(ROOT, 'assets', 'js'), '.js'],
  ['server/*.js', path.join(ROOT, 'server'), '.js'],
  ['_tools/*.mjs', path.join(ROOT, '_tools'), '.mjs'],
];

let total = 0;
let failed = 0;
for (const [label, dir, ext] of GROUPS) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort(); }
  catch (e) { console.error('✗ 无法读取 ' + label + '：' + e.message); failed++; continue; }
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      execFileSync(process.execPath, ['--check', file], { cwd: ROOT, stdio: 'pipe' });
      total++;
    } catch (e) {
      failed++;
      console.error('✗ 语法错误：' + path.relative(ROOT, file));
      const out = (e.stderr || e.stdout || '').toString().split('\n').slice(0, 5).join('\n');
      if (out) console.error(out);
    }
  }
}
if (failed) {
  console.error('✗ 语法检查失败：' + failed + ' 个文件');
  process.exit(1);
}
console.log('✅ 语法检查通过：' + total + ' 个服务端/工具/浏览器脚本');
