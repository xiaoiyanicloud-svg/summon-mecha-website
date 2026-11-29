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
   5. 同一页面内所有 ?v= 版本号必须一致（避免缓存错配）
   6. 三语首页结构指纹一致（en/ja 是 index.html 的副本，禁止单边改结构）
   7. 禁止非标准属性 html{zoom}
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

  /* img alt / 尺寸提示 */
  const imgs = [...s.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  imgs.forEach((t) => { if (!/\balt=/.test(t)) fail(`${name} 有 <img> 缺 alt：${t.slice(0, 70)}…`); });
  const noDim = imgs.filter((t) => !/\bwidth=/.test(t) || !/\bheight=/.test(t)).length;
  if (noDim) warn(`${name} ${noDim}/${imgs.length} 张图未写 width/height（可能引起 CLS）`);

  /* 重复 id */
  const ids = [...s.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]);
  const seen = new Set(); const dup = new Set();
  ids.forEach((i) => (seen.has(i) ? dup.add(i) : seen.add(i)));
  if (dup.size) fail(`${name} id 重复：${[...dup].join(', ')}`);

  /* 版本号一致 */
  const vers = [...s.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
  if (new Set(vers).size > 1) fail(`${name} 资源版本号不统一：${[...new Set(vers)].join(' / ')}`);

  /* 结构指纹（只取标签+class 骨架） */
  structure[name] = s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .match(/<([a-z0-9-]+)[^>]*?class=["']([^"']+)["']/gi)
    ?.map((t) => t.replace(/\s+/g, ' ')) || [];
}
pass(`页面检查：${htmls.length} 个 HTML`);

/* ── 6. 三语首页结构一致（默认警告；--strict 视为错误） ── */
const STRICT = process.argv.includes('--strict');
const drift = STRICT ? fail : warn;
const base = structure['index.html'];
if (base) {
  for (const other of ['en/index.html', 'ja/index.html']) {
    const cmp = structure[other];
    if (!cmp) continue;
    if (cmp.length !== base.length) {
      drift(`${other} 结构节点 ${cmp.length} 个 ≠ index.html ${base.length} 个（三语页面已跑偏，需同步）`);
    } else {
      const i = base.findIndex((t, k) => t !== cmp[k]);
      if (i >= 0) drift(`${other} 第 ${i + 1} 个结构节点与 index.html 不一致：${base[i].slice(0, 60)}`);
      else pass(`${other} 结构指纹与 index.html 一致`);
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
