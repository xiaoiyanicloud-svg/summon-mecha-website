'use strict';
/* ═══════════════════════════════════════════════════════════
   server/dochead.js — 文档页头部的服务端本地化
   ─────────────────────────────────────────────────────────────
   背景：trust/privacy/terms/sla 只有一份中文 HTML，靠 ?lang= 在浏览器里
   用 JS 切成三语。正文能切，<title>/og:* 却一直是写死的中文 ——
   而社交平台、Slack、微信的链接预览**不执行 JS**，抓到的永远是中文。
   于是「英文版隐私政策链接」在 LinkedIn 上是一张中文卡片。

   做法：服务端在出流前按语言改写头部。文案不新造第三份，直接从
   assets/js/i18n.js 的 DICT 里取 page.<name>.title / page.<name>.desc
   （与浏览器端 apply() 用的是同一批 key，改一处两边同时生效）。
   DICT 解析失败时原样返回，绝不因为一个文案问题把页面变成 500。
   ═══════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const I18N_FILE = path.resolve(__dirname, '..', 'assets', 'js', 'i18n.js');
const LOCALE = { zh: 'zh_CN', en: 'en_US', ja: 'ja_JP' };
const HTML_LANG = { zh: 'zh-CN', en: 'en', ja: 'ja' };
const SITE = 'https://www.summonmecha.com';

/* 每种语言只有一个规范地址：静态 /en/、/ja/ 路径。
   ?lang= 是历史分享链接，可以继续 200，但**不能自称 canonical** ——
   否则 /trust.html?lang=en 与 /en/trust.html 各自声明自己是正本，
   搜索引擎两份都收、社交卡片两份都存。这里把头部声明统一指向静态页。 */
function canonicalOf(page, lang) {
  return lang === 'zh' ? SITE + '/' + page + '.html' : SITE + '/' + lang + '/' + page + '.html';
}

let cache = { mtimeMs: 0, size: 0, dict: null };
let lastWarn = 0;

/* i18n.js 的版本签名：标题/描述变了，但 HTML 的 mtime/size 没变时，
   ETag 与 htmlCache 也必须失效。content 用 mtime+size 而不是 hash，
   避免每个 HTML 请求都读 60KB 词典；发布时 mtime 会变。 */
function signature() {
  try {
    const st = fs.statSync(I18N_FILE);
    return st.mtimeMs.toString(36) + '-' + st.size.toString(36);
  } catch (e) {
    return '0-0';
  }
}

/* 从 i18n.js 里抠 DICT 字面量：找 `var DICT = {` 后做括号配平（跳过字符串里的括号），
   再把这段当成表达式求值。与 _tools/i18n-text.mjs 用的是同一套办法。 */
function parseDict(src) {
  const at = src.indexOf('DICT = {');
  if (at < 0) return null;
  const start = src.indexOf('{', at);
  let depth = 0;
  let inStr = null;
  let end = -1;
  for (let p = start; p < src.length; p++) {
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
  if (end < 0) return null;
  /* 用 vm 求值一个纯对象字面量：不给 require/process，超时 2s */
  return vm.runInNewContext('(' + src.slice(start, end) + ')', Object.create(null), { timeout: 2000 });
}

function loadDict() {
  try {
    const st = fs.statSync(I18N_FILE);
    if (cache.dict && cache.mtimeMs === st.mtimeMs && cache.size === st.size) return cache.dict;
    const dict = parseDict(fs.readFileSync(I18N_FILE, 'utf8'));
    if (!dict || !dict.zh || !dict.en || !dict.ja) throw new Error('DICT 结构不符');
    cache = { mtimeMs: st.mtimeMs, size: st.size, dict };
    return dict;
  } catch (e) {
    /* 词典坏了不能每来一个请求刷一行日志把磁盘写满 */
    const now = Date.now();
    if (now - lastWarn > 60000) {
      lastWarn = now;
      console.error('[dochead] 读取 i18n 词典失败，头部保持原文：', e.message);
    }
    cache = { mtimeMs: 0, dict: null };
    return null;
  }
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function replaceContent(html, re, value, log) {
  if (!re.test(html)) return html;
  return html.replace(re, (m) => {
    log.push(m.slice(0, 40));
    return m.replace(/content="[^"]*"/, 'content="' + esc(value) + '"');
  });
}

/**
 * 把文档页头部改成指定语言。
 * @param {string} html 原始 HTML
 * @param {string} page 页面名（trust/privacy/terms/sla）
 * @param {'zh'|'en'|'ja'} lang 目标语言
 * @returns {{html: string, changed: number}}
 */
function localize(html, page, lang) {
  if (!page || !lang || lang === 'zh') return { html, changed: 0 };
  const dict = loadDict();
  if (!dict) return { html, changed: 0 };
  const d = dict[lang];
  if (!d) return { html, changed: 0 };
  const title = d['page.' + page + '.title'];
  const desc = d['page.' + page + '.desc'];
  if (typeof title !== 'string' || typeof desc !== 'string') return { html, changed: 0 };

  const log = [];
  let out = html;

  /* <title> */
  if (/<title>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + esc(title) + '</title>');
    log.push('title');
  }

  out = replaceContent(out, /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, desc, log);
  out = replaceContent(out, /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, title, log);
  out = replaceContent(out, /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, desc, log);
  out = replaceContent(out, /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, title, log);
  out = replaceContent(out, /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, desc, log);
  out = replaceContent(out, /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i, title, log);
  out = replaceContent(out, /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/i, title, log);

  /* og:locale / og:url（分享出去的地址要带语言声明） */
  if (/<meta\s+property="og:locale"\s+content="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(/(<meta\s+property="og:locale"\s+content=")[^"]*(")/i, '$1' + LOCALE[lang] + '$2');
    log.push('og:locale');
  }
  /* alternate 应当变成"其余两种语言"，否则英文卡片会声明自己是 zh 的变体 */
  {
    const others = ['zh', 'en', 'ja'].filter((x) => x !== lang).map((x) => LOCALE[x]);
    let i = 0;
    out = out.replace(/(<meta\s+property="og:locale:alternate"\s+content=")[^"]*(")/gi, (m, a, b) => {
      const v = others[Math.min(i, others.length - 1)];
      i++;
      return a + v + b;
    });
  }
  /* canonical / og:url：指向静态语言页，而不是给当前地址加 ?lang=。
     加参数会让同一份内容产生第二个"正本"，与 sitemap / hreflang 声明打架。 */
  const canonical = canonicalOf(page, lang);
  out = out.replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/i, (m, a, b) => {
    log.push('canonical');
    return a + canonical + b;
  });
  out = out.replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/i, (m, a, b) => {
    log.push('og:url');
    return a + canonical + b;
  });

  /* <html lang>：与正文实际语言对齐 */
  out = out.replace(/(<html\b[^>]*\blang=")[^"]*(")/i, '$1' + HTML_LANG[lang] + '$2');

  return { html: out, changed: log.length };
}

function pcMetadata(state, lang, route, title, view, index) {
  const { escape, locales, base } = require('./pc-public');
  if (!view.index) return '<meta name="robots" content="noindex,nofollow">';
  const url = state.origin + base(lang) + route;
  const schema = { '@context': 'https://schema.org', '@type': view.type, name: title, url, description: view.description };
  if (view.specs?.length) schema.additionalProperty = view.specs.map(s => ({ '@type': 'PropertyValue', name: s.label, value: s.value }));
  if (view.version) schema.additionalProperty = [...(schema.additionalProperty || []),
    { '@type': 'PropertyValue', name: 'Version', value: String(view.version) }];
  const json = JSON.stringify(schema).replace(/</g, '\\u003c');
  return '<meta name="robots" content="' + (index ? 'index,follow' : 'noindex,follow') + '">'
    + '<meta name="description" content="' + escape(view.description.slice(0, 240)) + '">'
    + '<link rel="canonical" href="' + escape(url) + '">'
    + [...locales, 'x-default'].map(code => '<link rel="alternate" hreflang="' + (code === 'zh' ? 'zh-CN' : code)
      + '" href="' + escape(state.origin + base(code === 'x-default' ? 'zh' : code) + route) + '">').join('')
    + '<meta property="og:title" content="' + escape(title) + '"><meta property="og:url" content="' + escape(url) + '">'
    + '<meta property="og:description" content="' + escape(view.description.slice(0, 240)) + '">'
    + '<meta property="og:type" content="website"><meta name="pc-revision" content="' + state.revision + '">'
    + '<script type="application/ld+json">' + json + '</script>';
}

module.exports = { pcMetadata, localize, loadDict, signature };
