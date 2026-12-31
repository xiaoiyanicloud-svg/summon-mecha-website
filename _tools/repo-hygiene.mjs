#!/usr/bin/env node
/* repo-hygiene.mjs — 仓库卫生门禁（P2-9 的安全部分）
   ─────────────────────────────────────────────────────────────
   1. `_scaffold-backup/` 不得再被 git 跟踪；
   2. `.gitignore` 必须真的忽略它；
   3. 报告 assets/ 下未被任何 HTML/CSS/JS/JSON 引用的文件（默认只报告，不删）。

   默认 exit 0；`--strict` 时未引用资源也判失败，供清理完成后使用。
   用法：node _tools/repo-hygiene.mjs [--strict]
*/
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STRICT = process.argv.includes('--strict');

function findGit() {
  const candidates = [
    process.env.GIT_BIN,
    'git',
    'C:\\Program Files\\Git\\cmd\\git.exe',
    '/usr/bin/git',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      execFileSync(c, ['--version'], { cwd: ROOT, stdio: 'ignore' });
      return c;
    } catch (e) { /* next */ }
  }
  throw new Error('找不到 git，无法检查仓库卫生');
}
const GIT = findGit();
const git = (...args) => execFileSync(GIT, args, { cwd: ROOT, encoding: 'utf8' });
const tracked = () => git('ls-files', '-z').split('\0').filter(Boolean);

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}

const backup = git('ls-files', '-z', '--', '_scaffold-backup').split('\0').filter(Boolean);
check('_scaffold-backup/ 不再被 git 跟踪', backup.length === 0,
  backup.length === 0 ? 'tracked=0' : 'tracked=' + backup.length + ' 个，例如 ' + backup[0]);

let ignored = false;
try {
  ignored = /^_scaffold-backup\/?\s*$/m.test(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8'));
} catch (e) { /* 下面判失败 */ }
check('.gitignore 忽略 _scaffold-backup/', ignored);

const localBackup = path.join(ROOT, '_scaffold-backup');
let localBytes = 0;
if (fs.existsSync(localBackup)) {
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else localBytes += fs.statSync(p).size;
    }
  };
  walk(localBackup);
}

/* 资源引用扫描：只扫会进入浏览器运行时的文本；排除备份、工具、发布包。 */
const TEXT_EXT = new Set(['.html', '.css', '.js', '.mjs', '.json']);
const IGNORE = /^(?:_scaffold-backup|_tools|dist|node_modules|\.git|\.shots)\//;
const files = tracked().filter((f) => TEXT_EXT.has(path.extname(f).toLowerCase()) && !IGNORE.test(f));
const text = new Map();
for (const f of files) {
  try { text.set(f, fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { /* 不存在：跳过 */ }
}
const pcPagesSrc = text.get('server/pc-pages.js') || '';
const pcDynamicAssets = new Set();
for (const m of pcPagesSrc.matchAll(/\b(?:styles|scripts)\s*[:=]\s*\[([^\]]*)\]/g)) {
  const isCss = m[0].startsWith('styles');
  for (const s of m[1].matchAll(/'([a-z0-9-]+)'/g)) {
    pcDynamicAssets.add((isCss ? 'assets/css/' : 'assets/js/') + s[1] + (isCss ? '.css' : '.js'));
  }
}
const existsInTree = (rel) => {
  try { fs.lstatSync(path.join(ROOT, rel)); return true; } catch (e) { return false; }
};
const assets = tracked().filter((f) => f.startsWith('assets/') && !IGNORE.test(f) && existsInTree(f));
const unused = [];
for (const a of assets) {
  if (a.endsWith('/README.md')) continue;
  const rel = a.replace(/^assets\//, '');
  const base = path.basename(a);
  const needles = ['assets/' + rel, rel, base];
  let used = pcDynamicAssets.has(a);
  if (!used) for (const [f, src] of text) {
    if (f === a) continue;
    if (needles.some((n) => src.includes(n))) { used = true; break; }
  }
  if (!used) unused.push(a);
}
console.log('  ℹ 本地 _scaffold-backup/：' + (localBytes ? (localBytes / 1048576).toFixed(2) + 'MB（仅本地，未跟踪）' : '不存在'));
console.log('  ℹ 未被引用的 assets：' + unused.length + ' 个' + (unused.length ? '\n    - ' + unused.join('\n    - ') : ''));
if (STRICT && unused.length) {
  check('assets 没有未引用文件（--strict）', false, unused.length + ' 个');
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 仓库卫生门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 仓库卫生门禁通过：脚手架备份不在 HEAD，且已被忽略');
