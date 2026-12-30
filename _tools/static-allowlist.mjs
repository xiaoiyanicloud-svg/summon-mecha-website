#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   static-allowlist.mjs — 静态服务 allowlist 与磁盘公开页面的一致性门禁
   ─────────────────────────────────────────────────────────────
   allowlist 是安全边界，但硬编码列表会漂移：
   新增一个公开 HTML 后，dist/ 会带上它，Node 的 serveStatic 却 404。
   本脚本双向比对：
     1. 磁盘上的公开 HTML（根 9 + en 9 + ja 9）必须与 PUBLIC_HTML 完全一致；
     2. 每个 allowlist 页面/根元文件必须真实存在；
     3. 根目录任何非公开文件都不能被 isPublicStatic() 放行；
     4. 公开 assets 可达、.md / 配置 / 路径穿越不可达。
   用法：node _tools/static-allowlist.mjs（CI 直接调）
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { PUBLIC_HTML, PUBLIC_ROOT, isPublicStatic } = require('../server/public.js');

const fail = [];
const ok = [];

function check(name, cond, detail) {
  (cond ? ok : fail).push(name + (detail ? '（' + detail + '）' : ''));
}

/* 1. 磁盘公开 HTML 与 allowlist 双向一致 */
const diskHtml = [];
for (const f of fs.readdirSync(ROOT)) {
  if (f.endsWith('.html') && !f.startsWith('_')) diskHtml.push('/' + f);
}
for (const dir of ['en', 'ja']) {
  const d = path.join(ROOT, dir);
  if (!fs.existsSync(d)) { fail.push('缺少目录 ' + dir + '/'); continue; }
  for (const f of fs.readdirSync(d)) {
    if (f.endsWith('.html')) diskHtml.push('/' + dir + '/' + f);
  }
}
diskHtml.sort();
const allowed = PUBLIC_HTML.slice().sort();
const missing = diskHtml.filter(function (p) { return !allowed.includes(p); });
const extra = allowed.filter(function (p) { return !diskHtml.includes(p); });
check('公开 HTML 与 allowlist 完全一致', missing.length === 0 && extra.length === 0,
  '磁盘=' + diskHtml.length + ' allowlist=' + allowed.length +
  (missing.length ? ' 缺=' + missing.join(',') : '') + (extra.length ? ' 多=' + extra.join(',') : ''));

/* 2. allowlist 每一项真实存在 */
const absent = allowed.concat(PUBLIC_ROOT).filter(function (p) {
  try { return !fs.statSync(path.join(ROOT, p)).isFile(); } catch (e) { return true; }
});
check('allowlist 文件都存在', absent.length === 0, absent.join(','));

/* 3. 根目录非公开文件一律不放行 */
const leaked = [];
for (const e of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!e.isFile()) continue;
  const p = '/' + e.name;
  if (isPublicStatic(p) && !PUBLIC_HTML.includes(p) && !PUBLIC_ROOT.includes(p)) leaked.push(p);
}
check('根目录非公开文件不被放行', leaked.length === 0, leaked.join(','));

/* 4. assets / 元文件可达；敏感路径与穿越不可达 */
const mustAllow = ['/assets/css/site.css', '/assets/css/noscript.css', '/assets/js/main.js', '/assets/img/logo-mark.png', '/assets/img/logo.svg'];
const mustDeny = [
  '/package.json', '/.github/workflows/ci.yml', '/启动本地预览.cmd', '/Dockerfile',
  '/docker-compose.yml', '/README.md', '/assets/video/README.md',
  '/assets/../server/index.js', '/assets\\..\\server\\index.js',
];
const allowBad = mustAllow.filter(function (p) { return !isPublicStatic(p); });
const denyBad = mustDeny.filter(function (p) { return isPublicStatic(p); });
check('assets 必达路径全部放行', allowBad.length === 0, allowBad.join(','));
check('敏感路径与穿越全部拒绝', denyBad.length === 0, denyBad.join(','));

if (fail.length) {
  console.error('✗ 静态 allowlist 自检失败 ' + fail.length + ' 项：\n- ' + fail.join('\n- '));
  process.exitCode = 1;
} else {
  console.log('✅ 静态 allowlist：' + allowed.length + ' 个 HTML / ' + PUBLIC_ROOT.length + ' 个根元文件；' +
    '根目录非公开文件 0 放行，路径穿越 0 放行');
}

for (const route of ['/products/', '/services/rent/', '/account/', '/products-sitemap.xml',
  '/pc-public.json', '/pc-public-status.json', '/pc-gateway.json', '/pc-media/a', '/server/pc-public.js']) {
  if (isPublicStatic(route)) throw new Error('动态或私有路径进入静态名单 ' + route);
}
