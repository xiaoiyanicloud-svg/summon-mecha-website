#!/usr/bin/env node
/* public-style-gate.mjs — 公共页 CSP 不再为内联样式开后门
   ─────────────────────────────────────────────────────────────
   1. PUBLIC_HEADERS 的 style-src 只能是 'self'，不能再带 unsafe-inline；
   2. 15 个公开 HTML 不得出现 style= 或 <style>；
   3. 公共 assets JS 不得通过 .style / setAttribute('style') 绕过 CSP；
   4. HTML 404 的样式必须走 /assets/css/site.css，且页面带 error-404 钩子；
   5. 后台 CSP 仍显式保留 style-src unsafe-inline，作为 P2-46 的已知残余，
      不能把“公共页已收紧”误报成“后台也已收紧”。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const securitySrc = read('server/security.js');
const staticSrc = read('server/static.js');
const siteCss = read('assets/css/site.css');
const publicBlock = (securitySrc.match(/const PUBLIC_HEADERS = \{([\s\S]*?)\n\};/) || [])[1] || '';
const adminBlock = (securitySrc.match(/function adminHeaders\(nonce(?:,\s*opts)?\) \{([\s\S]*?)\n\}/) || [])[1] || '';
const strictStyle = (adminBlock.match(/strictStyle\s*\?\s*"([^"]*)"/) || [])[1] || '';

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

check('公共 CSP 的 style-src 收为 self',
  /style-src 'self'/.test(publicBlock) && !/style-src[^;]*unsafe-inline/.test(publicBlock));
check('后台登录 CSP 的 style-src 收为 self',
  /style-src 'self';/.test(strictStyle) && !/unsafe-inline/.test(strictStyle));
check('后台控制台 CSP 仍显式保留 style-src unsafe-inline（P2-46 残余）',
  /style-src 'self' 'unsafe-inline'/.test(adminBlock));

const pages = [];
for (const dir of ['', 'en', 'ja']) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs)) {
    if (f.endsWith('.html')) pages.push(path.join(dir, f).replace(/\\/g, '/'));
  }
}
const inline = pages.filter((p) => /style\s*=|style\s*=\s*["']|<style\b/i.test(read(p)));
check('15 个公开 HTML 无内联样式', inline.length === 0, inline.join(',') || pages.length + ' 个页面');
const noScriptMissing = pages.filter((p) => !read(p).includes('/assets/css/noscript.css'));
check('15 个公开 HTML 的 noscript 样式走外部文件', noScriptMissing.length === 0, noScriptMissing.join(',') || pages.length + ' 个页面');

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}
const jsFiles = walk(path.join(ROOT, 'assets'))
  .filter((p) => p.endsWith('.js'))
  .map((p) => ({ name: path.relative(ROOT, p).replace(/\\/g, '/'), src: fs.readFileSync(p, 'utf8') }));
const styleJs = jsFiles.filter((f) => /style\s*=\s*["']|setAttribute\s*\(\s*['"]style['"]|createElement\s*\(\s*['"]style['"]/.test(f.src));
check('公共 assets JS 不生成 style 属性', styleJs.length === 0,
  styleJs.map((f) => f.name).join(',') || jsFiles.length + ' 个脚本');

const html404 = (staticSrc.match(/const HTML_404 = ([\s\S]*?);\n\n/) || [])[1] || '';
check('HTML 404 不再含 <style>', !/<style\b/i.test(html404));
check('HTML 404 链接版本化公共样式并带 error-404 钩子',
  /BASE_CSS_URL/.test(html404) && /SITE_CSS_URL/.test(html404) &&
  /class="error-404"/.test(html404) && !/\/assets\/css\/site\.css["']/.test(html404));
check('404 CSS URL 由文件内容哈希生成',
  /function cssAssetUrl/.test(staticSrc) && /createHash\('sha256'\)/.test(staticSrc) && /slice\(0, 12\)/.test(staticSrc));
check('site.css 提供 404 兜底样式', /body\.error-404/.test(siteCss) && /\.error-404 \.error-card/.test(siteCss));
const noscriptCss = fs.existsSync(path.join(ROOT, 'assets/css/noscript.css')) ? read('assets/css/noscript.css') : '';
check('noscript.css 存在且覆盖 reveal/FAQ', /\.reveal/.test(noscriptCss) && /\.faq__item p/.test(noscriptCss));

if (failed) {
  console.error('✗ 公共页样式/CSP 门禁失败：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ 公共页样式/CSP 门禁通过：PUBLIC_HEADERS style-src=self，15 页无内联样式，404 走公共 CSS');
