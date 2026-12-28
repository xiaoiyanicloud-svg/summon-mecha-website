#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   url-gate.mjs — URL 集合与头部声明的闭环门禁（零依赖）
   ─────────────────────────────────────────────────────────────
   为什么需要它：
   sitemap.xml、页面里的 canonical/og:url/hreflang、以及服务端在 ?lang=
   下真正吐出的头部，是四份互相独立的"同一事实"。历史上它们各说各话：
   · sitemap 里写着一个不存在的页面 —— 没有任何测试会发现（改前实测全绿）；
   · /trust.html?lang=en 的 og:url 带 ?lang=en，而静态 /en/trust.html 说
     自己才是正本 —— 同一份英文内容两个 canonical；
   · 页面加了新的 hreflang 目标，sitemap 忘了跟。

   本脚本把四者钉在一起，任何一处单边改动都会红：
     A. 磁盘上的公开 HTML 集合  ==  sitemap 的 <loc> 集合（双向，含 404 检查）
     B. sitemap 内每条的 hreflang 组 == 该页面的语言族（zh/en/ja + x-default）
     C. 每个静态页的 canonical / og:url / <html lang> / hreflang == 它自己的 URL
     D. 运行时：每个 sitemap URL 返回 200 且头部与磁盘逐字段一致
     E. 运行时：?lang= 变体的头部（title/desc/og/canonical）与静态语言页等价，
        canonical 指向静态页，不再自称 ?lang= 地址
     F. 无关页面上的 ?lang= 不得改动头部（防止"半个本地化"）

   用法：
     node _tools/url-gate.mjs            # 静态 + 运行时（会临时起一个服务）
     node _tools/url-gate.mjs --static   # 只跑 A~C（不需要端口）
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_ONLY = process.argv.includes('--static');
const SITE = 'https://www.summonmecha.com';
const LANGS = ['zh', 'en', 'ja'];
const DOCS = ['trust', 'privacy', 'terms', 'sla'];

const checks = [];
const fails = [];
function check(name, ok, detail) {
  checks.push(name);
  if (!ok) fails.push(name + (detail ? '  → ' + detail : ''));
}

const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const unesc = (s) => String(s)
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/* ── 语言族：页面基名 → {lang: 文件, URL} ── */
function urlOf(lang, page) {
  if (page === 'index') return lang === 'zh' ? SITE + '/' : SITE + '/' + lang + '/';
  return lang === 'zh' ? SITE + '/' + page + '.html' : SITE + '/' + lang + '/' + page + '.html';
}
function fileOf(lang, page) {
  if (page === 'index') return lang === 'zh' ? 'index.html' : lang + '/index.html';
  return lang === 'zh' ? page + '.html' : lang + '/' + page + '.html';
}
const PAGE_NAMES = ['index', ...DOCS, 'partners', 'trade-show-robots', 'mall-robots', 'hotel-delivery-robots'];

/* ── 公开页面枚举：根目录 + en/ + ja/ 一层，排除工具与备份 ── */
const EXCLUDE = /^(?:_tools|_scaffold-backup|\.shots|server|\.git|node_modules)\//;
const publicFiles = [];
for (const dir of ['.', 'en', 'ja']) {
  for (const name of fs.readdirSync(path.join(ROOT, dir))) {
    if (!name.endsWith('.html')) continue;
    const rel = dir === '.' ? name : dir + '/' + name;
    if (EXCLUDE.test(rel)) continue;
    publicFiles.push(rel);
  }
}
const pageKey = (rel) => {
  const m = /^(?:(en|ja)\/)?([\w-]+)\.html$/.exec(rel);
  if (!m) return null;
  return { lang: m[1] || 'zh', page: m[2] };
};
const fileUrl = (rel) => {
  const k = pageKey(rel);
  return k ? urlOf(k.lang, k.page) : null;
};

/* ── A. sitemap 解析 ── */
const sitemapText = read(path.join(ROOT, 'sitemap.xml'));
const blocks = [...sitemapText.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
const entries = blocks.map((b) => {
  const loc = (/<loc>([^<]+)<\/loc>/.exec(b) || [, ''])[1].trim();
  const lastmod = (/<lastmod>([^<]+)<\/lastmod>/.exec(b) || [, ''])[1].trim();
  const alts = [...b.matchAll(/hreflang="([^"]+)"\s+href="([^"]+)"/g)]
    .map((m) => ({ hreflang: m[1], href: m[2].trim() }));
  return { loc, lastmod, alts };
});
const sitemapLocs = entries.map((e) => e.loc);
const sitemapSet = new Set(sitemapLocs);

check('sitemap 能被解析出 <url> 条目', entries.length > 0, '条数=' + entries.length);
check('sitemap <loc> 无重复', sitemapSet.size === sitemapLocs.length,
  '去重后 ' + sitemapSet.size + ' / 原始 ' + sitemapLocs.length);

for (const e of entries) {
  check('loc 是 https + 主域 + 无参数/锚点：' + e.loc,
    /^https:\/\/www\.summonmecha\.com\/[^?#]*$/.test(e.loc),
    '含查询串、锚点或非规范域');
  check('lastmod 是合法日期且不晚于明天：' + e.loc,
    /^\d{4}-\d{2}-\d{2}$/.test(e.lastmod) &&
    !isNaN(Date.parse(e.lastmod)) &&
    Date.parse(e.lastmod) <= Date.now() + 86400000,
    'lastmod=' + e.lastmod);
}

/* A. 双向集合相等：sitemap 的每个地址有文件，每个公开文件有地址 */
const fileUrlSet = new Set(publicFiles.map(fileUrl).filter(Boolean));
for (const loc of sitemapLocs) {
  check('sitemap 地址有对应文件：' + loc, fileUrlSet.has(loc), '磁盘上找不到该页面');
}
for (const rel of publicFiles) {
  const u = fileUrl(rel);
  check('公开页面已进 sitemap：' + rel, !!u && sitemapSet.has(u), u ? '缺 ' + u : '无法映射为 URL');
}

/* ── 每个页面的语言族必须齐全（zh/en/ja 都在磁盘上，且都在 sitemap 里） ── */
for (const page of PAGE_NAMES) {
  for (const lang of LANGS) {
    const rel = fileOf(lang, page);
    check('语言族缺页：' + rel, fs.existsSync(path.join(ROOT, rel)), '文件不存在');
    check('语言族缺 sitemap：' + rel, sitemapSet.has(urlOf(lang, page)), '未收录 ' + urlOf(lang, page));
  }
}

/* ── C. 静态页头部声明 ── */
function headOf(html) {
  const one = (re) => { const m = re.exec(html); return m ? unesc(m[1]).trim() : null; };
  return {
    htmlLang: one(/<html\b[^>]*\blang="([^"]*)"/i),
    title: one(/<title>([\s\S]*?)<\/title>/i),
    description: one(/<meta\s+name="description"\s+content="([^"]*)"/i),
    canonical: one(/<link\s+rel="canonical"\s+href="([^"]*)"/i),
    ogUrl: one(/<meta\s+property="og:url"\s+content="([^"]*)"/i),
    ogLocale: one(/<meta\s+property="og:locale"\s+content="([^"]*)"/i),
    ogTitle: one(/<meta\s+property="og:title"\s+content="([^"]*)"/i),
    ogDesc: one(/<meta\s+property="og:description"\s+content="([^"]*)"/i),
    twTitle: one(/<meta\s+name="twitter:title"\s+content="([^"]*)"/i),
    twDesc: one(/<meta\s+name="twitter:description"\s+content="([^"]*)"/i),
    alts: [...html.matchAll(/<link\s+rel="alternate"\s+hreflang="([^"]+)"\s+href="([^"]+)"/g)]
      .map((m) => ({ hreflang: m[1], href: m[2].trim() })),
  };
}
const HEAD_LANG = { zh: ['zh', 'zh-CN'], en: ['en'], ja: ['ja'] };
const LOCALE = { zh: 'zh_CN', en: 'en_US', ja: 'ja_JP' };

/* 期望的 hreflang 组：由语言族推导，页面自己写不出第二套 */
function expectedAlts(page) {
  return [
    { hreflang: 'zh-CN', href: urlOf('zh', page) },
    { hreflang: 'en', href: urlOf('en', page) },
    { hreflang: 'ja', href: urlOf('ja', page) },
    { hreflang: 'x-default', href: urlOf('zh', page) },
  ];
}
const sameAlts = (a, b) =>
  a.length === b.length &&
  b.every((x) => a.some((y) => y.hreflang === x.hreflang && y.href === x.href));

const staticHeads = new Map();   // rel -> head
for (const rel of publicFiles) {
  const k = pageKey(rel);
  if (!k) { check('文件名不符合语言约定：' + rel, false); continue; }
  const html = read(path.join(ROOT, rel));
  const h = headOf(html);
  staticHeads.set(rel, h);
  const want = urlOf(k.lang, k.page);

  check(rel + ' 有 <title>', !!h.title);
  check(rel + ' 有 description', !!h.description);
  check(rel + ' canonical == 自身 URL', h.canonical === want, '得到 ' + h.canonical + '，应为 ' + want);
  check(rel + ' og:url == canonical', h.ogUrl === h.canonical, '得到 ' + h.ogUrl);
  check(rel + ' <html lang> 与语言一致', HEAD_LANG[k.lang].includes(h.htmlLang), '得到 ' + h.htmlLang);
  check(rel + ' og:locale 与语言一致', h.ogLocale === LOCALE[k.lang], '得到 ' + h.ogLocale);
  check(rel + ' hreflang 组完整且互指', sameAlts(h.alts, expectedAlts(k.page)),
    '得到 ' + h.alts.map((x) => x.hreflang + '=' + x.href).join(' | '));
  for (const a of h.alts) {
    check(rel + ' 的 hreflang 目标已收录：' + a.hreflang, sitemapSet.has(a.href), a.href);
  }
}

/* ── B. sitemap 内的 hreflang 组必须与页面一致 ── */
for (const e of entries) {
  const hit = [...staticHeads.entries()].find(([, h]) => h.canonical === e.loc);
  if (!hit) continue;
  const page = pageKey(hit[0]).page;
  check('sitemap hreflang 组与页面一致：' + e.loc, sameAlts(e.alts, expectedAlts(page)),
    'sitemap=' + e.alts.map((x) => x.hreflang + '=' + x.href).join(' | '));
}

/* ── robots 指向同一份 sitemap ── */
const robots = read(path.join(ROOT, 'robots.txt'));
check('robots.txt 声明了本站 sitemap',
  new RegExp('^Sitemap:\\s*' + SITE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/sitemap\\.xml\\s*$', 'm').test(robots));


/* GEO crawl policies: a specific User-agent group does not inherit wildcard rules. */
const groups = [];
let group;
for (const line of robots.split('\n')) {
  const match = line.split('#', 1)[0].trim().match(/^([^:]+):\s*(.*)$/);
  if (!match) continue;
  const directive = match[1].toLowerCase();
  const value = match[2].trim();
  if (directive === 'user-agent') {
    if (!group || group.rules.length) {
      group = { agents: [], rules: [] };
      groups.push(group);
    }
    group.agents.push(value.toLowerCase());
  } else if (group && (directive === 'allow' || directive === 'disallow') && value) {
    group.rules.push({ directive, value });
  }
}
function crawlDecision(agent, requestPath) {
  const exact = groups.filter(g => g.agents.includes(agent.toLowerCase()));
  const candidates = exact.length ? exact : groups.filter(g => g.agents.includes('*'));
  const rules = candidates.flatMap(g => g.rules).filter(r => requestPath.startsWith(r.value));
  rules.sort((a, b) => b.value.length - a.value.length || Number(b.directive === 'allow') - Number(a.directive === 'allow'));
  return !rules.length || rules[0].directive === 'allow';
}
for (const agent of ['UnknownBot', 'Googlebot', 'OAI-SearchBot', 'ChatGPT-User', 'Bytespider', 'DeepSeekBot']) {
  for (const route of [...sitemapLocs.map(loc => new URL(loc).pathname), '/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt']) {
    check('GEO crawl allowed: ' + agent + ' ' + route, crawlDecision(agent, route));
  }
  for (const route of ['/admin', '/api/contact', '/server/index.js', '/_tools/check.mjs', '/docs/MAIN-CONTRACT.md', '/.git/config', '/.env.example']) {
    check('GEO private path excluded: ' + agent + ' ' + route, !crawlDecision(agent, route));
  }
}

/* ═══════════ 运行时部分 ═══════════ */
const stripGeo = (s) => s.replace(/\sdata-geo="[a-z]{2}"/, '');
const HEAD_KEYS = ['htmlLang', 'title', 'description', 'canonical', 'ogUrl', 'ogLocale',
  'ogTitle', 'ogDesc', 'twTitle', 'twDesc'];

function diffHead(a, b, label) {
  const bad = HEAD_KEYS.filter((k) => (a[k] || '') !== (b[k] || ''));
  check(label, bad.length === 0, bad.map((k) => k + ': ' + JSON.stringify(a[k]) + ' ≠ ' + JSON.stringify(b[k])).join(' ; '));
}

/* 端口向系统要一个空闲的：固定 8898 在本机被别的实例占用时，门禁会误红 */
const PORT = await new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.once('error', reject);
  srv.listen(0, '127.0.0.1', () => {
    const p = srv.address().port;
    srv.close(() => resolve(p));
  });
});
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-urlgate-'));
let child = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function boot() {
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), DATA_DIR: DATA, ADMIN_PASSWORD: 'url-gate-not-a-real-password',
      LEADS_FSYNC: '0', OFFSITE_DIR: '',
    }),
    stdio: 'ignore',
  });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + PORT + '/api/health');
      if (r.ok) return true;
    } catch (e) { /* 还没起来 */ }
    await sleep(100);
  }
  return false;
}
const get = (p) => fetch('http://127.0.0.1:' + PORT + p, { redirect: 'manual' });
const body = async (p) => { const r = await get(p); return { status: r.status, text: await r.text(), headers: r.headers }; };

try {
  if (!STATIC_ONLY) {
    const up = await boot();
    check('门禁用的临时服务能启动', up, '10 秒内 /api/health 未就绪');
    if (!up) throw new Error('server not up');

    /* D. 每个 sitemap URL：200 + 头部与磁盘一致（只允许 data-geo 注入） */
    for (const e of entries) {
      const p = e.loc.slice(SITE.length) || '/';
      const r = await body(p);
      check('运行时 200：' + p, r.status === 200, 'HTTP ' + r.status);
      const h = headOf(r.text);
      check('运行时 canonical 自指：' + p, h.canonical === e.loc, '得到 ' + h.canonical);
      check('运行时 og:url == canonical：' + p, h.ogUrl === h.canonical, '得到 ' + h.ogUrl);
      const rel = [...staticHeads.entries()].find(([, x]) => x.canonical === e.loc);
      if (rel) {
        const disk = read(path.join(ROOT, rel[0]));
        check('运行时 HTML == 磁盘（仅 data-geo 注入）：' + p,
          stripGeo(r.text) === disk, '字节不一致，服务端改写了正文/头部');
      }
    }

    /* E. ?lang= 变体与静态语言页的头部等价 */
    for (const page of DOCS) {
      for (const lang of ['en', 'ja']) {
        const variant = await body('/' + page + '.html?lang=' + lang);
        const staticRel = lang + '/' + page + '.html';
        const staticHead = staticHeads.get(staticRel);
        check('?lang=' + lang + ' 变体返回 200：/' + page + '.html', variant.status === 200, 'HTTP ' + variant.status);
        const hv = headOf(variant.text);
        diffHead(hv, staticHead, '?lang=' + lang + ' 头部与 ' + staticRel + ' 等价');
        check('?lang=' + lang + ' canonical 指向静态页：/' + page + '.html',
          hv.canonical === urlOf(lang, page), '得到 ' + hv.canonical);
        check('?lang=' + lang + ' og:url 不带查询串：/' + page + '.html',
          hv.ogUrl === urlOf(lang, page), '得到 ' + hv.ogUrl);

        /* 已经是静态语言页时再带 ?lang=<另一种>：文档页的 ?lang= 只对中文源页生效，
           静态语言页上属于未知参数，必须被忽略（头部仍自指，不能出现"英文页 + 日文标题"）。 */
        const other = lang === 'en' ? 'ja' : 'en';
        const cross = await body('/' + lang + '/' + page + '.html?lang=' + other);
        const plain = await body('/' + lang + '/' + page + '.html');
        diffHead(headOf(cross.text), headOf(plain.text),
          '/' + lang + '/ 页 ?lang=' + other + ' 被忽略（不得出现半本地化）');
      }
    }

    /* F. 非文档页的 ?lang= 不得改动头部；未知语言必须被忽略 */
    {
      const base = await body('/');
      const q = await body('/?lang=en');
      diffHead(headOf(q.text), headOf(base.text), '首页 ?lang=en 不改动头部（正文由 JS 切换）');
      check('首页 ?lang=en 仍是 200', q.status === 200, 'HTTP ' + q.status);
    }
    {
      const base = await body('/trust.html');
      const q = await body('/trust.html?lang=xx');
      diffHead(headOf(q.text), headOf(base.text), '未知 ?lang=xx 被忽略');
      check('未知 ?lang=xx 仍是 200', q.status === 200, 'HTTP ' + q.status);
    }

    /* 收尾：确认没有把 /admin、/api 误当页面（未登录 302 到登录页属正常） */
    const admin = await get('/admin');
    check('/admin 仍可访问（未受门禁改造影响）', admin.status < 400, 'HTTP ' + admin.status);
  }
} finally {
  if (child) { try { child.kill(); } catch (e) { /* noop */ } }
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) { /* Windows 上可能还占着 */ }
}

/* ── 输出 ── */
const line = '─'.repeat(56);
console.log('\n' + line);
if (fails.length) fails.forEach((f) => console.log('  ✗ ' + f));
console.log(line);
console.log('  ' + (fails.length ? '❌' : '✅') + ' URL 闭环：' + (checks.length - fails.length) + '/' + checks.length +
  ' 项通过' + (STATIC_ONLY ? '（仅静态）' : '') +
  ' · sitemap ' + entries.length + ' 条 · 页面 ' + publicFiles.length + ' 个');
console.log(line + '\n');
process.exit(fails.length ? 1 : 0);
