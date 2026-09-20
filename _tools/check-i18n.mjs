/* ═══════════════════════════════════════════════════════════
   check-i18n.mjs — 三语文案字典完备性校验

   背景：i18n.js 的三语词典是三个独立对象，没有任何构建或类型检查。
   某个 key 只加了 zh 没加 en/ja 时，t() 会回退到中文 —— 英文/日文页面上
   静默漏出中文；三个都没有时更糟，页面上直接显示 key 名本身。

   本脚本做三件事：
     1. 校验 zh/en/ja 三块 key 集合完全一致
     2. 校验 HTML 里 data-i18n* 引用的每个 key 都真实存在
     3. 校验三语词典的 key 数量与解析结果，防止正则失配导致的假阴性

   用法：node _tools/check-i18n.mjs     （退出码非 0 表示有问题）
   ═══════════════════════════════════════════════════════════ */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = readFileSync(join(ROOT, 'assets/js/i18n.js'), 'utf8');

/* 提取每个语言块的 key → 值 */
function parseLang(lang) {
  /* 从 `    <lang>: {` 起，到同级 `    },` 结束 */
  const start = SRC.indexOf('\n    ' + lang + ': {');
  if (start < 0) return null;
  const body = SRC.slice(start);
  const end = body.search(/\n    \}[,]?\n/);
  if (end < 0) return null;
  const block = body.slice(0, end);
  const entries = new Map();
  /* 不能做行锚点：词典里存在「一行两个键值对」的写法
     （如 `'eco.1.name': '人形机器人', 'eco.1.en': 'Humanoid Robots',`），
     带 $ 锚点的正则要求一行恰好一对，遇到这种行会把两个 key 一起丢掉。 */
  const re = /'([^'\n]+)'[^\S\n]*:[^\S\n]*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
  let m;
  while ((m = re.exec(block))) entries.set(m[1], m[2] ?? m[3] ?? '');
  return entries;
}

const zh = parseLang('zh');
const en = parseLang('en');
const ja = parseLang('ja');

if (!zh || !en || !ja) {
  console.error('✗ 无法解析三语词典（zh/en/ja），i18n.js 结构可能已变动');
  process.exit(1);
}
if (zh.size < 100 || en.size < 100 || ja.size < 100) {
  console.error(`✗ 解析结果异常（zh=${zh.size} en=${en.size} ja=${ja.size}），疑似正则失配`);
  process.exit(1);
}

const problems = [];

/* 1. 三语 key 集合一致 */
const diff = (a, b, an, bn) => [...a.keys()].filter((k) => !b.has(k)).map((k) => `${bn} 缺 ${k}（${an} 有）`);
problems.push(...diff(zh, en, 'zh', 'en'), ...diff(zh, ja, 'zh', 'ja'));
problems.push(...diff(en, zh, 'en', 'zh'), ...diff(ja, zh, 'ja', 'zh'));

/* 2. HTML 里引用的 key 必须存在 */
const htmlFiles = readdirSync(ROOT).filter((f) => f.endsWith('.html') && !f.startsWith('_'));
const ATTRS = /data-i18n(?:-placeholder|-aria)?="([^"]+)"/g;
let refs = 0;
for (const f of htmlFiles) {
  const html = readFileSync(join(ROOT, f), 'utf8');
  for (const m of html.matchAll(ATTRS)) {
    refs++;
    if (!zh.has(m[1])) problems.push(`${f} 引用了不存在的 key：${m[1]}`);
  }
}

/* 3. 空值提示（不是错误，但通常是漏填） */
for (const [lang, dict] of [['zh', zh], ['en', en], ['ja', ja]]) {
  for (const [k, v] of dict) {
    if (!v.trim()) problems.push(`${lang} 的 ${k} 是空字符串`);
  }
}

console.log(`已检查 ${htmlFiles.length} 个 HTML / ${refs} 处 data-i18n 引用 / 词典 zh=${zh.size} en=${en.size} ja=${ja.size}`);
if (problems.length) {
  console.error('\n✗ 发现 ' + problems.length + ' 个问题：\n' + problems.map((p) => '  - ' + p).join('\n'));
  process.exit(1);
}
console.log('✓ 三语词典一致，所有 data-i18n 引用均可解析');
