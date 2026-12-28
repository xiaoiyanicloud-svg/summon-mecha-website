#!/usr/bin/env node
// 生成可独立访问的三语指南。正文、摘要、结构化数据使用同一份资料。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dochead from '../server/dochead.js';
import { rewriteRefs } from './asset-version.mjs';
import { guides } from './guide-content.mjs';
import leadFilters from '../server/lead-filters.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = 'https://www.summonmecha.com';
const locales = [
  { key: 'zh', lang: 'zh-CN', locale: 'zh_CN', dir: '', menu: '中' },
  { key: 'en', lang: 'en', locale: 'en_US', dir: 'en/', menu: 'EN' },
  { key: 'ja', lang: 'ja', locale: 'ja_JP', dir: 'ja/', menu: '日本語' }
];
const roles = Object.keys(leadFilters.PARTNER_ROLES).filter(role => role !== 'other');
const dict = dochead.loadDict();
const check = process.argv.includes('--check');
const esc = v => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const read = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
function sync(file, contents) {
  if (read(file) === contents) return;
  if (check) {
    process.exitCode = 1;
    console.error('需要更新 ' + path.relative(root, file));
  } else fs.writeFileSync(file, contents);
}
function alternates(slug, sitemap = false) {
  return [...locales, { dir: '', lang: 'x-default' }].map(({ lang, dir }) =>
    `<${sitemap ? 'xhtml:' : ''}link rel="alternate" hreflang="${lang}" href="${site}/${dir}${slug}.html" />`
  ).join(sitemap ? '\n    ' : '\n');
}

function render(slug, g, i) {
  const { key, lang, locale, dir } = locales[i];
  const d = dict[key];
  const partner = slug === 'partners';
  const base = dir ? '../' : './';
  const home = site + '/' + dir;
  const url = home + slug + '.html';
  const img = 'assets/img/' + g.image + '.webp';
  const email = partner ? '1@summonai.cn' : 'hello@summonai.cn';
  const title = g.title[i] + (g.title[i].includes('SUMMON MECHA') ? '' : ' | SUMMON MECHA');
  const cta = partner ? ['选择合作方向','Choose a partnership role','提携の種類を選ぶ'][i] : ['咨询机器人方案','Discuss your project','導入を相談する'][i];
  const example = partner ? ['合作留言示例','Example partnership inquiry','提携の相談例'][i] : ['询价示例','Sample quote request','見積もり依頼の例'][i];
  const heading = partner ? ['洽谈前准备好这些信息','What to share with us','提携のご相談にあたって'][i] : ['询价前准备好这些信息','What to include in your request','見積もりに必要な情報'][i];
  const prompts = g.brief.map(row => row[i]);
  // 邮件只带空白提纲，避免把示例中的地点、数量或时间当成客户需求。
  const subject = partner ? ['机器人项目合作','Robotics partnership inquiry','ロボット事業の提携相談'][i] : d[g.key] + ['询价',' – quote request','のお見積もり依頼'][i];
  const body = prompts.map(prompt => prompt + '\r\n').join('\r\n');
  const mail = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  const breadcrumbs = {
    '@type': 'BreadcrumbList', '@id': url + '#breadcrumb',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: d['nav.home'], item: home },
      { '@type': 'ListItem', position: 2, name: g.title[i], item: url }
    ]
  };
  const org = { '@type': 'Organization', '@id': site + '/#organization', name: 'SUMMON MECHA', url: site + '/' };
  const data = {
    '@context': 'https://schema.org',
    '@graph': [org, breadcrumbs, {
      '@type': 'WebPage', '@id': url + '#webpage', url, name: title, description: g.summary[i], inLanguage: lang,
      isPartOf: { '@id': site + '/#website' }, breadcrumb: { '@id': url + '#breadcrumb' },
      mainEntity: { '@id': url + '#article' }, dateModified: g.updated
    }, {
      '@type': 'Article', '@id': url + '#article', headline: g.title[i], description: g.summary[i], inLanguage: lang,
      author: { '@id': org['@id'] }, publisher: { '@id': org['@id'] }, image: site + '/' + img,
      mainEntityOfPage: { '@id': url + '#webpage' }, dateModified: g.updated,
      articleSection: g.sections.map(([q]) => q[i])
    }]
  };
  return `<!DOCTYPE html>
<!-- 由 _tools/gen-guides.mjs 生成，内容在 _tools/guide-content.mjs。 -->
<html lang="${lang}" data-lang="${key}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(g.summary[i])}" />
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1" />
<link rel="canonical" href="${url}" />
${alternates(slug)}
<meta property="og:type" content="article" />
<meta property="og:site_name" content="SUMMON MECHA" />
<meta property="og:url" content="${url}" />
<meta property="og:locale" content="${locale}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(g.summary[i])}" />
<meta property="og:image" content="${site}/${img}" />
<meta property="og:image:alt" content="${esc(g.alt[i])}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(g.summary[i])}" />
<meta name="twitter:image" content="${site}/${img}" />
<meta name="twitter:image:alt" content="${esc(g.alt[i])}" />
<link rel="icon" href="${base}assets/img/logo-mark.png" />
${['base','site','responsive','guide'].map(name=>`<link rel="stylesheet" href="${base}assets/css/${name}.css" />`).join('\n')}
<noscript><link rel="stylesheet" href="${base}assets/css/noscript.css" /></noscript>
<script type="application/ld+json">${JSON.stringify(data,null,2).replace(/</g,'\\u003c')}</script>
</head>
<body>
<header class="doc-bar">
  <div class="doc-bar__in">
    <a class="brand" href="./" aria-label="SUMMON MECHA">
      <img src="${base}assets/img/logo-mark.png" width="54" height="31" alt="" />
      <span class="brand__en">SUMMON MECHA</span>
    </a>
    <span class="doc-bar__spacer"></span>
    <nav class="lang" aria-label="${esc(d['doc.langAria'])}">
      ${locales.map(l=>`<a href="${base}${l.dir}${slug}.html" hreflang="${l.lang}" lang="${l.lang}" class="lang__btn${key===l.key?' is-active':''}"${key===l.key?' aria-current="page"':''}>${l.menu}</a>`).join('\n      ')}
    </nav>
  </div>
</header>
<main class="wrap guide">
  <nav class="guide-path"><a href="./">${esc(d['nav.home'])}</a> / ${esc(g.title[i])}</nav>
  <article>
    <header class="guide-hero">
      <div>
        <h1 class="h2">${esc(g.title[i])}</h1>
        <p class="lead">${esc(g.summary[i])}</p>
        <p class="guide-byline">SUMMON MECHA · ${esc(d['doc.updated'])} <time datetime="${g.updated}">${g.updated}</time></p>
      </div>
      <figure>
        <img src="${base}${img}" alt="${esc(g.alt[i])}" fetchpriority="high" />${partner ? '' : `
        <figcaption>${esc(d['sol.note'])}</figcaption>`}
      </figure>
    </header>
    <div class="guide-body">
      <div class="doc-body">
        ${partner ? `<h2>${['六种合作方向','Six ways to partner','6つの提携方法'][i]}</h2>
        <dl class="guide-roles">${roles.map(r=>`
          <div><dt>${esc(d['partner.'+r])}</dt><dd>${esc(d['partner.'+r+'.desc'])}</dd></div>`).join('')}
        </dl>
        ` : ''}${g.sections.map(([q,a],n)=>`<h2 id="q${n+1}">${esc(q[i])}</h2>
        <p>${esc(a[i])}</p>`).join('\n        ')}
      </div>
      <aside class="guide-brief">
        <h2>${heading}</h2>
        <ul>${prompts.map(prompt => `<li>${esc(prompt)}</li>`).join('')}</ul>
        <h2>${example}</h2>
        <p>${esc(g.example[i])}</p>
        <a class="btn btn--solid" href="./#${partner?'partners':'hero'}">${cta} →</a>
        <a href="${esc(mail)}">${['打开邮件模板','Open email template','メールのひな形を開く'][i]} · ${email}</a>
      </aside>
    </div>
  </article>
  <nav class="guide-links">
    <strong>${esc(d['guides.title'])}</strong>
    ${Object.entries(guides).filter(([s])=>s!==slug).map(([s,other])=>`<a href="${s}.html">${esc(d[other.key])} ↗</a>`).join('\n    ')}
  </nav>
</main>
<footer class="guide-foot"><div class="wrap">
  ${['trust','sla','privacy','terms'].map(s=>`<a href="${s}.html">${esc(d[s+'.eyebrow'])}</a>`).join('\n  ')}
</div></footer>
</body>
</html>
`;
}

const entries = [];
for (const [slug, guide] of Object.entries(guides)) {
  for (const [i, { dir }] of locales.entries()) {
    const file = path.join(root, dir, slug + '.html');
    const html = render(slug, guide, i);
    sync(file, rewriteRefs(html, file, root).html);
    entries.push(`  <url>
    <loc>${site}/${dir}${slug}.html</loc>
    <lastmod>${guide.updated}</lastmod>
    ${alternates(slug, true)}
  </url>`);
  }
}
const sitemap = path.join(root, 'sitemap.xml');
const marker = '  <!-- gen-guides -->';
const before = read(sitemap).split(marker)[0].split('</urlset>')[0].trimEnd();
sync(sitemap, before + '\n\n' + marker + '\n' + entries.join('\n') + '\n</urlset>\n');
if (!process.exitCode) console.log('✓ 三语指南与 sitemap ' + entries.length + ' 页');
