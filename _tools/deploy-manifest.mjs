#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   deploy-manifest.mjs — Dockerfile 的 COPY 白名单必须覆盖全部公开页
   ─────────────────────────────────────────────────────────────
   为什么需要它：
   Dockerfile 刻意逐文件 COPY（防止 _shot.html / _dbg.html 这类临时产物
   被烤进镜像），但新增页面或语言目录时极容易漏。2026-12-01 审计发现
   en/、ja/ 共 10 个页面从未进镜像，而 /api/health 仍然 200、健康检查全绿，
   线上表现就是“英文/日文页面全 404，监控说没事”。

   规则：
   - 根目录非 _ 开头的 .html 必须被某个 COPY 源覆盖；
   - en/、ja/ 下所有 .html 必须被覆盖；
   - robots.txt / sitemap.xml / llms.txt 必须被覆盖；
   - assets/、server/ 必须被覆盖（运行时缺一个都不是完整站）。

   用法：node _tools/deploy-manifest.mjs
   退出码：0 覆盖完整 / 1 有遗漏（CI 直接红）
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCKERFILE = path.join(ROOT, 'Dockerfile');

function copySources(text) {
  const out = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    /* 只认单行 COPY；本仓库没有多行续写。--chown=... 这类 flag 先剥掉。 */
    const m = /^COPY\s+(?:--\S+\s+)*(.+)$/.exec(line);
    if (!m) continue;
    const parts = m[1].trim().split(/\s+/);
    if (parts.length < 2) continue;
    out.push(...parts.slice(0, -1));   // 最后一个是容器内目标
  }
  return out;
}

function covered(rel, sources) {
  return sources.some(function (s) {
    const clean = s.replace(/^\.\//, '').replace(/\/$/, '');
    if (!clean) return false;
    return rel === clean || rel.startsWith(clean + '/');
  });
}

const sources = copySources(fs.readFileSync(DOCKERFILE, 'utf8'));
const required = [];
for (const f of fs.readdirSync(ROOT)) {
  if (f.endsWith('.html') && !f.startsWith('_')) required.push(f);
}
for (const dir of ['en', 'ja']) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) { console.error('✗ 缺少目录 ' + dir + '/'); process.exit(1); }
  for (const f of fs.readdirSync(full)) {
    if (f.endsWith('.html')) required.push(dir + '/' + f);
  }
}
for (const f of ['robots.txt', 'sitemap.xml', 'llms.txt']) required.push(f);
required.push('assets', 'server', 'llms-full.txt');
for (const folder of ['assets/js', 'assets/css', 'server']) {
  for (const f of fs.readdirSync(path.join(ROOT, folder))) {
    if (/^pc-[a-z0-9-]+\.(?:js|css)$/.test(f)) required.push(folder + '/' + f);
  }
}
for (const name of ['server/pc-gateway.js', 'server/pc-pages.js', 'server/pc-public.js',
  'assets/js/pc-context.js', 'assets/js/pc-catalog.js', 'assets/js/pc-flow.js', 'assets/css/pc-pages.css']) {
  if (!required.includes(name)) throw new Error('缺少 PC 运行资源 ' + name);
}

const missing = required.filter(function (f) { return !covered(f, sources); });
if (missing.length) {
  console.error('✗ Dockerfile COPY 未覆盖 ' + missing.length + ' 项：');
  missing.forEach(function (f) { console.error('  · ' + f); });
  console.error('  修复：在 Dockerfile 补 COPY（目录可整目录 COPY），再跑本脚本。');
  process.exit(1);
}

const htmlCount = required.filter(function (f) { return f.endsWith('.html'); }).length;
console.log('✅ 部署清单：Dockerfile COPY 覆盖 ' + required.length + ' 项（' + htmlCount + ' 个公开 HTML）');
