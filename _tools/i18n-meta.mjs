#!/usr/bin/env node
/* i18n-meta.mjs — 页面头部元信息与 alt 的三语一致性检查
   ─────────────────────────────────────────────────────────────
   为什么需要它：`check.mjs` 管内链与 UTF-8，`i18n-text.mjs` 管页面正文，
   但 <title> / meta description / og:* / twitter:* / img[alt] 一直没人管。
   这类标签的共同点是「复制粘贴成本最低、出错最隐蔽」：搜索引擎与社交卡片
   吃的是它们，而人打开页面看到的却是另一套。实测抓到：
     · en/ja 首页 og:locale 写成 zh_CN
     · 中文隐私/条款/SLA/信任页的 twitter:description 是英文句子
     · ja 的 meta description 里混进中文词「迎接」
     · en 页 og:image:alt 是中文

   规则（任一不满足即失败）：
     1. <title> 存在、8–80 字符、不是 key 字面量
     2. meta description 存在、30–200 字符
     3. og:type/og:title/og:description/og:url/og:image/twitter:card 非空
     4. og:url == rel=canonical
     5. og:locale 与页面语言一致（zh_CN / en_US / ja_JP）
     6. og:image:alt 与 twitter:image:alt 存在且语言正确
     7. twitter:description 语言正确（中文页不得是英文句子）
     8. og:title 含品牌 SUMMON MECHA
     9. img 必须有 alt，且 alt 不能是文件名；空 alt 只允许装饰图白名单
    10. en/ja 页面的上述字段不得出现中文专用词（品牌名「召唤机甲」除外）

   用法：
     node _tools/i18n-meta.mjs           # 报告
     node _tools/i18n-meta.mjs --check   # CI：有错就 exit 1
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
/* 复用服务端的 DICT 解析器：文档页的 <title>/description 与词典 zh 必须逐字一致，
   否则「静态 HTML」与「JS 加载后的 head」是两句话 —— 这正是上一批修过的病。 */
const requireCjs = createRequire(import.meta.url);
let DOC_DICT = null;
try { DOC_DICT = requireCjs(path.join(ROOT, 'server/dochead.js')).loadDict(); } catch (e) { DOC_DICT = null; }
/* 文档页用 ?lang= 切语言，静态头信息只有中文一份，所以按 zh 校验 */
const PAGES = [
  { file: 'index.html', lang: 'zh' },
  { file: 'en/index.html', lang: 'en' },
  { file: 'ja/index.html', lang: 'ja' },
  { file: 'trust.html', lang: 'zh', doc: 'trust' },
  { file: 'privacy.html', lang: 'zh', doc: 'privacy' },
  { file: 'terms.html', lang: 'zh', doc: 'terms' },
  { file: 'sla.html', lang: 'zh', doc: 'sla' },
  /* 生成的静态法务页：头部必须是目标语言，且与词典同语言值逐字一致 */
  { file: 'en/trust.html', lang: 'en', doc: 'trust' },
  { file: 'en/privacy.html', lang: 'en', doc: 'privacy' },
  { file: 'en/terms.html', lang: 'en', doc: 'terms' },
  { file: 'en/sla.html', lang: 'en', doc: 'sla' },
  { file: 'ja/trust.html', lang: 'ja', doc: 'trust' },
  { file: 'ja/privacy.html', lang: 'ja', doc: 'privacy' },
  { file: 'ja/terms.html', lang: 'ja', doc: 'terms' },
  { file: 'ja/sla.html', lang: 'ja', doc: 'sla' },
];

const LOCALE = { zh: 'zh_CN', en: 'en_US', ja: 'ja_JP' };
const BRAND = 'SUMMON MECHA';
/* 只在中文里用、日语/英语不这么写的词（「直接」「支持」在日语里合法，故排除） */
const CN_ONLY = ['迎接', '我们', '你们', '他们', '体验', '优惠', '咨询', '关于', '现在', '已经',
  '这个', '那个', '什么', '怎么', '因为', '所以', '但是', '如果', '并且', '非常', '立即', '需要', '可以'];

const errors = [];
const warns = [];
const lines = [];
const CJK = /[\u3400-\u9FFF]/;

const unesc = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function tag(html, re) {
  const m = re.exec(html);
  return m ? unesc(m[1]).trim() : null;
}
const meta = (html, keyWord, attr = 'property') =>
  tag(html, new RegExp('<' + 'meta\\s+' + attr + '="' + keyWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s+content="([^"]*)"'));

function cjkRatio(s) {
  const chars = [...s.replace(/\s/g, '')];
  if (!chars.length) return 0;
  return chars.filter((c) => CJK.test(c)).length / chars.length;
}

function chineseLeak(label, text, allowBrand) {
  if (!text) return;
  const scan = allowBrand ? text.split(allowBrand).join(' ') : text;
  for (const w of CN_ONLY) {
    if (scan.includes(w)) errors.push(label + ' 混入中文词「' + w + '」：' + text.slice(0, 50));
  }
}

/* 词典解析失败按硬错误处理：服务端 dochead 会静默退化成中文页头，
   浏览器端 apply() 也会退回到兜底文案 —— 这种"功能悄悄消失"必须由 CI 拦住。 */
if (!DOC_DICT) {
  errors.push('server/dochead.js 无法从 assets/js/i18n.js 解析 DICT：文档页 ?lang= 变体会静默退化成中文页头');
}

for (const { file, lang, doc } of PAGES) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const local = [];

  /* 1. title */
  const title = tag(html, /<title>([\s\S]*?)<\/title>/);
  if (!title) local.push('缺 <title>');
  else {
    if (title.length < 8 || title.length > 80) local.push('<title> 长度异常（' + title.length + '）：' + title);
    if (/^[a-z][\w]*(\.[\w]+)+$/.test(title)) local.push('<title> 是 key 字面量：' + title);
  }

  /* 2. description */
  const desc = meta(html, 'description', 'name');
  if (!desc) local.push('缺 meta description');
  else if (desc.length < 30 || desc.length > 200) local.push('description 长度异常（' + desc.length + '）');

  /* 3. 必需的社交标签 */
  const need = [
    ['og:type', meta(html, 'og:type')],
    ['og:title', meta(html, 'og:title')],
    ['og:description', meta(html, 'og:description')],
    ['og:url', meta(html, 'og:url')],
    ['og:image', meta(html, 'og:image')],
    ['twitter:card', meta(html, 'twitter:card', 'name')],
  ];
  for (const [k, v] of need) if (!v) local.push('缺 ' + k);

  /* 4. og:url == canonical */
  const canonical = tag(html, /<link\s+rel="canonical"\s+href="([^"]*)"/);
  const ogUrl = meta(html, 'og:url');
  if (canonical && ogUrl && canonical !== ogUrl) local.push('og:url(' + ogUrl + ') ≠ canonical(' + canonical + ')');

  /* 5. og:locale */
  const locale = meta(html, 'og:locale');
  if (locale !== LOCALE[lang]) local.push('og:locale=' + locale + '，应为 ' + LOCALE[lang]);

  /* 6. 图片 alt */
  const ogImgAlt = meta(html, 'og:image:alt');
  const twImgAlt = meta(html, 'twitter:image:alt', 'name');
  if (!ogImgAlt) local.push('缺 og:image:alt');
  if (!twImgAlt) local.push('缺 twitter:image:alt');

  /* 7. twitter:description 语言 */
  const twDesc = meta(html, 'twitter:description', 'name');
  if (!twDesc) local.push('缺 twitter:description');
  else if (lang === 'zh' && cjkRatio(twDesc) < 0.3) local.push('twitter:description 在中文页上不是中文：' + twDesc.slice(0, 40));

  /* 8. 品牌 */
  const ogTitle = meta(html, 'og:title');
  if (ogTitle && !ogTitle.includes(BRAND)) local.push('og:title 不含品牌 ' + BRAND);

  /* 8b. 文档页：静态 head 必须与词典 zh 的 page.<name>.title/.desc 逐字一致。
     JS 加载后 apply() 会用词典覆写标题与描述，两边不一致就是"加载前后两句话"；
     服务端的 ?lang= 变体也从同一批 key 取值，这里是三方对齐的锚点。 */
  if (doc && DOC_DICT && DOC_DICT[lang]) {
    const dt = DOC_DICT[lang]['page.' + doc + '.title'];
    const dd = DOC_DICT[lang]['page.' + doc + '.desc'];
    /* key 被删也要红：服务端与浏览器端都靠它，缺了会静默回退成中文页头 */
    if (typeof dt !== 'string') local.push('词典缺 page.' + doc + '.title');
    else if (title !== dt) local.push('静态 <title> 与词典 page.' + doc + '.title 不一致');
    if (typeof dd !== 'string') local.push('词典缺 page.' + doc + '.desc');
    else if (desc !== dd) local.push('静态 description 与词典 page.' + doc + '.desc 不一致');
  }

  /* 9. img alt */  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const im of imgs) {
    const altM = /\balt="([^"]*)"/.exec(im);
    const srcM = /\bsrc="([^"]*)"/.exec(im);
    const src = srcM ? srcM[1] : '(无 src)';
    const cls = (/\bclass="([^"]*)"/.exec(im) || [, ''])[1];
    if (!altM) { local.push('img 缺 alt：' + src); continue; }
    const alt = unesc(altM[1]);
    if (/\.[a-z]{2,4}$/i.test(alt)) local.push('img alt 是文件名：' + alt);
    if (!alt.trim()) {
      const decorative = /logo-mark|logo\.svg|favicon/.test(src) || /(^|\s)(logo|deco|bg|ico)(\s|$)/.test(cls) || /aria-hidden="true"/.test(im);
      if (!decorative) local.push('空 alt 但不是装饰图（首屏/内容图必须描述）：' + src);
    }
  }

  /* 10. 语言洁净 */
  if (lang !== 'zh') {
    chineseLeak(file + ' <title>', title, BRAND);
    chineseLeak(file + ' description', desc, BRAND);
    chineseLeak(file + ' og:title', ogTitle, BRAND);
    chineseLeak(file + ' og:description', meta(html, 'og:description'), BRAND);
    chineseLeak(file + ' og:image:alt', ogImgAlt, BRAND);
    chineseLeak(file + ' twitter:image:alt', twImgAlt, BRAND);
    chineseLeak(file + ' twitter:description', twDesc, BRAND);
    for (const im of imgs) {
      const a = (/\balt="([^"]*)"/.exec(im) || [, ''])[1];
      if (a) chineseLeak(file + ' img alt', unesc(a), BRAND);
    }
  }

  /* 软提示：og:description 与 description 完全无公共片段，说明是两套说法 */
  const ogDesc = meta(html, 'og:description');
  if (desc && ogDesc) {
    const norm = (s) => s.replace(/[\s，。、,.!?！？：:；;（）()「」“”"']/g, '');
    const a = norm(desc);
    const b = norm(ogDesc);
    let shared = 0;
    for (let i = 0; i + 6 <= b.length; i++) if (a.includes(b.slice(i, i + 6))) { shared = 1; break; }
    if (!shared) warns.push(file + ' og:description 与 description 无 6 字公共片段（可能是两套说法）');
  }

  lines.push(file + '  ' + (local.length ? '❌ ' + local.length + ' 处' : '✓'));
  local.slice(0, 15).forEach((x) => lines.push('   · ' + x));
  local.forEach((x) => errors.push(file + ' | ' + x));
}

if (CHECK) {
  if (errors.length) {
    console.log(lines.join('\n'));
    console.log('\n' + '─'.repeat(50));
  }
  console.log((errors.length ? '❌' : '✓') + ' 头部元信息：' + errors.length + ' 处问题 · ' + warns.length + ' 条提示');
} else {
  console.log(lines.join('\n'));
  console.log('\n' + '─'.repeat(50));
  if (warns.length) { console.log('提示：'); warns.forEach((w) => console.log('  · ' + w)); }
  console.log(errors.length ? '❌ ' + errors.length + ' 处问题' : '✅ 头部元信息全部合规');
}

process.exit(CHECK && errors.length ? 1 : 0);
