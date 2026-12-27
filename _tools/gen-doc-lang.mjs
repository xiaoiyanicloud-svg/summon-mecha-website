#!/usr/bin/env node
/* gen-doc-lang.mjs — 由中文源页 + 词典生成 /en/、/ja/ 的法务页
   ─────────────────────────────────────────────────────────────
   为什么不再用 ?lang= 顶上：
   trust/privacy/terms/sla 长期只有一份中文 HTML，靠 JS 按 ?lang= 换正文。
   服务端已经能把头部本地化（server/dochead.js），但 rel=canonical 始终指向中文页，
   英文/日文版本在搜索引擎眼里只是"中文页的一个翻译视图"，不会单独被收录。
   法务页恰恰是 B 端尽调最先去查的东西，进不了索引等于不存在。

   做法：以中文页为唯一源，生成 en/<page>.html 与 ja/<page>.html。
   文案一律取自 assets/js/i18n.js 的 DICT，不新造第三份。

   用法：
     node _tools/gen-doc-lang.mjs            # 生成/更新 8 个文件
     node _tools/gen-doc-lang.mjs --check    # CI：重新生成后与磁盘比对，不一致即 exit 1
*/
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const DOCS = ['trust', 'privacy', 'terms', 'sla'];
const LANGS = ['en', 'ja'];
const SITE = 'https://www.summonmecha.com';
const LOCALE = { zh: 'zh_CN', en: 'en_US', ja: 'ja_JP' };
const HTML_LANG = { zh: 'zh-CN', en: 'en', ja: 'ja' };
const HOME = { zh: '首页', en: 'Home', ja: 'ホーム' };

/* ── 词典 ── */
function loadDict() {
  const src = fs.readFileSync(path.join(ROOT, 'assets/js/i18n.js'), 'utf8');
  const at = src.indexOf('DICT = {');
  const start = src.indexOf('{', at);
  let depth = 0, inStr = null, end = -1;
  for (let p = start; p < src.length; p++) {
    const c = src[p];
    if (inStr) { if (c === '\\') { p++; continue; } if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) { end = p + 1; break; } }
  }
  return vm.runInNewContext('(' + src.slice(start, end) + ')', Object.create(null), { timeout: 2000 });
}

const DICT = loadDict();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/* 把整个 ld+json 块解析出来改，避免用字符串替换把一个合法 JSON 改坏 */
function localizeJsonLd(block, lang, page, title, desc, url, shortName) {
  let data;
  try { data = JSON.parse(block); } catch (e) { return null; }
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const t = node['@type'];
    if (t === 'WebPage' || (Array.isArray(t) && t.includes('WebPage'))) {
      node.url = url;
      if (node['@id']) node['@id'] = url + '#webpage';
      node.name = title;
      node.description = desc;
      node.inLanguage = HTML_LANG[lang];
    }
    if (t === 'BreadcrumbList' && Array.isArray(node.itemListElement)) {
      const items = node.itemListElement;
      if (items[0]) {
        items[0].name = HOME[lang];
        items[0].item = SITE + '/' + lang + '/';
      }
      if (items[items.length - 1]) {
        items[items.length - 1].name = shortName || title;
        items[items.length - 1].item = url;
      }
    }
    Object.keys(node).forEach((k) => { if (k !== '@type') walk(node[k]); });
  };
  walk(data);
  return JSON.stringify(data, null, 2);
}

function build(page, lang) {
  const src = fs.readFileSync(path.join(ROOT, page + '.html'), 'utf8');
  const d = DICT[lang];
  if (!d) throw new Error('词典缺语言 ' + lang);
  const title = d['page.' + page + '.title'];
  const desc = d['page.' + page + '.desc'];
  if (typeof title !== 'string' || typeof desc !== 'string') throw new Error('词典缺 page.' + page + '.title/desc');

  const url = SITE + '/' + lang + '/' + page + '.html';
  let out = src;

  /* 0. meta keywords 是中文关键词（"机器人租赁""人形机器人"），挂在英文/日文页上只会稀释主题。
     主流引擎早已忽略 keywords，编一套翻译过的关键词并不比没有更有用，直接摘掉。 */
  out = out.replace(/[ \t]*<meta\s+name="keywords"[^>]*>\r?\n?/i, '');

  /* 1. <html>：锁语言，否则中文地区访客打开 /en/ 页会被地域判定切成中文 */
  out = out.replace(/<html\b[^>]*>/i, '<html lang="' + HTML_LANG[lang] + '" data-lang="' + lang +
    '" data-lang-fixed="' + lang + '" data-page="' + page + '">');

  /* 2. 生成标记：告诉后来人这个文件不要手改 */
  out = out.replace(/^<!DOCTYPE html>/i, '<!DOCTYPE html>\n<!-- 由 _tools/gen-doc-lang.mjs 从 ' + page + '.html 生成（' + lang + '），请勿手改 -->');

  /* 3. 头部文案 */
  out = out.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + esc(title) + '</title>');
  out = out.replace(/(<meta\s+name="author"\s+content=")[^"]*(")/i, '$1SUMMON MECHA$2');
  out = out.replace(/(<meta\s+property="og:site_name"\s+content=")[^"]*(")/i, '$1SUMMON MECHA$2');
  out = out.replace(/(<meta\s+name="description"\s+content=")[^"]*(")/i, '$1' + esc(desc) + '$2');
  out = out.replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/i, '$1' + esc(title) + '$2');
  out = out.replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/i, '$1' + esc(desc) + '$2');
  out = out.replace(/(<meta\s+property="og:image:alt"\s+content=")[^"]*(")/i, '$1' + esc(title) + '$2');
  out = out.replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/i, '$1' + esc(title) + '$2');
  out = out.replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/i, '$1' + esc(desc) + '$2');
  out = out.replace(/(<meta\s+name="twitter:image:alt"\s+content=")[^"]*(")/i, '$1' + esc(title) + '$2');

  /* 3b. 返回首页的规范内链指向对应语言根目录（/en/、/ja/），避免权重分散到 index.html */
  out = out.replace(/href="(?:index\.html|\/)"/g, 'href="/' + lang + '/"');
  out = out.replace(/href="(?:index\.html|\/)#([^"]+)"/g, 'href="/' + lang + '/#$1"');

  /* 4. URL / locale / hreflang */
  out = out.replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/i, '$1' + url + '$2');
  out = out.replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/i, '$1' + url + '$2');
  out = out.replace(/(<meta\s+property="og:locale"\s+content=")[^"]*(")/i, '$1' + LOCALE[lang] + '$2');
  {
    const others = ['zh', 'en', 'ja'].filter((x) => x !== lang).map((x) => LOCALE[x]);
    let i = 0;
    out = out.replace(/(<meta\s+property="og:locale:alternate"\s+content=")[^"]*(")/gi, (m, a, b) => a + others[Math.min(i++, others.length - 1)] + b);
  }
  {
    const map = { 'zh-CN': SITE + '/' + page + '.html', en: SITE + '/en/' + page + '.html', ja: SITE + '/ja/' + page + '.html' };
    map['x-default'] = map['zh-CN'];
    out = out.replace(/(<link\s+rel="alternate"\s+hreflang=")([^"]+)("\s+href=")[^"]*(")/gi, (m, a, hl, b) => {
      const v = map[hl];
      return v ? a + hl + b + v + '"' : m;
    });
  }

  /* 5. JSON-LD 两块都本地化 */
  const shortName = d[page + '.eyebrow'] || title;
  out = out.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/gi, (m, open, body, close) => {
    const next = localizeJsonLd(body, lang, page, title, desc, url, shortName);
    return next ? open + next + close : m;
  });

  /* 6. 正文：data-i18n 文本、placeholder、aria-label */
  out = out.replace(/<([a-zA-Z][\w-]*)([^>]*?)\bdata-i18n="([^"]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, pre, key, post, inner) => {
    if (/<[a-zA-Z]/.test(inner)) return m;             /* 含子元素的跳过（本项目文档页为 0） */
    const v = d[key];
    if (typeof v !== 'string') return m;
    return '<' + tag + pre + 'data-i18n="' + key + '"' + post + '>' + esc(v) + '</' + tag + '>';
  });
  out = out.replace(/<([a-zA-Z][\w-]*)([^>]*)>/g, (tag) => {
    let t = tag;
    for (const [attr, real] of [['data-i18n-placeholder', 'placeholder'], ['data-i18n-aria', 'aria-label']]) {
      const km = new RegExp('\\b' + attr + '="([^"]+)"').exec(t);
      if (!km) continue;
      const v = d[km[1]];
      if (typeof v !== 'string') continue;
      const cur = new RegExp('(^|[\\s])' + real + '="([^"]*)"');
      if (!cur.test(t)) continue;
      t = t.replace(new RegExp('(^|[\\s])' + real + '="[^"]*"'), (m0, p1) => p1 + real + '="' + esc(v) + '"');
    }
    return t;
  });

  /* 7. 语言按钮 → 指向静态变体的链接
     本站已有 /en/ /ja/ 真实路径，语言切换不该再"原地换字"：按钮改成 <a href>，
     i18n.js 的 bind() 对 http(s) 下的 <a> 只写偏好、不拦跳转，于是点击是一次真实导航，
     地址栏、可分享性、爬虫看到的内容三者一致；file:// 打开时脚本仍会拦截并原地切换。 */
  const hrefOf = (t) => (t === 'zh' ? '../' + page + '.html' : t === lang ? page + '.html' : '../' + t + '/' + page + '.html');
  /* 源页现在本身就是 <a>，这里同时吃 <button> 与 <a>：统一重算 href 与选中态，
     保证"源页改了写法、生成页也不会跟着错"。 */
  out = out.replace(/<(button|a)([^>]*?)class="lang__btn([^"]*)"([^>]*)>([\s\S]*?)<\/(?:button|a)>/g,
    (m, tag, pre, cls, post, text) => {
      const set = /data-lang-set="([^"]+)"/.exec(m);
      const t = set ? set[1] : '';
      const on = t === lang;
      const head = (pre + post)
        .replace(/type="button"/g, '')
        .replace(/aria-pressed="[^"]*"/g, '')
        .replace(/aria-current="[^"]*"/g, '')
        .replace(/\shref="[^"]*"/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const wantCls = ('lang__btn' + (on ? ' is-active' : '') + ' ' + cls.replace(/\s*is-active\s*/, ' '))
        .replace(/\s+/g, ' ').trim();
      return '<a' + (head ? ' ' + head : '') + ' class="' + wantCls + '" href="' + hrefOf(t) + '"'
        + (on ? ' aria-current="page"' : '') + '>' + text + '</a>';
    });

  return out;
}

/* ── 写盘 / 校验 ── */
let fail = 0;
for (const lang of LANGS) {
  fs.mkdirSync(path.join(ROOT, lang), { recursive: true });
  for (const page of DOCS) {
    const file = path.join(ROOT, lang, page + '.html');
    const next = build(page, lang);
    const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    /* Windows 上 core.autocrlf=true 时，git 检出会把 LF 变成 CRLF；
       仓库里存的是 LF，比对前先归一，否则换台机器 --check 就误报"过期"。 */
    const same = prev.replace(/\r\n/g, '\n') === next;
    if (same) { if (!CHECK) console.log('  同  ' + lang + '/' + page + '.html'); continue; }
    if (CHECK) { console.log('  差  ' + lang + '/' + page + '.html（生成结果与磁盘不一致）'); fail++; continue; }
    fs.writeFileSync(file, next, 'utf8');
    console.log('  写  ' + lang + '/' + page + '.html  ' + next.length + ' 字节');
  }
}

if (CHECK) {
  console.log((fail ? '❌' : '✓') + ' 法务页生成结果：' + (fail ? fail + ' 个文件过期' : '8 个文件与源一致'));
  process.exit(fail ? 1 : 0);
}
console.log('完成：' + DOCS.length + ' 页 × ' + LANGS.length + ' 语言');
