#!/usr/bin/env node
/* asset-version.mjs — HTML/CSS 本地资源引用的内容哈希与解析（bump / check 共用）
   ─────────────────────────────────────────────────────────────
   处理 HTML 的 src/href 与 CSS 的 url()：CSS/JS/图片/视频/字体。
   外链、data:、锚点、CSS 注释里的示例跳过。
   版本号取 SHA256 前 12 位十六进制；文本按 LF 归一，二进制按原始字节。 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const TEXT_EXT = /\.(?:css|js|svg)$/i;
const ASSET_EXT = /\.(?:css|js|png|jpe?g|webp|svg|ico|mp4|webm|woff2?|ttf|otf)$/i;
const HTML_REF_RE = /(?<![\w-])((?:src|href)=["'])([^"']+?\.(?:css|js|png|jpe?g|webp|svg|ico|mp4|webm|woff2?|ttf|otf))(?:\?[^"']*)?(["'])/g;
const CSS_URL_RE = /url\(\s*(["']?)([^"')]+?\.(?:png|jpe?g|webp|svg|ico|mp4|webm|woff2?|ttf|otf))(?:\?[^"')]*)?\1\s*\)/g;

export function hashFile(file) {
  /* Windows 工作区可能是 CRLF（GitHub 检出是 LF）；文本按 LF 归一后再哈希，
     否则同一份 JS 在本机与 CI 会得到不同版本号，check 在 CI 必红。 */
  const buf = fs.readFileSync(file);
  const data = TEXT_EXT.test(file)
    ? Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8')
    : buf;
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 12);
}

export function resolveAsset(ownerFile, url, root) {
  if (/^(?:https?:|data:|\/\/|#)/i.test(url)) return null;
  const clean = decodeURIComponent(url.split('?')[0]);
  if (!ASSET_EXT.test(clean)) return null;
  return clean.startsWith('/')
    ? path.join(root, clean.replace(/^\/+/, ''))
    : path.resolve(path.dirname(ownerFile), clean);
}

export function assetRefs(html) {
  const out = [];
  for (const m of html.matchAll(HTML_REF_RE)) {
    out.push({ full: m[0], prefix: m[1], url: m[2], quote: m[3], index: m.index });
  }
  return out;
}

/* 返回 [{ url, actual, want, missing }]；actual 缺失或不是当前内容哈希都算 stale。 */
export function staleRefs(html, htmlFile, root) {
  const bad = [];
  for (const ref of assetRefs(html)) {
    const file = resolveAsset(htmlFile, ref.url, root);
    if (!file) continue;
    if (!fs.existsSync(file)) { bad.push({ url: ref.url, actual: '(文件不存在)', want: '', missing: true }); continue; }
    const want = hashFile(file);
    const m = ref.full.match(/\?v=([^"'&]+)/);
    const actual = m ? m[1] : '';
    if (actual !== want) bad.push({ url: ref.url, actual: actual || '(无)', want });
  }
  return bad;
}

/* 重写 HTML 中所有本地资源引用；缺文件直接抛错，不静默留下旧版本。 */
export function rewriteRefs(html, htmlFile, root) {
  let count = 0;
  const out = html.replace(HTML_REF_RE, (full, prefix, url, quote) => {
    const file = resolveAsset(htmlFile, url, root);
    if (!file) return full;
    if (!fs.existsSync(file)) throw new Error(htmlFile + ' 引用的资源不存在：' + url);
    count += 1;
    return prefix + url + '?v=' + hashFile(file) + quote;
  });
  return { html: out, count };
}

/* CSS 注释用等长空格遮罩，保留索引，避免把示例代码里的 url() 当成真实引用。 */
function maskCssComments(css) {
  const chars = css.split('');
  let i = 0;
  while ((i = css.indexOf('/*', i)) !== -1) {
    const end = css.indexOf('*/', i + 2);
    if (end === -1) break;
    for (let j = i; j < end + 2; j++) {
      if (chars[j] !== '\n' && chars[j] !== '\r') chars[j] = ' ';
    }
    i = end + 2;
  }
  return chars.join('');
}

export function cssRefs(css) {
  const out = [];
  const masked = maskCssComments(css);
  for (const m of masked.matchAll(CSS_URL_RE)) {
    out.push({ full: m[0], prefix: m[1], url: m[2], quote: m[1], index: m.index });
  }
  return out;
}

export function staleCssRefs(css, cssFile, root) {
  const bad = [];
  for (const ref of cssRefs(css)) {
    const file = resolveAsset(cssFile, ref.url, root);
    if (!file) continue;
    if (!fs.existsSync(file)) { bad.push({ url: ref.url, actual: '(文件不存在)', want: '', missing: true }); continue; }
    const want = hashFile(file);
    const m = ref.full.match(/\?v=([^"'&)]+)/);
    const actual = m ? m[1] : '';
    if (actual !== want) bad.push({ url: ref.url, actual: actual || '(无)', want });
  }
  return bad;
}

export function rewriteCssRefs(css, cssFile, root) {
  let count = 0;
  const refs = cssRefs(css).reverse();
  let out = css;
  for (const ref of refs) {
    const file = resolveAsset(cssFile, ref.url, root);
    if (!file) continue;
    if (!fs.existsSync(file)) throw new Error(cssFile + ' 引用的资源不存在：' + ref.url);
    const replacement = 'url(' + ref.quote + ref.url + '?v=' + hashFile(file) + ref.quote + ')';
    out = out.slice(0, ref.index) + replacement + out.slice(ref.index + ref.full.length);
    count += 1;
  }
  return { css: out, count };
}
