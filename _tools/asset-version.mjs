#!/usr/bin/env node
/* asset-version.mjs — CSS/JS 引用的内容哈希与解析（bump / check 共用）
   ─────────────────────────────────────────────────────────────
   只处理本地 .css / .js 的 href/src；外链、data:、锚点跳过。
   版本号取 SHA256 前 12 位十六进制，内容变才变，不依赖时间戳。 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const REF_RE = /(?<![\w-])((?:src|href)=["'])([^"']+?\.(?:css|js))(?:\?[^"']*)?(["'])/g;

export function hashFile(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
}

export function resolveAsset(htmlFile, url, root) {
  if (/^(?:https?:|data:|\/\/|#)/i.test(url)) return null;
  const clean = decodeURIComponent(url.split('?')[0]);
  if (!/\.(?:css|js)$/i.test(clean)) return null;
  return clean.startsWith('/')
    ? path.join(root, clean.replace(/^\/+/, ''))
    : path.resolve(path.dirname(htmlFile), clean);
}

export function assetRefs(html) {
  const out = [];
  for (const m of html.matchAll(REF_RE)) {
    out.push({ full: m[0], prefix: m[1], url: m[2], quote: m[3], index: m.index });
  }
  return out;
}

/* 返回 [{ url, actual, want }]，actual 缺失或不是当前内容哈希都算 stale。 */
export function staleRefs(html, htmlFile, root) {
  const bad = [];
  for (const ref of assetRefs(html)) {
    const file = resolveAsset(htmlFile, ref.url, root);
    if (!file || !fs.existsSync(file)) continue;
    const want = hashFile(file);
    const m = ref.full.match(/\?v=([^"'&]+)/);
    const actual = m ? m[1] : '';
    if (actual !== want) bad.push({ url: ref.url, actual: actual || '(无)', want });
  }
  return bad;
}

/* 重写 HTML 中所有本地 CSS/JS 引用；缺文件直接抛错，不静默留下旧版本。 */
export function rewriteRefs(html, htmlFile, root) {
  let count = 0;
  const out = html.replace(REF_RE, (full, prefix, url, quote) => {
    const file = resolveAsset(htmlFile, url, root);
    if (!file) return full;
    if (!fs.existsSync(file)) throw new Error(htmlFile + ' 引用的资源不存在：' + url);
    count += 1;
    return prefix + url + '?v=' + hashFile(file) + quote;
  });
  return { html: out, count };
}
