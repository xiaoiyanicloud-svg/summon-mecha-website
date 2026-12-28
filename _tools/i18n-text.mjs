#!/usr/bin/env node
/* i18n-text.mjs — 文案一致性检查：静态 HTML 里写死的文本 vs i18n.js 词典
   ─────────────────────────────────────────────────────────────
   站点有两处文本来源：
     · en/ ja/ 的静态 HTML（首屏、爬虫、禁 JS 时看到的就是它）
     · assets/js/i18n.js 的 DICT（切语言时 apply() 用它整体覆写）
   两边一旦不一致，同一个页面"加载前"和"加载后"就是两句话，而没人会发现。

   本工具做四件事：
     1. 词典完整性：三语 key 集合是否一致、有没有空值、有没有重复 key
     2. 静态文本 vs 词典：逐元素比对，列出不一致
     3. 结构性隐患：带 data-i18n 的元素里还有子元素（apply() 用 textContent 覆写，子元素会被抹掉）
     4. 死键：词典里定义了但全站没人引用的 key

   用法：
     node _tools/i18n-text.mjs           # 报告
     node _tools/i18n-text.mjs --fix     # 用词典覆写静态文本（只改纯文本元素）
     node _tools/i18n-text.mjs --check   # CI：有不一致就 exit 1
*/
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* 中文文档页只有一份源 HTML，en/ ja/ 下的同页由 _tools/gen-doc-lang.mjs 生成，
   生成时就直接用了词典值，所以它们的静态文本应当与对应语言的词典完全一致 */
const PAGES = [
  { file: 'index.html', lang: 'zh' },
  { file: 'en/index.html', lang: 'en' },
  { file: 'ja/index.html', lang: 'ja' },
  { file: 'privacy.html', lang: 'zh' },
  { file: 'terms.html', lang: 'zh' },
  { file: 'sla.html', lang: 'zh' },
  { file: 'trust.html', lang: 'zh' },
  { file: 'en/privacy.html', lang: 'en' },
  { file: 'en/terms.html', lang: 'en' },
  { file: 'en/sla.html', lang: 'en' },
  { file: 'en/trust.html', lang: 'en' },
  { file: 'ja/privacy.html', lang: 'ja' },
  { file: 'ja/terms.html', lang: 'ja' },
  { file: 'ja/sla.html', lang: 'ja' },
  { file: 'ja/trust.html', lang: 'ja' },
];
const argv = process.argv.slice(2);
const FIX = argv.includes('--fix');
const CHECK = argv.includes('--check');
const PROPOSAL = argv.indexOf('--proposal') >= 0 ? (argv[argv.indexOf('--proposal') + 1] || '_tools/pending-copy.zh.json') : '';

/* ── 1. 从 i18n.js 里抠出 DICT 字面量 ── */
function loadDict() {
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
  const at = src.indexOf('var DICT = {');
  if (at < 0) throw new Error('找不到 var DICT = {');
  let i = src.indexOf('{', at);
  let depth = 0;
  let end = -1;
  let inStr = null;
  for (let p = i; p < src.length; p++) {
    const c = src[p];
    if (inStr) {
      if (c === '\\') { p++; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = p + 1; break; } }
  }
  const literal = src.slice(i, end);
  return vm.runInNewContext('(' + literal + ')', Object.create(null), { timeout: 2000 });
}

/* 重复 key 检测（对象字面量重复键会被静默覆盖，这里扫原文） */
function findDuplicateKeys() {
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
  const dups = [];
  for (const lang of ['zh', 'en', 'ja']) {
    const block = src.split(new RegExp('\\b' + lang + ':\\s*\\{'))[1];
    if (!block) continue;
    const body = block.slice(0, block.indexOf('\n    }'));
    const keys = [...body.matchAll(/^\s*'([^']+)'\s*:/gm)].map((m) => m[1]);
    const seen = new Set();
    keys.forEach((k) => { if (seen.has(k)) dups.push(lang + '.' + k); else seen.add(k); });
  }
  return dups;
}

const DICT = loadDict();
const LANGS = ['zh', 'en', 'ja'];

const decode = (s) => s
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&hellip;/g, '…');
const norm = (s) => decode(String(s)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* 死键：要扫全站的引用（HTML 的 data-i18n*、JS 里的 t('key')、DICT 之外的字符串），
   但必须排除词典自身的定义处，否则每个 key 都"被引用"。
   做法：把 i18n.js 里 DICT = {...} 那一段抠掉，剩下的全文里搜 'key'。 */
function referencedKeys() {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      // dist 内也有一份词典，不能把构建产物里的键定义当成实际引用。
      if (e.name === '.git' || e.name === 'node_modules' || e.name === '.shots' || e.name === 'dist' || e.name.startsWith('_')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js|mjs)$/.test(e.name) && !p.includes('_tools')) files.push(p);
    }
  };
  walk(ROOT);
  let blob = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const i18n = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
  const at = i18n.indexOf('var DICT = {');
  const endAt = i18n.indexOf('\n  };', at);
  if (at >= 0 && endAt > at) blob = blob.replace(i18n.slice(at, endAt + 5), '');
  return { blob, count: files.length };
}
const { blob } = referencedKeys();
const isReferenced = (k) => {
  const example = /^partner\.([a-z]+)\.example$/.exec(k);
  if (example && blob.includes("'partner.' + role + '.example'") && blob.includes('data-open-partner="' + example[1] + '"')) return true;
  return blob.includes("'" + k + "'") || blob.includes('"' + k + '"');
};

/* ── 2. 抽静态页里的 [data-i18n] 元素 ── */
function extract(html) {
  const out = [];
  const re = /<([a-zA-Z][\w-]*)([^>]*?)\bdata-i18n="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(html))) {
    const inner = m[5];
    out.push({
      tag: m[1], key: m[3], inner,
      hasChild: /<[a-zA-Z]/.test(inner),
      text: norm(inner),
      index: m.index,
      full: m[0],
    });
  }
  const attrs = [];
  for (const [attr, real] of [['data-i18n-placeholder', 'placeholder'], ['data-i18n-aria', 'aria-label']]) {
    const re2 = new RegExp('<[a-zA-Z][\\w-]*[^>]*\\b' + attr + '="([^"]+)"[^>]*>', 'g');
    let mm;
    while ((mm = re2.exec(html))) {
      /* 注意不能用 \b：data-i18n-placeholder 里 "-placeholder" 也满足 \bplaceholder，
         会把 key 当成占位符的值。要求前面是空白或标签开头 */
      const vm = new RegExp('(?:^|[\\s])' + real + '="([^"]*)"').exec(mm[0]);
      attrs.push({ attr, key: mm[1], tag: mm[0], value: vm ? vm[1] : null });
    }
  }
  return { textNodes: out, attrs };
}

const issues = [];
const report = [];

/* 词典层 */
const keySets = LANGS.map((l) => new Set(Object.keys(DICT[l] || {})));
const allKeys = new Set([...keySets[0], ...keySets[1], ...keySets[2]]);
const asym = [...allKeys].filter((k) => !LANGS.every((l) => DICT[l] && k in DICT[l]));
const empty = [];
for (const l of LANGS) for (const [k, v] of Object.entries(DICT[l] || {})) if (!String(v || '').trim()) empty.push(l + '.' + k);
const dups = findDuplicateKeys();

report.push('词典：zh ' + keySets[0].size + ' / en ' + keySets[1].size + ' / ja ' + keySets[2].size + ' 条，并集 ' + allKeys.size);
if (asym.length) { issues.push(asym.length + ' 个 key 三语不齐：' + asym.slice(0, 8).join(', ')); }
if (empty.length) issues.push(empty.length + ' 个空值：' + empty.slice(0, 8).join(', '));
if (dups.length) issues.push(dups.length + ' 个重复 key：' + dups.slice(0, 8).join(', '));

/* 页面层 */
const used = new Set();
let mismatch = 0;
let childWarn = 0;

for (const { file, lang } of PAGES) {
  let html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const { textNodes, attrs } = extract(html);
  const dict = DICT[lang] || {};
  const local = [];

  for (const n of textNodes) {
    used.add(n.key);
    if (!(n.key in dict)) { local.push('缺 key: ' + n.key); continue; }
    if (n.hasChild) { childWarn++; local.push('含子元素（apply 会抹掉）: ' + n.key); continue; }
    const want = norm(dict[n.key]);
    if (n.text !== want) {
      mismatch++;
      local.push('不一致: ' + n.key + '\n        页面: ' + n.text.slice(0, 60) + '\n        词典: ' + want.slice(0, 60));
    }
  }
  for (const a of attrs) {
    used.add(a.key);
    if (!(a.key in dict)) { local.push('缺 key: ' + a.key + '（' + a.attr + '）'); continue; }
    const want = norm(dict[a.key]);
    if (a.value === null) { mismatch++; local.push('属性缺失: ' + a.key + '（该标签没有 ' + a.attr.split('-').pop() + ' 属性）'); continue; }
    if (norm(a.value) !== want) { mismatch++; local.push('属性未同步: ' + a.key + '（' + a.attr + '）\n        页面: ' + a.value.slice(0, 50) + '\n        词典: ' + want.slice(0, 50)); }
  }

  report.push('\n' + file + '  元素 ' + textNodes.length + ' 个，问题 ' + local.length + ' 处');
  local.slice(0, 12).forEach((x) => report.push('  · ' + x));
  if (local.length > 12) report.push('  … 另有 ' + (local.length - 12) + ' 处');
  if (local.length) issues.push(file + ' ' + local.length + ' 处文案问题');
}

/* 死键 */
const dead = [...allKeys].filter((k) => !isReferenced(k));
if (dead.length) report.push('\n词典里定义但全站没引用：' + dead.length + ' 条（' + dead.slice(0, 10).join(', ') + '）');

/* JS 里 t('key') 用到的 key 是否真的存在。
   t() 对未知 key 原样返回 key 字符串，所以 `page.x.title` 这类拼写错误
   不会报错，会把界面文案变成一行 "page.x.title"。 */
{
  const jsDir = path.join(ROOT, 'assets/js');
  const missing = [];
  for (const f of fs.readdirSync(jsDir).filter((x) => x.endsWith('.js'))) {
    let src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    src = src.replace(/\/\*[\s\S]*?\*\//g, ' ');          /* 去掉块注释（含注释里的示例 key） */
    src = src.replace(/(^|[^:])\/\/[^\n]*/g, '$1');       /* 去掉行注释，别误伤 https:// */
    for (const m of src.matchAll(/\bt\(\s*['"]([a-zA-Z][\w.]*)['"]\s*[,)]/g)) {
      if (!allKeys.has(m[1])) missing.push(f + ' → ' + m[1]);
    }
  }
  if (missing.length) {
    report.push('\nJS 引用了词典里不存在的 key：' + missing.length + ' 处');
    missing.slice(0, 10).forEach((x) => report.push('  · ' + x));
    issues.push(missing.length + ' 处 JS 文案 key 不存在');
  }
}

if (CHECK) {
  /* CI 模式：失败时把明细打出来，成功时至少留一行证据（静默的绿灯等于没检查） */
  if (issues.length) {
    console.log(report.join('\n'));
    console.log('\n' + '─'.repeat(50));
    console.log('❌ ' + issues.length + ' 类问题');
    issues.forEach((x) => console.log('   · ' + x));
  }
  console.log((issues.length ? '❌' : '✓') + ' 文案一致性：不一致 ' + mismatch + ' 处 · 死键 ' + dead.length + ' 条（死键只提示，不阻断）');
} else {
  console.log(report.join('\n'));
  console.log('\n' + '─'.repeat(50));
  if (issues.length) {
    console.log('❌ ' + issues.length + ' 类问题');
    issues.forEach((x) => console.log('   · ' + x));
  } else {
    console.log('✅ 文案与词典完全一致');
  }
  console.log('统计：静态文本不一致 ' + mismatch + ' 处 · 含子元素 ' + childWarn + ' 处 · 死键 ' + dead.length + ' 条');
}

/* ── 3. --proposal：把"页面比词典新"的条目导成清单，供人工决定是否上线 ── */
if (PROPOSAL) {
  const items = [];
  for (const { file, lang } of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const { textNodes } = extract(html);
    const dict = DICT[lang] || {};
    for (const n of textNodes) {
      if (n.hasChild || !(n.key in dict)) continue;
      if (n.text === norm(dict[n.key])) continue;
      items.push({ file, lang, key: n.key, onPage: n.text, inDict: norm(dict[n.key]) });
    }
  }
  const out = path.isAbsolute(PROPOSAL) ? PROPOSAL : path.join(ROOT, PROPOSAL);
  fs.writeFileSync(out, JSON.stringify({
    note: '静态页面里的文案与 i18n 词典不一致的条目。页面侧通常是较新的一版（如合规表述修订），' +
          '但运行时词典会覆盖页面，所以这些版本从未真正显示。要上线请：三语翻译 → 同时改词典与静态页。',
    generatedAt: new Date().toISOString(),
    count: items.length,
    items,
  }, null, 2) + '\n', 'utf8');
  console.log('提案已写入 ' + path.relative(ROOT, out) + '（' + items.length + ' 条）');
  process.exit(0);
}

/* ── 4. --fix：用词典覆写静态文本 ── */
if (FIX) {
  let changed = 0;
  for (const { file, lang } of PAGES) {
    const abs = path.join(ROOT, file);
    let html = fs.readFileSync(abs, 'utf8');
    const dict = DICT[lang] || {};
    html = html.replace(/<([a-zA-Z][\w-]*)([^>]*?)\bdata-i18n="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, pre, key, post, inner) => {
      if (/<[a-zA-Z]/.test(inner)) return m;          /* 含子元素的跳过，人工处理 */
      if (!(key in dict)) return m;
      const want = esc(String(dict[key]));
      if (norm(inner) === norm(dict[key])) return m;
      changed++;
      return '<' + tag + pre + 'data-i18n="' + key + '"' + post + '>' + want + '</' + tag + '>';
    });
    if (changed) fs.writeFileSync(abs, html, 'utf8');
    console.log(file + ' 文本覆写 ' + changed + ' 处');
    changed = 0;

    /* 属性：placeholder / aria-label 按词典同步 */
    let attrChanged = 0;
    html = fs.readFileSync(abs, 'utf8');
    html = html.replace(/<([a-zA-Z][\w-]*)([^>]*)>/g, (tag) => {
      let out = tag;
      for (const [attr, dictAttr] of [['data-i18n-placeholder', 'placeholder'], ['data-i18n-aria', 'aria-label']]) {
        const km = new RegExp('\\b' + attr + '="([^"]+)"').exec(out);
        if (!km) continue;
        const key = km[1];
        const v = dict[key];
        if (typeof v !== 'string') continue;
        /* 同样不能用 \b，否则会命中 data-i18n-placeholder 自身 */
        const cur = new RegExp('(?:^|[\\s])' + dictAttr + '="([^"]*)"').exec(out);
        if (!cur) continue;
        if (cur[1] === v) continue;
        attrChanged++;
        out = out.replace(new RegExp('(^|[\\s])' + dictAttr + '="[^"]*"'), (m0, p1) => p1 + dictAttr + '="' + v.replace(/"/g, '&quot;') + '"');
      }
      return out;
    });
    if (attrChanged) fs.writeFileSync(abs, html, 'utf8');
    console.log(file + ' 属性同步 ' + attrChanged + ' 处');
  }
}

process.exit(CHECK && issues.length ? 1 : 0);
