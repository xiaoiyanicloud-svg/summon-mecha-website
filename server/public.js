/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/public.js
   静态服务 allowlist 的唯一来源。
   新增公开页面时必须同时改这里；`_tools/static-allowlist.mjs` 会拿它
   和磁盘上的 15 个公开 HTML 做双向比对，防止“页面在 dist 里、Node 却 404”。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const path = require('path');

const PUBLIC_HTML = [
  '/index.html', '/trust.html', '/privacy.html', '/terms.html', '/sla.html',
  '/en/index.html', '/en/trust.html', '/en/privacy.html', '/en/terms.html', '/en/sla.html',
  '/ja/index.html', '/ja/trust.html', '/ja/privacy.html', '/ja/terms.html', '/ja/sla.html',
];
const PUBLIC_ROOT = ['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt'];
const PUBLIC_ASSET_EXT = new Set([
  '.css', '.js', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico',
  '.mp4', '.webm', '.woff', '.woff2', '.ttf',
]);

const HTML_SET = new Set(PUBLIC_HTML);
const ROOT_SET = new Set(PUBLIC_ROOT);

function isPublicStatic(p) {
  /* 反斜杠在 Windows 上会被 path.join 当分隔符；URL 里出现 \ 或编码后的 %5c
     一律拒绝，不能让 allowlist 的前缀匹配被路径穿越绕过。 */
  if (p.includes('\\') || p.indexOf('\u0000') >= 0) return false;
  if (HTML_SET.has(p) || ROOT_SET.has(p)) return true;
  if (!p.startsWith('/assets/')) return false;
  const rel = p.slice('/assets/'.length);
  if (!rel || rel.split('/').some(function (s) { return !s || s.startsWith('.'); })) return false;
  return PUBLIC_ASSET_EXT.has(path.extname(rel).toLowerCase());
}

module.exports = { PUBLIC_HTML, PUBLIC_ROOT, PUBLIC_ASSET_EXT, isPublicStatic };
