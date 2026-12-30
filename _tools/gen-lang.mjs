/**
 * _tools/gen-lang.mjs — 生成路径版静态语言页 /en/index.html 与 /ja/index.html
 *
 * 原理：用真实 Chrome（CDP）加载 http://localhost:8788/?lang=xx，等 i18n.js
 * 把全部 data-i18n 文案应用完之后，序列化 document.documentElement.outerHTML
 * 存盘。浏览器渲染结果 = Google 渲染结果，翻译永不与 i18n 词典漂移。
 *
 * 存盘后做五件确定性后处理：
 *   1. <html> 写入 data-lang-fixed="xx"（i18n.js detect() 尊重此锁）
 *   2. 子目录脚本和样式指向 ../assets/，其余资源统一从 /assets/ 读取
 *   3. canonical / hreflang / og:url 指向路径版 URL
 *   4. 剥离 FAQPage / ItemList JSON-LD（内容是中文，与页面语言不一致会被判不匹配）
 *   5. 落盘前校验：必须有 lang 属性、绝对路径、无 data-geo 残留差异
 *
 * 用法：node _tools/gen-lang.mjs            （需要本地服务 8788 在跑）
 * 内容更新后重新执行即可再生成。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9800 + Math.floor(Math.random() * 300);
const ORIGIN = 'http://localhost:8788';
const BASE = path.resolve(process.cwd());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function renderLang(lang) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mecha-gen-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });

  const send = async (id, method, params = {}) => {
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const onMsg = (raw) => {
        const m = JSON.parse(raw.data.toString());
        if (m.id === id) { ws.removeEventListener('message', onMsg); m.error ? reject(new Error(method + ': ' + JSON.stringify(m.error))) : resolve(m.result); }
      };
      ws.addEventListener('message', onMsg);
    });
  };

  // 等 DevTools 起来
  let targets = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await res.json();
      if (targets.some((t) => t.type === 'page')) break;
    } catch (e) { /* retry */ }
  }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));

  await send(1, 'Page.enable');
  await send(2, 'Runtime.enable');
  // 不模拟 reduced-motion，让轮播/计数照常（生成页保留初值即可）
  await send(3, 'Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await send(4, 'Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });

  await send(5, 'Page.navigate', { url: `${ORIGIN}/?lang=${lang}` });
  await sleep(4500); // 等 i18n 应用 + 动态方案卡拉取渲染

  const r = await send(6, 'Runtime.evaluate', {
    expression: 'document.documentElement.outerHTML',
    returnByValue: true,
  });
  const html = r.result.value;
  ws.close();
  chrome.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome 未完全退出时清理可失败，临时目录留给系统回收 */ }
  return html;
}

function postProcess(html, lang) {
  if (!html || html.length < 20000) throw new Error(lang + ': rendered HTML too small, abort');

  // 禁止把运行时经营入口烘焙进默认静态包。
  if (html.includes('data-i18n="nav.products"') || html.includes('data-pc-active=')) {
    throw new Error('请在关闭 PC 经营入口的隔离副本生成语言页');
  }

  /* 1. 语言锁 + lang 属性（浏览器渲染时 apply() 已写 lang="en"，双保险再强制一次） */
  html = html.replace(/<html([^>]*)>/i, (m, attrs) => {
    let a = attrs
      .replace(/\sdata-lang-fixed="[^"]*"/g, '')
      .replace(/\slang="[^"]*"/g, ` lang="${lang === 'zh' ? 'zh-CN' : lang}"`)
      .replace(/\sdata-lang="[^"]*"/g, ` data-lang="${lang}"`);
    return `<html${a} data-lang-fixed="${lang}">`;
  });

  /* 2. 子目录页的脚本与样式保留可由 file:// 解析的相对路径。 */
  html = html.replace(/(href|src)="(?:\.\/)?assets\//g, '$1="/assets/');
  html = html.replace(/(href|src)="\.\.\/assets\//g, '$1="/assets/');
  html = html.replace(/(href|src)="\/assets\/(js|css)\//g, '$1="../assets/$2/');

  /* 3. canonical / hreflang / og:url → 路径版（Chrome 序列化 void 标签无 " /"，两种形态都兜住） */
  const self = `https://www.summonmecha.com/${lang === 'en' ? 'en/' : 'ja/'}`;
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${self}">`);
  html = html.replace(/<link rel="alternate" hreflang="zh-CN" href="[^"]*"\s*\/?>/, '<link rel="alternate" hreflang="zh-CN" href="https://www.summonmecha.com/">');
  html = html.replace(/<link rel="alternate" hreflang="en" href="[^"]*"\s*\/?>/, '<link rel="alternate" hreflang="en" href="https://www.summonmecha.com/en/">');
  html = html.replace(/<link rel="alternate" hreflang="ja" href="[^"]*"\s*\/?>/, '<link rel="alternate" hreflang="ja" href="https://www.summonmecha.com/ja/">');
  html = html.replace(/<link rel="alternate" hreflang="x-default" href="[^"]*"\s*\/?>/, '<link rel="alternate" hreflang="x-default" href="https://www.summonmecha.com/">');
  html = html.replace(/<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${self}">`);

  /* 4a. 本地化 JSON-LD（从当前页面已渲染 DOM 重建 FAQPage / ItemList / OfferCatalog，避免剥离或跨语言错配） */
  const decodeHtml = (s) => String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim();
  const extractSolutions = () => {
    const m = /id="solTrack"[\s\S]*?<\/div>\s*<div class="carousel__nav">/.exec(html);
    if (!m) return [];
    return [...m[0].matchAll(/<article\b[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g)]
      .map((x) => ({ name: decodeHtml(x[1]), desc: decodeHtml(x[2]) }))
      .filter((x) => x.name);
  };
  const extractRobots = () => {
    const m = /id="robotGrid"[\s\S]*?<div class="directory__grid robot-options">/.exec(html);
    if (!m) return [];
    return [...m[0].matchAll(/<article\b[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g)]
      .map((x) => ({ name: decodeHtml(x[1]), desc: decodeHtml(x[2]) }))
      .filter((x) => x.name);
  };
  const extractFaq = () => {
    const m = /class="faq__grid"[\s\S]*?<\/section>/.exec(html);
    if (!m) return [];
    return [...m[0].matchAll(/<div class="faq__item[^"]*">\s*<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g)]
      .map((x) => ({ q: decodeHtml(x[1]), a: decodeHtml(x[2]) }))
      .filter((x) => x.q && x.a);
  };
  const ldText = {
    en: {
      orgName: 'SUMMON MECHA',
      orgAlt: '召唤机甲',
      addrLocality: 'Shanghai',
      orgDesc: 'A global commercial robotics deployment platform connecting businesses with intelligent robots, AI matching, and local service networks across 7 countries and 51+ cities.',
      knowsAbout: ['Commercial robotics deployment', 'Humanoid robot rental', 'Service robots', 'Robot customization and secondary development', 'Trade show and mall robot events'],
      offers: ['Short-term robot rental (by event / day)', 'Long-term robot leasing, sales & on-site operations', 'Custom-branded robot solutions'],
      serviceName: 'Global Robot Deployment Service',
      serviceType: 'Commercial robotics deployment and on-site operations',
      catalogName: 'Robotics Solutions & Robot Types',
      listName: 'Robotics Solutions For Every Industry',
      keywords: 'robot rental,robot leasing,robot customization,robots for events,robot secondary development,commercial robots,service robots,humanoid robots,robot deployment,robot solutions',
      pageName: 'SUMMON MECHA — Global Robot Deployment Platform',
      videoName: 'SUMMON MECHA — Robot Rental & Deployment',
      videoDesc: 'Commercial robot rental, customization, and on-site deployment across 7 countries and 51+ cities.',
      inLang: 'en',
      siteName: 'SUMMON MECHA',
      author: 'SUMMON MECHA',
    },
    ja: {
      orgName: 'SUMMON MECHA',
      orgAlt: '召唤机甲',
      addrLocality: '上海',
      orgDesc: '業務用ロボットの導入・レンタル・運用をグローバルに展開するサービスプロバイダー。AIマッチングと現地パートナーネットワークで7か国51以上の都市に対応します。',
      knowsAbout: ['業務用ロボット導入・運用', 'ヒューマノイドロボットレンタル', 'サービスロボット', 'ロボットカスタマイズ・二次開発', '展示会・商業施設ロボットイベント'],
      offers: ['ロボット短期レンタル（イベント・日単位）', 'ロボット長期レンタル・販売・常駐運用', 'ブランド向けカスタムロボットソリューション'],
      serviceName: 'グローバルロボット導入・運用サービス',
      serviceType: '業務用ロボットの導入・レンタル・オンサイト運用',
      catalogName: 'シーン別ロボットソリューションと機種一覧',
      listName: 'シーン別ロボットソリューション',
      keywords: 'ロボットレンタル,ロボット導入,ロボット開発,イベント用ロボット,サービスロボット,ヒューマノイドロボット,ロボットカスタマイズ,ロボットソリューション',
      pageName: 'SUMMON MECHA — グローバルロボット実装プラットフォーム',
      videoName: 'SUMMON MECHA — ロボットレンタル・導入実装',
      videoDesc: '業務用ロボットのレンタル・カスタマイズ・現地導入。7か国51以上の都市に対応。',
      inLang: 'ja',
      siteName: 'SUMMON MECHA',
      author: 'SUMMON MECHA',
    },
  };
  const loc = ldText[lang];
  if (loc) {
    html = html.replace(/<meta name="author" content="[^"]*"\s*\/?>/, `<meta name="author" content="${loc.author}">`);
    html = html.replace(/<meta property="og:site_name" content="[^"]*"\s*\/?>/, `<meta property="og:site_name" content="${loc.siteName}">`);
  }
  const sols = extractSolutions();
  const robots = extractRobots();
  const faqs = extractFaq();
  html = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (m, body) => {
    try {
      const j = JSON.parse(body);
      if (j['@graph']) {
        const graph = j['@graph'].filter((n) => !['FAQPage', 'ItemList'].includes(n['@type']));
        if (loc) {
          graph.forEach((n) => {
            if (n['@type'] === 'Organization') {
              n.name = loc.orgName;
              n.alternateName = loc.orgAlt;
              if (n.address) n.address.addressLocality = loc.addrLocality;
              n.taxID = '91310000MAEERX1922';
              n.knowsAbout = loc.knowsAbout;
              n.description = loc.orgDesc;
              n.email = 'hello@summonai.cn';
              delete n.sameAs;
              n.founder = { '@type': 'Person', name: '肖阳', sameAs: ['https://www.linkedin.com/in/sol-xiao-19258b436'] };
              n.contactPoint = [
                { '@type': 'ContactPoint', contactType: 'sales', email: 'hello@summonai.cn', availableLanguage: ['zh-CN', 'en', 'ja'] },
                { '@type': 'ContactPoint', contactType: 'partnerships', email: '1@summonai.cn', availableLanguage: ['zh-CN', 'en', 'ja'] },
              ];
              if (Array.isArray(n.areaServed)) {
                if (!n.areaServed.some((a) => a && a.name === 'Germany')) {
                  n.areaServed.push({ '@type': 'AdministrativeArea', name: 'Germany' });
                }
                if (!n.areaServed.some((a) => a && a.name === 'Berlin')) {
                  n.areaServed.push({ '@type': 'City', name: 'Berlin', containedInPlace: { '@type': 'Country', name: 'Germany' } });
                }
              }
              if (Array.isArray(n.makesOffer)) {
                n.makesOffer.forEach((o, i) => {
                  if (o.itemOffered && loc.offers[i]) o.itemOffered.name = loc.offers[i];
                });
              }
            } else if (n['@type'] === 'Service') {
              n['@id'] = `${self}#service`;
              n.name = loc.serviceName;
              n.serviceType = loc.serviceType;
              n.keywords = loc.keywords;
              if (Array.isArray(n.areaServed) && !n.areaServed.includes('Germany')) n.areaServed.push('Germany');
              if (sols.length) {
                n.hasOfferCatalog = {
                  '@type': 'OfferCatalog',
                  name: loc.catalogName,
                  itemListElement: sols.concat(robots).map((it) => ({
                    '@type': 'Offer',
                    itemOffered: { '@type': 'Service', name: it.name, description: it.desc },
                  })),
                };
              }
            } else if (n['@type'] === 'WebPage') {
              n['@id'] = `${self}#webpage`;
              n.url = self;
              n.name = loc.pageName;
              n.inLanguage = loc.inLang;
            } else if (n['@type'] === 'VideoObject') {
              n['@id'] = `${self}#hero-video`;
              n.name = loc.videoName;
              n.description = loc.videoDesc;
              n.inLanguage = loc.inLang;
              n.duration = 'PT6S';
              n.width = 1280;
              n.height = 720;
              n.uploadDate = '2026-09-14T00:00:00+08:00';
            }
          });
        }
        if (sols.length) {
          graph.push({
            '@type': 'ItemList',
            '@id': `${self}#solutions-list`,
            name: loc ? loc.listName : '机器人场景解决方案',
            itemListElement: sols.map((it, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: it.name,
              url: `${self}#solutions`,
            })),
          });
        }
        if (faqs.length) {
          graph.push({
            '@type': 'FAQPage',
            '@id': `${self}#faq`,
            mainEntity: faqs.map((it) => ({
              '@type': 'Question',
              name: it.q,
              acceptedAnswer: { '@type': 'Answer', text: it.a },
            })),
          });
        }
        j['@graph'] = graph;
        return '<script type="application/ld+json">' + JSON.stringify(j) + '</script>';
      }
      return m;
    } catch (e) { return m; }
  });

  /* 4a2. 移除运行时动态插入 <head> 的 map.js（避免阻塞首屏与重复加载） */
  html = html.replace(/<script\s+src="(?:\.\.)?\/assets\/js\/map\.js[^"]*"><\/script>\s*/gi, '');

  /* 4a3. 法务/信任页内链指向对应语言路径版 */
  if (lang === 'en' || lang === 'ja') {
    html = html.replace(/href="(?:\/)?(trust|privacy|terms|sla)\.html"/g, `href="/${lang}/$1.html"`);
  }

  /* 4a4. 防止序列化产生 class="lang__btn" is-active 的错误属性 */
  html = html.replace(/class="lang__btn"\s+is-active\b/g, 'class="lang__btn is-active"');

  /* 4b. 地图圆点是 map.js 运行时重建的（innerHTML= 赋值），存档副本清空省 ~150KB */
  html = html.replace(/<circle\b[^>]*\/?>(?:<\/circle>)?/g, '');

  /* 4c. 去掉生成时的 geo 提示（静态页语言已锁定，geo 无意义） */
  html = html.replace(/(<html[^>]*?)\sdata-geo="[^"]*"/i, '$1');

  /* 5. 校验 */
  const checks = {
    'lang attr': html.includes(`<html`) && /lang="(en|ja)"/.test(html.match(/<html[^>]*>/i)[0]),
    'lang lock': html.includes(`data-lang-fixed="${lang}"`),
    'assets resolve from subdirectory': !html.match(/(href|src)="(?:\.\/)?assets\//),
    'no ?lang canonical': !html.includes('lang=en" rel') && !html.match(/canonical[^>]*\?lang=/),
  };
  for (const [k, v] of Object.entries(checks)) {
    if (!v) throw new Error(lang + ': post-check failed → ' + k);
  }
  return html;
}

for (const lang of ['en', 'ja']) {
  console.log('rendering', lang, '…');
  const raw = await renderLang(lang);
  const out = postProcess(raw, lang);
  const dir = path.join(BASE, lang);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), out);
  console.log(`${lang}/index.html written: ${(out.length / 1024).toFixed(1)}KB`);
}
console.log('DONE');
