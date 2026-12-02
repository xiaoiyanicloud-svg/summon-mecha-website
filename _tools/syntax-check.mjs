#!/usr/bin/env node
/* syntax-check.mjs — 把 CI 里的 node --check 收进 npm test
   覆盖：assets/js（单层）、server（递归，排除 data/backup/archive/quarantine）、_tools（单层）。 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['data', 'node_modules', 'backup', 'archive', 'quarantine', '.git']);

function collect(dir, ext, recursive, prefix) {
  let out = [];
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (e) { throw new Error('无法读取 ' + prefix + '：' + e.message); }
  for (const ent of names) {
    if (ent.isDirectory()) {
      if (recursive && !SKIP_DIRS.has(ent.name)) {
        out = out.concat(collect(path.join(dir, ent.name), ext, recursive, path.join(prefix, ent.name)));
      }
      continue;
    }
    if (ent.isFile() && ent.name.endsWith(ext)) out.push(path.join(dir, ent.name));
  }
  return out;
}

const GROUPS = [
  ['assets/js/*.js', path.join(ROOT, 'assets', 'js'), '.js', false],
  ['server/**/*.js', path.join(ROOT, 'server'), '.js', true],
  ['_tools/*.mjs', path.join(ROOT, '_tools'), '.mjs', false],
];

let total = 0;
let failed = 0;
for (const [label, dir, ext, recursive] of GROUPS) {
  let files = [];
  try { files = collect(dir, ext, recursive, label).sort(); }
  catch (e) { console.error('✗ ' + e.message); failed++; continue; }
  for (const file of files) {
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
