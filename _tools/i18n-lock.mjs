#!/usr/bin/env node
/* i18n-lock.mjs — 三语页面结构比对仪
   ─────────────────────────────────────────────────────────────
   背景：index.html（zh）是母版，en/ 与 ja/ 是它的静态翻译副本。副本靠人手同步，
   时间一长必然漂移 —— 多了旧节点的尸体，少了新加的卡片，而且没人发觉。

   这个脚本把三份 HTML 解析成"元素路径序列"（标签 + id + 排序后的 class），
   逐条比对，输出：
     · 只在母版里有、en/ja 缺的节点（= 该有的内容没翻过去）
     · 只在 en/ja 里有、母版没有的节点（= 删了功能却留下尸体）

   用法：
     node _tools/i18n-lock.mjs              # 人看的报告
     node _tools/i18n-lock.mjs --check      # CI 用：漂移超出基线就 exit 1
     node _tools/i18n-lock.mjs --update     # 把当前漂移接受为新基线（人工确认后再跑）

   为什么要有基线：存量漂移是历史债，不可能一天清完。没有基线，CI 一上来就红，
   门禁会被当成噪声关掉；有基线，至少保证**漂移不再变大**。
*/
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, '_tools', 'i18n-baseline.json');
const LANGS = { zh: 'index.html', en: 'en/index.html', ja: 'ja/index.html' };
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/* 状态类：同一语义在不同页面写法不同（is-active / is-current），
   归一到 state，避免把"叫法不同"算成"结构不同"。 */
const STATE = new Set(['is-active', 'is-current', 'is-open', 'is-visible', 'is-hidden', 'is-playing', 'is-done', 'is-in', 'is-sticky']);
/* 内容层 class（排版/装饰）不参与结构比对的话会漏掉真差异，这里只排除纯动效类 */
const IGNORE = new Set(['reveal']);

const argv = process.argv.slice(2);
const CHECK = argv.includes('--check');
const UPDATE = argv.includes('--update');

/* ── 解析：把 HTML 压成 [路径签名...] ── */
function skeleton(html) {
  /* 去掉注释、脚本、样式内容 —— 它们里面的 < 会污染标签解析 */
  let s = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!doctype[^>]*>/gi, '');

  const stack = [];
  const out = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/g;
  let m;
  while ((m = re.exec(s))) {
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrs = m[3] || '';
    const selfClose = m[4] === '/' || VOID.has(tag);

    if (closing) {
      const at = stack.lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }

    const idM = /\bid\s*=\s*"([^"]*)"/i.exec(attrs);
    const clM = /\bclass\s*=\s*"([^"]*)"/i.exec(attrs);
    const cls = clM
      ? clM[1].trim().split(/\s+/).filter(Boolean)
        .filter((c) => !IGNORE.has(c))
        .map((c) => (STATE.has(c) ? 'state' : c))
        .sort()
      : [];
    const sig = tag + (idM ? '#' + idM[1] : '') + (cls.length ? '.' + cls.join('.') : '');

    out.push(sig);
    if (!selfClose) stack.push(tag);
  }
  return out;
}

function count(list) {
  const map = new Map();
  for (const k of list) map.set(k, (map.get(k) || 0) + 1);
  return map;
}

/* 序列对齐（LCS）。
   为什么不用"按路径计数比"：路径是整条祖先链，只要有一个祖先的 class 不同
   （比如 is-active vs is-current），它下面**每一个后代**都会被判成差异，
   一处改动放大成几百条噪声。按序列对齐后，一处差异就是一处。 */
function lcsDiff(a, b) {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const dp = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j]
        ? dp[(i + 1) * w + j + 1] + 1
        : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push(['=', a[i]]); i++; j++; }
    else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { ops.push(['-', a[i]]); i++; }
    else { ops.push(['+', b[j]]); j++; }
  }
  while (i < n) ops.push(['-', a[i++]]);
  while (j < m) ops.push(['+', b[j++]]);
  return ops;
}

function diff(masterList, otherList) {
  const ops = lcsDiff(masterList, otherList);
  const missingMap = new Map();
  const extraMap = new Map();
  for (const [op, key] of ops) {
    if (op === '-') missingMap.set(key, (missingMap.get(key) || 0) + 1);
    else if (op === '+') extraMap.set(key, (extraMap.get(key) || 0) + 1);
  }
  const byCount = (m) => [...m.entries()].map(([key, n]) => ({ key, n })).sort((x, y) => y.n - x.n || x.key.localeCompare(y.key));
  return { missing: byCount(missingMap), extra: byCount(extraMap), ops };
}

const short = (p) => (p.length > 110 ? '…' + p.slice(-108) : p);
const sum = (arr) => arr.reduce((s, x) => s + x.n, 0);

/* ── 主流程 ── */
const data = {};
for (const [lang, file] of Object.entries(LANGS)) {
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs)) { console.error('找不到 ' + file); process.exit(1); }
  const html = fs.readFileSync(abs, 'utf8');
  data[lang] = { file, list: skeleton(html), bytes: Buffer.byteLength(html) };
}

const master = data.zh.list;
const report = {};
let newDrift = false;

for (const lang of ['en', 'ja']) {
  const d = diff(master, data[lang].list);
  report[lang] = { missing: d.missing, extra: d.extra, total: sum(d.missing) + sum(d.extra) };
}

if (!CHECK) {
  console.log('元素数：zh ' + master.length + ' / en ' + data.en.list.length + ' / ja ' + data.ja.list.length);
  for (const lang of ['en', 'ja']) {
    const r = report[lang];
    console.log('\n── ' + lang + '  vs  zh ──  差异节点 ' + r.total + ' 个');
    if (r.missing.length) {
      console.log('  缺少（母版有、' + lang + ' 没有）：');
      r.missing.slice(0, 12).forEach((x) => console.log('    - x' + x.n + '  ' + short(x.key)));
      if (r.missing.length > 12) console.log('    … 另有 ' + (r.missing.length - 12) + ' 类');
    }
    if (r.extra.length) {
      console.log('  多余（' + lang + ' 有、母版已无）：');
      r.extra.slice(0, 12).forEach((x) => console.log('    + x' + x.n + '  ' + short(x.key)));
      if (r.extra.length > 12) console.log('    … 另有 ' + (r.extra.length - 12) + ' 类');
    }
  }
}

/* ── 基线 ── */
const signature = (r) => crypto.createHash('sha256')
  .update(JSON.stringify({ m: r.missing.map((x) => [x.key, x.n]).sort(), e: r.extra.map((x) => [x.key, x.n]).sort() }))
  .digest('hex').slice(0, 16);

const current = {
  updatedAt: new Date().toISOString(),
  zhElements: master.length,
  langs: Object.fromEntries(Object.entries(report).map(([lang, r]) => [lang, {
    total: r.total, missing: sum(r.missing), extra: sum(r.extra), sig: signature(r),
  }])),
  accepted: Object.fromEntries(Object.entries(report).map(([lang, r]) => [lang, {
    missing: r.missing.map((x) => [x.key, x.n]), extra: r.extra.map((x) => [x.key, x.n]),
  }])),
};

if (UPDATE) {
  fs.writeFileSync(BASE, JSON.stringify(current, null, 2) + '\n', 'utf8');
  console.log('\n已写入基线 ' + path.relative(ROOT, BASE));
  console.log('  en 差异 ' + report.en.total + ' · ja 差异 ' + report.ja.total);
  process.exit(0);
}

if (CHECK) {
  if (!fs.existsSync(BASE)) {
    console.error('没有基线文件，先跑 node _tools/i18n-lock.mjs --update');
    process.exit(2);
  }
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
  let failed = false;
  for (const lang of ['en', 'ja']) {
    const now = report[lang];
    const was = base.langs[lang];
    if (now.total > was.total) {
      failed = true;
      console.error('❌ ' + lang + ' 结构漂移变大：' + was.total + ' → ' + now.total);
      /* 指出新增的那几条，方便直接修 */
      const known = new Set(((base.accepted[lang] || {}).missing || []).map((x) => x[0]));
      now.missing.filter((x) => !known.has(x.key)).slice(0, 8).forEach((x) => console.error('   新增缺失 x' + x.n + '  ' + short(x.key)));
    } else if (now.total < was.total) {
      console.log('✅ ' + lang + ' 漂移缩小：' + was.total + ' → ' + now.total + '（可跑 --update 收紧基线）');
    } else {
      console.log('✅ ' + lang + ' 结构漂移未增大（' + now.total + '）');
    }
  }
  if (failed) {
    console.error('\n如果这些改动是有意的，确认后跑 node _tools/i18n-lock.mjs --update 更新基线。');
    process.exit(1);
  }
  console.log('\n✅ 三语结构守住在基线内');
  process.exit(0);
}
