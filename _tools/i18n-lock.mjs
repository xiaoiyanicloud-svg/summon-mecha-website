#!/usr/bin/env node
/* i18n-lock.mjs — 三语页面结构比对仪 + 运行时状态审计
   ─────────────────────────────────────────────────────────────
   背景：index.html（zh）是母版，en/ 与 ja/ 是它的静态翻译副本。副本靠人手同步，
   时间一长必然漂移 —— 多了旧节点的尸体，少了新加的卡片，而且没人发觉。

   两件事分开查：
   1) 结构：把 HTML 解析成元素签名序列（标签 + id + 排序后的 class），用 LCS 对齐，
      输出"母版有/副本没有"和"副本有/母版已无"。
   2) 状态类：is-active / is-open / is-auto / is-on … 这些是 JS 运行期算出来的，
      烤进静态 HTML 会造成首屏状态错误（甚至 pointer-events:none 禁掉交互）。
      它们不参与结构比对（否则"当前语言按钮位置不同"会被当成结构差异），
      而是单独审计：只允许两处白名单，其余一律报错。

   用法：
     node _tools/i18n-lock.mjs              # 人看的报告
     node _tools/i18n-lock.mjs --all        # 不截断
     node _tools/i18n-lock.mjs --check      # CI：漂移超出基线或状态类越界就 exit 1
     node _tools/i18n-lock.mjs --update     # 人工确认后把当前漂移接受为新基线
*/
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, '_tools', 'i18n-baseline.json');
const LANGS = { zh: 'index.html', en: 'en/index.html', ja: 'ja/index.html' };
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/* 运行期状态类：不参与结构比对，单独审计 */
const STATE = new Set(['is-active', 'is-current', 'is-open', 'is-visible', 'is-hidden', 'is-playing', 'is-done', 'is-in', 'is-on', 'is-auto', 'is-sticky']);
/* 纯动效类：不承载语义，忽略 */
const IGNORE = new Set(['reveal']);

const argv = process.argv.slice(2);
const CHECK = argv.includes('--check');
const UPDATE = argv.includes('--update');
const ALL = argv.includes('--all');

/* ── 解析：元素签名序列 + 状态类清单 ── */
function skeleton(html, pageLang) {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!doctype[^>]*>/gi, '');

  const out = [];
  const states = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?)>/g;
  let m;
  let lastSig = '';
  while ((m = re.exec(s))) {
    if (m[1] === '/') continue;
    const tag = m[2].toLowerCase();
    const attrs = m[3] || '';
    const selfClose = m[4] === '/' || VOID.has(tag);

    const idM = /\bid\s*=\s*"([^"]*)"/i.exec(attrs);
    const clM = /\bclass\s*=\s*"([^"]*)"/i.exec(attrs);
    const all = clM ? clM[1].trim().split(/\s+/).filter(Boolean) : [];
    for (const c of all) {
      if (STATE.has(c)) {
        const langM = /data-lang-set\s*=\s*"([^"]*)"/i.exec(attrs);
        states.push({ cls: c, tag, id: idM ? idM[1] : '', lang: langM ? langM[1] : '', sig: tag + (idM ? '#' + idM[1] : '') + (all.filter((x) => !STATE.has(x) && !IGNORE.has(x)).length ? '.' + all.filter((x) => !STATE.has(x) && !IGNORE.has(x)).sort().join('.') : '') });
      }
    }
    const cls = all.filter((c) => !STATE.has(c) && !IGNORE.has(c)).sort();
    const sig = tag + (idM ? '#' + idM[1] : '') + (cls.length ? '.' + cls.join('.') : '');
    out.push(sig);
    lastSig = sig;
    if (selfClose) { /* 空元素不压栈 */ }
  }
  return { list: out, states };
}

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
  const miss = new Map();
  const extra = new Map();
  for (const [op, key] of ops) {
    if (op === '-') miss.set(key, (miss.get(key) || 0) + 1);
    else if (op === '+') extra.set(key, (extra.get(key) || 0) + 1);
  }
  const byCount = (m) => [...m.entries()].map(([key, n]) => ({ key, n })).sort((x, y) => y.n - x.n || x.key.localeCompare(y.key));
  return { missing: byCount(miss), extra: byCount(extra) };
}

/* 状态类白名单：
   · is-active —— 当前语言按钮 1 处（首屏不该没人高亮）
   · is-open   —— 首条 FAQ 1 处（默认展开）
   · is-on     —— 首屏 hero 场景层 1 处（否则 JS 跑起来之前是一块空白） */
function auditStates(lang, states) {
  const bad = [];
  let active = 0;
  let open = 0;
  let on = 0;
  for (const s of states) {
    if (s.cls === 'is-active' && /lang__btn/.test(s.sig)) { active++; continue; }
    if (s.cls === 'is-open' && /faq__item/.test(s.sig)) { open++; continue; }
    if (s.cls === 'is-on' && /hero__scene/.test(s.sig)) { on++; continue; }
    bad.push(s.cls + ' @ ' + s.sig);
  }
  if (active > 1) bad.push('is-active 出现 ' + active + ' 次（应只有当前语言按钮 1 次）');
  if (open > 1) bad.push('is-open 出现 ' + open + ' 次（应只有首条 FAQ 1 次）');
  if (on > 1) bad.push('is-on 出现 ' + on + ' 次（应只有首屏 1 个场景层）');
  return bad;
}

const short = (p) => (p.length > 110 ? '…' + p.slice(-108) : p);
const sum = (arr) => arr.reduce((s, x) => s + x.n, 0);

/* ── 主流程 ── */
const data = {};
for (const [lang, file] of Object.entries(LANGS)) {
  const abs = path.join(ROOT, file);
  if (!fs.existsSync(abs)) { console.error('找不到 ' + file); process.exit(1); }
  const html = fs.readFileSync(abs, 'utf8');
  const sk = skeleton(html, lang);
  data[lang] = { file, list: sk.list, states: sk.states, bytes: Buffer.byteLength(html) };
}

const master = data.zh.list;
const report = {};
for (const lang of ['en', 'ja']) {
  const d = diff(master, data[lang].list);
  report[lang] = { missing: d.missing, extra: d.extra, total: sum(d.missing) + sum(d.extra) };
}
const stateIssues = {};
for (const lang of ['zh', 'en', 'ja']) stateIssues[lang] = auditStates(lang, data[lang].states);

if (!CHECK) {
  console.log('元素数：zh ' + master.length + ' / en ' + data.en.list.length + ' / ja ' + data.ja.list.length);
  for (const lang of ['en', 'ja']) {
    const r = report[lang];
    const cap = ALL ? 999 : 12;
    console.log('\n── ' + lang + '  vs  zh ──  差异节点 ' + r.total + ' 个');
    if (r.missing.length) {
      console.log('  缺少（母版有、' + lang + ' 没有）：');
      r.missing.slice(0, cap).forEach((x) => console.log('    - x' + x.n + '  ' + short(x.key)));
      if (r.missing.length > cap) console.log('    … 另有 ' + (r.missing.length - cap) + ' 类');
    }
    if (r.extra.length) {
      console.log('  多余（' + lang + ' 有、母版已无）：');
      r.extra.slice(0, cap).forEach((x) => console.log('    + x' + x.n + '  ' + short(x.key)));
      if (r.extra.length > cap) console.log('    … 另有 ' + (r.extra.length - cap) + ' 类');
    }
  }
  for (const lang of ['zh', 'en', 'ja']) {
    console.log('\n── ' + lang + ' 运行时状态类 ──  ' + (stateIssues[lang].length ? stateIssues[lang].length + ' 处越界' : '干净'));
    stateIssues[lang].forEach((x) => console.log('   ! ' + x));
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
      const known = new Set(((base.accepted[lang] || {}).missing || []).map((x) => x[0]));
      now.missing.filter((x) => !known.has(x.key)).slice(0, 8).forEach((x) => console.error('   新增缺失 x' + x.n + '  ' + short(x.key)));
    } else if (now.total < was.total) {
      console.log('✅ ' + lang + ' 漂移缩小：' + was.total + ' → ' + now.total + '（可跑 --update 收紧基线）');
    } else {
      console.log('✅ ' + lang + ' 结构漂移未增大（' + now.total + '）');
    }
  }

  for (const lang of ['zh', 'en', 'ja']) {
    if (stateIssues[lang].length) {
      failed = true;
      console.error('❌ ' + lang + ' 静态 HTML 里烤进了运行期状态类 ' + stateIssues[lang].length + ' 处：');
      stateIssues[lang].slice(0, 6).forEach((x) => console.error('   · ' + x));
    } else {
      console.log('✅ ' + lang + ' 无冻结的运行时状态类');
    }
  }

  if (failed) {
    console.error('\n结构差异若是有意的，确认后跑 node _tools/i18n-lock.mjs --update 更新基线。');
    process.exit(1);
  }
  console.log('\n✅ 三语结构守住在基线内，状态类干净');
  process.exit(0);
}
