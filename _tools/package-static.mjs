#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   package-static.mjs — 生成只含公开文件的静态发布包 dist/
   ─────────────────────────────────────────────────────────────
   为什么不再“整目录上传”：
   server/ 里有后台代码与认证实现，README.md / .env* 里有部署细节；
   静态托管不执行 Node，但会把目录里的文件原样发出去。2026-12-01 结构审计
   发现 README 的“排除三个目录后整目录上传”会让 server/ 与 README.md 一起上线。

   做法：allowlist 复制——
     根目录所有非 _ 开头的 .html
     en/、ja/ 两个语言目录
     assets/（跳过 *.md、*.jsonl、*.cmd、点文件）
     robots.txt / sitemap.xml / llms.txt
   其余一律不进入 dist/。

   用法：
     node _tools/package-static.mjs          # 生成 dist/（已 gitignore）
     node _tools/package-static.mjs --check  # CI：临时目录生成并自检，不写 dist/
   ═══════════════════════════════════════════════════════════ */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const MARKER = '.package-static.json';
const ROOT_FILES = ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt'];
const REQUIRED_ASSETS = ['assets/css/site.css', 'assets/css/noscript.css', 'assets/js/i18n.js', 'assets/js/main.js', 'assets/img/logo-mark.png'];
const FORBIDDEN_DIRS = new Set(['server', '_tools', '_scaffold-backup', '.github', '.git', '.shots', 'node_modules']);

function relOf(abs) {
  return path.relative(ROOT, abs).split(path.sep).join('/');
}

function forbiddenSrc(abs) {
  const base = path.basename(abs);
  if (base !== MARKER && base.startsWith('.')) return true;
  if (/\.(md|jsonl|cmd|ya?ml)$/i.test(base)) return true;
  if (base === 'package.json' || base === 'Dockerfile' || base === 'docker-compose.yml') return true;
  return relOf(abs).split('/').some(function (s) { return FORBIDDEN_DIRS.has(s); });
}

function forbiddenOut(rel) {
  const segs = rel.split('/');
  const base = segs[segs.length - 1];
  if (rel === MARKER) return false;
  if (base.startsWith('.') || /^(?:admin|pc-gateway|legacy-.*|snapshot|recovery-receipt)\.json$/i.test(base)) return true;
  if (/\.(md|jsonl|cmd|ya?ml)$/i.test(base)) return true;
  if (base === 'package.json' || base === 'Dockerfile' || base === 'docker-compose.yml') return true;
  return segs.some(function (s) { return FORBIDDEN_DIRS.has(s); });
}

function walk(dir, base, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, base, out);
    else if (e.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function rmDir(dir) {
  let st;
  try { st = fs.lstatSync(dir); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isSymbolicLink() || !st.isDirectory()) {
    fs.unlinkSync(dir);
    return;
  }
  for (const e of fs.readdirSync(dir)) rmDir(path.join(dir, e));
  fs.rmdirSync(dir);
}

function copyDir(src, dst) {
  if (!fs.existsSync(src)) throw new Error('缺少目录 ' + relOf(src));
  if (fs.lstatSync(src).isSymbolicLink()) {
    throw new Error('发布源目录不允许符号链接：' + relOf(src));
  }
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    if (forbiddenSrc(s)) continue;
    const lst = fs.lstatSync(s);
    if (lst.isSymbolicLink()) {
      throw new Error('发布源目录不允许符号链接：' + relOf(s));
    }
    const d = path.join(dst, e.name);
    if (lst.isDirectory()) copyDir(s, d);
    else if (lst.isFile()) fs.copyFileSync(s, d);
    else throw new Error('发布源包含不支持的文件类型：' + relOf(s));
  }
}

function digest(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function cssAssetUrl(name) {
  const file = path.join(ROOT, 'assets', 'css', name);
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const hash = crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex').slice(0, 12);
  return '/assets/css/' + name + '?v=' + hash;
}

function build404Html() {
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8">'
    + '<meta name="robots" content="noindex">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
    + '<title>404 · SUMMON MECHA</title>'
    + '<link rel="stylesheet" href="' + cssAssetUrl('base.css') + '">'
    + '<link rel="stylesheet" href="' + cssAssetUrl('site.css') + '">'
    + '</head><body class="error-404"><div class="error-card"><h1>404</h1><p>页面不存在或已移动</p>'
    + '<a href="/">返回首页</a></div></body></html>';
}

/* --check 的临时包生成后，若本地存在 dist/，顺手验证它没有过期。
   CI 没有 dist/ 时只做临时包自检；本地发布前则必须与当前源逐文件一致。 */
function assertLocalDistFresh(freshDir) {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(dist)) {
    console.log('  ℹ 本地无 dist/，跳过发布包新鲜度比对');
    return;
  }
  if (!fs.existsSync(path.join(dist, MARKER))) {
    throw new Error('dist/ 存在但不是本工具生成的（缺 ' + MARKER + '），拒绝视为发布包');
  }
  const list = function (dir) {
    return walk(dir, dir, []).filter(function (f) { return f !== MARKER; }).sort();
  };
  const fresh = list(freshDir);
  const local = list(dist);
  const missing = fresh.filter(function (f) { return !local.includes(f); });
  const extra = local.filter(function (f) { return !fresh.includes(f); });
  if (missing.length || extra.length) {
    throw new Error('dist/ 文件集过期：缺 ' + (missing.slice(0, 5).join(', ') || '无') +
      '；多 ' + (extra.slice(0, 5).join(', ') || '无'));
  }
  const changed = fresh.filter(function (f) {
    return digest(path.join(freshDir, f)) !== digest(path.join(dist, f));
  });
  if (changed.length) {
    throw new Error('dist/ 内容过期：' + changed.slice(0, 5).join(', ') + ' 与当前源不一致');
  }
  console.log('  ✅ 本地 dist/ 与当前源一致（' + local.length + ' 个内容文件）');
}

let out = '';
let ownsOut = false;
try {
  out = CHECK ? fs.mkdtempSync(path.join(os.tmpdir(), 'summonmecha-dist-')) : path.join(ROOT, 'dist');

  if (!CHECK && fs.existsSync(out)) {
    const st = fs.statSync(out);
    if (!st.isDirectory()) throw new Error('dist 已存在且不是目录，拒绝覆盖');
    const entries = fs.readdirSync(out);
    if (entries.length && !fs.existsSync(path.join(out, MARKER))) {
      throw new Error('dist/ 已存在且不是本工具生成的（缺 ' + MARKER + '），拒绝删除；请先自行移走');
    }
    rmDir(out);
  }
  fs.mkdirSync(out, { recursive: true });
  ownsOut = true;

  /* 根页面：动态读取，新增页面自动进包（是否进 Docker 由 deploy-manifest 管） */
  const rootHtml = fs.readdirSync(ROOT).filter(function (f) {
    return f.endsWith('.html') && !f.startsWith('_');
  }).sort();
  for (const f of rootHtml) fs.copyFileSync(path.join(ROOT, f), path.join(out, f));

  const expected = rootHtml.slice();
  if (rootHtml.length < 5) throw new Error('根目录公开 HTML 少于 5 页');
  for (const dir of ['en', 'ja']) {
    const src = path.join(ROOT, dir);
    if (!fs.existsSync(src)) throw new Error('缺少目录 ' + dir + '/');
    copyDir(src, path.join(out, dir));
    const pages = fs.readdirSync(src).filter(function (f) { return f.endsWith('.html'); });
    if (pages.length < 5) throw new Error(dir + '/ 公开 HTML 少于 5 页');
    for (const f of pages) expected.push(dir + '/' + f);
  }
  for (const locale of ['en', 'ja']) {
    for (const name of rootHtml) {
      if (!expected.includes(locale + '/' + name)) throw new Error('缺少同路径翻译页 ' + locale + '/' + name);
    }
  }
  if (expected.length < 27) throw new Error('公开 HTML 少于 27 页（根 9 + en 9 + ja 9）');
  copyDir(path.join(ROOT, 'assets'), path.join(out, 'assets'));

  for (const f of ROOT_FILES) {
    if (!fs.existsSync(path.join(ROOT, f))) throw new Error('缺少公开文件 ' + f);
    fs.copyFileSync(path.join(ROOT, f), path.join(out, f));
  }

  /* 仅写入静态发布包（不在仓库根目录落盘，避免 url-gate 把 404.html 当作待收录页） */
  fs.copyFileSync(path.join(ROOT, 'assets', 'img', 'logo-mark.png'), path.join(out, 'favicon.ico'));
  fs.writeFileSync(path.join(out, '404.html'), build404Html(), 'utf8');

  const pcAssets = [
  'assets/css/pc-advisor.css',
  'assets/css/pc-context.css',
  'assets/css/pc-pages.css',
  'assets/js/pc-account.js',
  'assets/js/pc-advisor.js',
  'assets/js/pc-catalog.js',
  'assets/js/pc-checkout.js',
  'assets/js/pc-context.js',
  'assets/js/pc-flow.js',
  'assets/js/pc-identity.js',
  'assets/js/pc-inquiries.js',
  'assets/js/pc-payment.js',
  'assets/js/pc-projects.js',
  'assets/js/pc-tickets.js',
  'assets/js/pc-ui.js',
  ];
  const missing = expected.concat(ROOT_FILES, REQUIRED_ASSETS, pcAssets).filter(function (f) {
    return !fs.existsSync(path.join(out, f));
  });
  if (missing.length) throw new Error('发布包缺少 ' + missing.length + ' 项：' + missing.slice(0, 8).join(', '));

  const files = walk(out, out, []);
  // 静态包绝不能带入区域网关登记、技术发布清单或运行时激活的链接。
  const publicPages = new Set(expected.concat('404.html'));
  for (const file of files) {
    if (/(?:^|\/)(?:pc-(?:gateway|public|public-status)\.json|pc-media(?:\/|$)|products-sitemap\.xml)/i.test(file)
        || (/\.html?$/i.test(file) && !publicPages.has(file))) throw new Error('静态包不允许此文件 ' + file);
    if (publicPages.has(file)) {
      const contents = fs.readFileSync(path.join(out, file), 'utf8');
      if (/data-pc-active=|data-i18n="nav\.products"|(?:href|action)="\/(?:en\/|ja\/)?(?:services|products|pc-api|inquiries|account|checkout)\//i.test(contents)) {
        throw new Error('静态页面包含活动经营入口 ' + file);
      }
    }
  }
  const bad = files.filter(forbiddenOut);
  if (bad.length) throw new Error('发布包混入禁止文件：' + bad.slice(0, 8).join(', '));

  const bytes = files.reduce(function (n, f) { return n + fs.statSync(path.join(out, f)).size; }, 0);
  fs.writeFileSync(path.join(out, MARKER), JSON.stringify({
    generatedAt: new Date().toISOString(),
    html: expected.length,
    files: files.length,
  }, null, 2));

  if (CHECK) assertLocalDistFresh(out);

  console.log('✅ 静态发布包' + (CHECK ? '自检' : '') + '：' + expected.length + ' 个 HTML / ' +
    (files.length + 1) + ' 个文件 / ' + (bytes / 1048576).toFixed(2) + 'MB' + (CHECK ? '' : ' → dist/'));
  console.log('   未包含 server/、_tools/、.github/、*.md、*.env*、package.json');
} catch (e) {
  console.error('✗ ' + e.message);
  if (!CHECK && out) { if (ownsOut) { try { rmDir(out); } catch (e2) { /* 忽略 */ } } }
  process.exitCode = 1;
} finally {
  if (CHECK && out) { try { rmDir(out); } catch (e) { /* 忽略 */ } }
}
