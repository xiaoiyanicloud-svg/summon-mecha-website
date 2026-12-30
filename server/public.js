/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/public.js
   静态服务 allowlist 的唯一来源。
   新增公开页面时必须同时改这里；`_tools/static-allowlist.mjs` 会拿它
   和磁盘上的 27 个公开 HTML 做双向比对，防止“页面在 dist 里、Node 却 404”。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const path = require('path');

const PUBLIC_HTML = ['', '/en', '/ja'].flatMap(prefix => [
  'index', 'trust', 'privacy', 'terms', 'sla',
  'partners', 'trade-show-robots', 'mall-robots', 'hotel-delivery-robots',
].map(name => prefix + '/' + name + '.html'));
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

function pcIndex(req, res, pathname) {
  const media = /^\/media\/pc\/([a-f0-9]{64})$/.exec(pathname);
  if (!media && !['/products-sitemap.xml', '/robots.txt', '/llms.txt', '/llms-full.txt'].includes(pathname)) return false;
  if (!['GET', 'HEAD'].includes(req.method) || req.url.split('?')[0] !== pathname) return false;
  const settings = require('./pc-home').settings(req);
  if (!settings?.publication) return false;
  if (media) {
    require('./media-proxy').publicAsset(req, res, media[1], settings);
    return true;
  }
  const { send } = require('./http');
  try {
    const pub = require('./pc-public');
    const state = pub.snapshot(settings);
    const map = state.origin + '/products-sitemap.xml';
    const isMap = pathname === '/products-sitemap.xml';
    let body;
    if (isMap) body = pub.sitemap(state, settings);
    else {
      body = require('node:fs').readFileSync(path.join(__dirname, '..', pathname.slice(1)), 'utf8').trimEnd();
      body += pathname === '/robots.txt' ? '\nSitemap: ' + map + '\n'
        : '\n\n- [SUMMON MECHA technical catalog](' + state.origin + '/products/)\n- [Product sitemap](' + map + ')\n';
    }
    send(res, 200, req.method === 'HEAD' ? '' : body, { 'Cache-Control': 'no-store',
      'Content-Type': isMap ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8' });
  } catch {
    if (pathname !== '/products-sitemap.xml') return false;
    send(res, 503, { error: 'unavailable' }, { 'Cache-Control': 'no-store' });
  }
  return true;
}

module.exports = { pcIndex, PUBLIC_HTML, PUBLIC_ROOT, PUBLIC_ASSET_EXT, isPublicStatic };
