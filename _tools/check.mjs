#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — 站点自检（零依赖）
   用法：node _tools/check.mjs          检查全部
        node _tools/check.mjs --quiet  只输出问题
   退出码：0 全通过 / 1 有错误（可直接接 CI）

   检查项：
   1. 文本文件严格 UTF-8（历史上出现过 GBK 乱码事故）
   2. 内链与静态资源是否真实存在（杜绝 /en/trust.html 这类 404）
   3. 每个页面必须有 charset / viewport / title / lang
   4. <img> 必须有 alt；同一页面 id 不得重复
   5. 每个本地 CSS/JS/图片/视频引用（HTML 与 CSS url()）的 ?v= 必须等于目标文件内容哈希
   6. 三语首页结构指纹一致（en/ja 是 index.html 的副本，禁止单边改结构）
   7. 禁止非标准属性 html{zoom}
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { staleCssRefs, staleRefs } from './asset-version.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIR = /(^|[/\\])(node_modules|\.git|\.shots|_scaffold-backup|dist)([/\\]|$)/;
const QUIET = process.argv.includes('--quiet');

const errors = [];
const warns = [];
const ok = [];
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
const fail = (m) => errors.push(m);
const warn = (m) => warns.push(m);
const pass = (m) => ok.push(m);

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP_DIR.test(p)) continue;
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = walk(ROOT);
const htmls = files.filter((f) => f.endsWith('.html') && !rel(f).startsWith('_tools/'));
const texts = files.filter((f) => /\.(html|css|js|mjs|json|md|txt|xml|webmanifest)$/.test(f));

/* ── 1. UTF-8 严格校验 ── */
const dec = new TextDecoder('utf-8', { fatal: true });
for (const f of texts) {
  const buf = fs.readFileSync(f);
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) { warn(`${rel(f)} 有 BOM，建议去掉`); continue; }
  try { dec.decode(buf); } catch { fail(`${rel(f)} 不是合法 UTF-8`); }
}
pass(`UTF-8 校验：${texts.length} 个文本文件`);

/* ── 2~5. 逐页检查 ── */
const structure = {};
for (const f of htmls) {
  const s = fs.readFileSync(f, 'utf8');
  const name = rel(f);
  const dir = path.dirname(f);

  /* head 必备项 */
  if (!/<meta[^>]+charset=["']?utf-8/i.test(s)) fail(`${name} 缺少 <meta charset="utf-8">`);
  if (!/name=["']viewport["']/i.test(s)) fail(`${name} 缺少 viewport`);
  if (!/<title>[^<]{2,}<\/title>/i.test(s)) fail(`${name} 缺少 title`);
  if (!/<html[^>]+lang=/i.test(s)) fail(`${name} <html> 缺少 lang`);
  if (!/^<!DOCTYPE html>/i.test(s.trimStart())) fail(`${name} 首行不是 <!DOCTYPE html>（会进 quirks 模式）`);

  /* 内链与资源（用 (?<![\w-]) 排除 data-f-href 这类自定义属性） */
  for (const m of s.matchAll(/(?<![\w-])(?:src|href)=["']([^"'#?]+)(?:\?[^"']*)?["']/g)) {
    const u = m[1];
    if (/^(https?:|mailto:|tel:|data:|javascript:|#|\/\/)/.test(u)) continue;
    const target = u.startsWith('/') ? path.join(ROOT, decodeURIComponent(u)) : path.join(dir, decodeURIComponent(u));
    const exists = fs.existsSync(target) || fs.existsSync(target + '.html') || fs.existsSync(path.join(target, 'index.html'));
    if (!exists) fail(`${name} 引用了不存在的路径 → ${u}`);
  }

  /* img alt / 尺寸提示。
     注意：首页的 <img> 全部位于 .media__photo（position:absolute; inset:0）里，
     外层 .ind__media 已有 aspect-ratio，容器本身已占位，不会产生 CLS；
     给这些图补 width/height 反而会与 object-fit 打架。所以这里不做告警。 */
  const imgs = [...s.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  imgs.forEach((t) => { if (!/\balt=/.test(t)) fail(`${name} 有 <img> 缺 alt：${t.slice(0, 70)}…`); });

  /* 重复 id */
  const ids = [...s.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]);
  const seen = new Set(); const dup = new Set();
  ids.forEach((i) => (seen.has(i) ? dup.add(i) : seen.add(i)));
  if (dup.size) fail(`${name} id 重复：${[...dup].join(', ')}`);

  /* 版本号 = 目标文件内容哈希 */
  const stale = staleRefs(s, f, ROOT);
  if (stale.length) {
    fail(`${name} 资源版本号不是内容哈希：` +
      stale.slice(0, 3).map((x) => `${x.url}=${x.actual}（应为 ${x.want}）`).join('；'));
  }

  /* 结构指纹（只取标签+class 骨架）—— 仅保留给下面的"是否一致"粗判，
     精细比对（含状态类审计）交给 _tools/i18n-lock.mjs，避免两套口径打架 */
  structure[name] = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .match(/<([a-z0-9-]+)[^>]*?class=["']([^"']+)["']/gi)
    ?.map((t) => t.replace(/\s+/g, ' ')) || [];
}
pass(`页面检查：${htmls.length} 个 HTML`);

/* CSS 里的 url() 同样吃一年 immutable 缓存：版本号必须是图片内容哈希。 */
const cssFiles = files.filter((f) => f.endsWith('.css'));
for (const f of cssFiles) {
  const stale = staleCssRefs(fs.readFileSync(f, 'utf8'), f, ROOT);
  if (stale.length) {
    fail(`${rel(f)} CSS 资源版本号不是内容哈希：` +
      stale.slice(0, 3).map((x) => `${x.url}=${x.actual}（应为 ${x.want || '存在文件'}）`).join('；'));
  }
}
pass(`CSS 资源检查：${cssFiles.length} 个文件`);

/* ── 6. 三语结构 ──
   这里只做"节点数"的量级对照（快、够用）；真正的逐节点对齐由 i18n-lock.mjs 负责。
   早期版本按索引逐条比 class 字符串，结果"当前语言按钮的 is-active 在第 16 位"这类
   运行期状态就被判成结构不一致 —— 那套逻辑已删除，口径统一到 i18n-lock。 */
{
  const baseN = structure['index.html'] ? structure['index.html'].length : 0;
  if (baseN) {
    for (const other of ['en/index.html', 'ja/index.html']) {
      const n = structure[other] ? structure[other].length : 0;
      if (!n) continue;
      if (n === baseN) pass(`${other} 节点数与 index.html 一致（${n}），逐节点比对见 i18n-lock`);
      else warn(`${other} 结构节点 ${n} 个 ≠ index.html ${baseN} 个（跑 node _tools/i18n-lock.mjs 看差异）`);
    }
  }
}

/* ── 7. 非标准属性 ── */
for (const f of files.filter((x) => x.endsWith('.css'))) {
  const s = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/html\s*\{[^}]*\bzoom\s*:/.test(s)) fail(`${rel(f)} 仍在用非标准 html{zoom}（各浏览器会渲染不一致）`);
}
pass('非标准属性扫描完成');

/* ── 输出 ── */
const line = '─'.repeat(52);
console.log('\n' + line);
if (!QUIET) ok.forEach((m) => console.log('  ✓ ' + m));
warns.forEach((m) => console.log('  ! ' + m));
errors.forEach((m) => console.log('  ✗ ' + m));
console.log(line);
console.log(`  通过 ${ok.length} · 警告 ${warns.length} · 错误 ${errors.length}`);
console.log(line + '\n');
process.exit(errors.length ? 1 : 0);
