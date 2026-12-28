#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   admin-browser.mjs — 后台真实浏览器回归
   ─────────────────────────────────────────────────────────────
   不用 jsdom 假装浏览器：Chrome 走 CDP 加载 /admin/login，执行内联脚本，
   登录后进入 /admin，检查 SPA 是否真的挂载、有没有 CSP violation / JS 异常。
   本机没有 Chrome 时跳过（CI 的 ubuntu runner 可能没有），但不会把失败伪装成通过。
   ═══════════════════════════════════════════════════════════ */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAdvisor, checkVersionedPlans } from './advisor-browser.mjs';
import { checkOperations } from './advisor-operations-browser.mjs';
import { checkModelConsent } from './advisor-consent-browser.mjs';
import { checkProjectFollowup } from './project-followup-browser.mjs';
import { checkAdvisorMetrics } from './advisor-metrics-browser.mjs';
import { checkConversionBrowser } from './advisor-conversion-fixture.mjs';
import { checkAdvisorEntries } from './advisor-entry-browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'BrowserPass-12345';
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-admin-browser-'));
const PORT = 8895 + Math.floor(Math.random() * 80);
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = [];
function check(name, cond, detail) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? '  [' + detail + ']' : ''));
  if (!cond) fail.push(name);
}

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } });
}

function connect(wsUrl, events) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    const pending = new Map();
    ws.addEventListener('open', () => resolve(send));
    ws.addEventListener('error', reject);
    ws.addEventListener('close', () => {
      for (const item of pending.values()) {
        clearTimeout(item.timer);
        item.reject(new Error('Chrome DevTools 已关闭'));
      }
      pending.clear();
    });
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const item = pending.get(msg.id);
        clearTimeout(item.timer);
        item.resolve(msg);
        pending.delete(msg.id);
        return;
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        events.exceptions.push(msg.params.exceptionDetails && msg.params.exceptionDetails.text || 'exception');
      }
      if (msg.method === 'Network.requestWillBeSent') {
        const req = msg.params && msg.params.request || {};
        if (req.url && events.requests) events.requests.push(req.url);
      }
      if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry || {};
        if (e.level === 'error' && /Content Security Policy|Refused to|Uncaught/i.test(e.text || '')) {
          events.logs.push(e.text);
        }
      }
    });
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        if (ws.readyState !== WebSocket.OPEN) return reject(new Error('Chrome DevTools 未连接'));
        const i = ++id;
        const timer = setTimeout(() => {
          pending.delete(i);
          reject(new Error('Chrome DevTools 未响应 ' + method));
        }, 45000);
        pending.set(i, { resolve, reject, timer });
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    }
    send.close = () => ws.close();
  });
}

async function waitFor(url) {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) return true; } catch (e) { /* not up */ }
    await sleep(120);
  }
  return false;
}

async function waitForMarkup(send, expression) {
  const deadline = Date.now() + 5000;
  do {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (response.result?.result?.value === true) return;
    await sleep(75);
  } while (Date.now() < deadline);
}

const chromeBin = chromePath();
if (!chromeBin) {
  console.log('SKIP 后台浏览器回归：本机没有找到 Chrome（可用 CHROME_PATH 指定）');
  process.exit(process.argv.includes('--require-browser') ? 1 : 0);
}

const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: Object.assign({}, process.env, {
    PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: PASSWORD, NODE_ENV: 'production',
    /* 商品库 tab 需要覆盖层与写入闸门都开着，才能走通「同步 → 覆盖 → 恢复」真实闭环。
       卡 02 连续验证中文自由/合作/直接/超长与英日咨询共 7 次 POST，提高临时测试服限频阈值避免误撞 429。 */
    PRODUCTS_OVERLAY: '1', PRODUCTS_SYNC_ALLOW_APPLY: '1', CONTACT_RATE_MAX: '50',
    NOTIFY_WEBHOOK_URL: '', OFFSITE_DIR: '',
    ADVISOR_METRICS_ENABLED: process.argv.some(arg => ['--metrics-only', '--conversion-only'].includes(arg)) ? '1' : '0',
  }),
  stdio: ['ignore', 'ignore', 'pipe'],
});
let serverErr = '';
server.stderr.on('data', (d) => { serverErr += d.toString(); });

let chrome = null;
let profile = '';
let importPath = '';
let closeDevTools;
try {
  if (!(await waitFor(BASE + '/api/health'))) throw new Error('server 没有起来：' + serverErr.slice(0, 300));
  const seed = await fetch(BASE + '/api/contact', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'BrowserLead', email: 'browser@example.com', company: 'Browser Co', message: 'browser smoke FULL-DETAIL-SENTINEL', kind: 'client', lang: 'zh', elapsedMs: 3000 }),
  });
  if (seed.status !== 202) throw new Error('seed 线索失败：' + seed.status);

  console.log('1) 后台响应头');
  const loginPage = await fetch(BASE + '/admin/login');
  const csp = loginPage.headers.get('content-security-policy') || '';
  const loginSource = await loginPage.text();
  check('GET /admin/login 带 CSP nonce', loginPage.status === 200 && /script-src[^;]*'nonce-[a-f0-9]+'/.test(csp), csp.slice(0, 80));
  check('登录页 CSP 的 style-src 不含 unsafe-inline',
    /style-src 'self'(?:;|$)/.test(csp) && !/style-src[^;]*unsafe-inline/.test(csp), csp.slice(0, 160));
  check('登录页 HTML 无内联 style 属性', !/\bstyle\s*=/.test(loginSource), 'chars=' + loginSource.length);
  check('后台 CSP 关闭 script-src-attr', /script-src-attr\s+'none'/.test(csp) && !/script-src-attr[^;]*unsafe-inline/.test(csp), csp.slice(0, 160));
  check('后台 CSP 的 script-src 不含 unsafe-inline', !/script-src[^;]*unsafe-inline/.test(csp), csp.slice(0, 160));
  check('GET /admin/login 带 HSTS', !!loginPage.headers.get('strict-transport-security'));
  check('GET /admin/login 带 X-Frame-Options', loginPage.headers.get('x-frame-options') === 'DENY');
  check('GET /admin/login 不缓存', /no-store/.test(loginPage.headers.get('cache-control') || ''));
  const unauth = await fetch(BASE + '/api/admin/summary');
  check('未登录 /api/admin/summary 是 401', unauth.status === 401, 'status=' + unauth.status);
  check('未登录 API 也带 HSTS', !!unauth.headers.get('strict-transport-security'));
  check('未登录 API CSP 是 default-src none', /default-src 'none'/.test(unauth.headers.get('content-security-policy') || ''));

  console.log('2) 真实 Chrome 加载登录页');
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-admin-chrome-'));
  const devPort = 9410 + Math.floor(Math.random() * 300);
  chrome = spawn(chromeBin, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    '--remote-debugging-port=' + devPort, '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = '';
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + devPort + '/json/list')).json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch (e) { /* not up */ }
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome DevTools 未就绪');

  const events = { exceptions: [], logs: [], requests: [] };
  const send = await connect(wsUrl, events);
  closeDevTools = send.close;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: "window.__csp=[];document.addEventListener('securitypolicyviolation',function(e){window.__csp.push({directive:e.violatedDirective,blocked:e.blockedURI,line:e.lineNumber});});",
  });

  await send('Page.navigate', { url: BASE + '/admin/login' });
  await waitForMarkup(send, "typeof document.getElementById('go')?.onclick === 'function'");
  const login = await send('Runtime.evaluate', {
    expression: "({title:document.title,ready:document.readyState,go:typeof document.getElementById('go').onclick,focused:document.activeElement&&document.activeElement.id,csp:window.__csp||[]})",
    returnByValue: true,
  });
  const lv = login.result && login.result.result && login.result.result.value || {};
  check('登录页脚本执行（#go.onclick 是函数）', lv.go === 'function', JSON.stringify(lv));
  check('登录页无 CSP violation', Array.isArray(lv.csp) && lv.csp.length === 0, JSON.stringify(lv.csp));
  check('登录页无 CSP 日志', events.logs.length === 0, events.logs.join(' | '));
  check('登录页无 JS 异常', events.exceptions.length === 0, events.exceptions.join(' | '));

  console.log('3) 登录后进入控制台');
  const loginResult = await send('Runtime.evaluate', {
    expression: "fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'" + PASSWORD + "'})}).then(function(r){return r.status;})",
    awaitPromise: true, returnByValue: true,
  });
  const loginStatus = loginResult.result && loginResult.result.result && loginResult.result.result.value;
  check('浏览器内登录返回 200', loginStatus === 200, 'status=' + loginStatus);

  events.requests.length = 0;
  await send('Page.navigate', { url: BASE + '/admin' });
  await waitForMarkup(send, "location.pathname === '/admin' && !!document.querySelector('.kpi-grid')");
  const countReq = function (file) {
    return events.requests.filter(function (u) { return u.indexOf('/admin/' + file) >= 0; }).length;
  };
  const admin = await send('Runtime.evaluate', {
    expression: "(function(){var s=document.querySelector('script[src^=\"/admin/app.js\"]');var c=document.querySelector('link[rel=\"stylesheet\"]');return {title:document.title,shell:!!document.querySelector('.shell'),nav:document.querySelectorAll('.navitem').length,out:!!document.getElementById('out'),titleText:(document.getElementById('pagetitle')||{}).textContent||'',moduleType:s?s.getAttribute('type'):null,versioned:!!(s&&/[?&]v=/.test(s.src)&&c&&/[?&]v=/.test(c.href)),globalDash:typeof window.renderDash,globalApi:typeof window.api,csp:window.__csp||[]};})()",
    returnByValue: true,
  });
  const av = admin.result && admin.result.result && admin.result.result.value || {};
  check('控制台 SPA 已挂载（.shell）', av.shell === true, JSON.stringify(av));
  check('控制台入口是 ES module', av.moduleType === 'module', JSON.stringify(av));
  check('入口与样式 URL 带内容版本', av.versioned === true, JSON.stringify(av));
  check('模块不泄漏 renderDash/api 到 window', av.globalDash === 'undefined' && av.globalApi === 'undefined', JSON.stringify(av));
  check('侧边栏至少 1 个 tab', av.nav >= 1, 'nav=' + av.nav);
  check('控制台无 CSP violation', Array.isArray(av.csp) && av.csp.length === 0, JSON.stringify(av.csp));
  check('控制台无 CSP 日志', events.logs.length === 0, events.logs.join(' | '));
  check('控制台无 JS 异常', events.exceptions.length === 0, events.exceptions.join(' | '));
  check('首屏只加载 core + 看板模块',
    countReq('app-core.js') === 1 && countReq('app-dash.js') === 1 &&
    ['app-leads.js', 'app-solutions.js', 'app-rules.js', 'app-products.js', 'app-logs.js', 'app-settings.js']
      .every(function (f) { return countReq(f) === 0; }),
    ['core', 'dash', 'leads', 'solutions', 'rules', 'logs', 'settings']
      .map(function (f) { return f + '=' + countReq(f === 'core' ? 'app-core.js' : f === 'dash' ? 'app-dash.js' : 'app-' + f + '.js'); }).join(' '));
  const coreVersioned = events.requests.some(function (u) {
    return u.indexOf('/admin/app-core.js') >= 0 && /[?&]v=/.test(u);
  });
  check('app-core 静态 import 走版本化 URL', coreVersioned,
    events.requests.filter(function (u) { return u.indexOf('/admin/app-core.js') >= 0; }).join(' | '));
  const initialRequests = events.requests.slice();
  const opsOnly = process.argv.includes('--operations-only');
  const evidenceOnly = process.argv.includes('--evidence-only');
  if (opsOnly || evidenceOnly) {
    await checkOperations({ send, check, full: opsOnly, base: BASE });
  } else if (process.argv.includes('--model-only')) {
    await checkModelConsent({ send, check, base: BASE });
  } else if (process.argv.includes('--followup-only')) {
    await checkProjectFollowup({ send, check, base: BASE });
  } else if (process.argv.includes('--metrics-only')) {
    await checkAdvisorMetrics({ send, check, base: BASE, dataDir: DATA_DIR });
  } else if (process.argv.includes('--conversion-only')) {
    await checkConversionBrowser({ send, check, base: BASE, password: PASSWORD });
  } else if (process.argv.includes('--entries-only')) {
    await checkAdvisorEntries({ send, check, base: BASE });
  } else {

  console.log('4) 线索表无内联事件，事件委托可用');
  const clickTab = await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"leads\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  check('找到线索 tab 并点击', clickTab.result && clickTab.result.result && clickTab.result.result.value === true);
  await sleep(1200);
  const delegate = await send('Runtime.evaluate', {
    expression: `(function(){
      var s=document.querySelector('select[data-lead-status]');
      var d=document.querySelector('button[data-lead-del]');
      var attrs=document.querySelectorAll('[onclick],[onchange],[oninput],[onkeydown],[onsubmit],[onload],[onerror]').length;
      if(!s)return Promise.resolve({found:false,attrs:attrs,csp:window.__csp||[]});
      var orig=window.fetch;window.__upd=null;
      window.fetch=function(u,o){window.__upd={url:String(u),body:o&&o.body};return Promise.resolve({status:200,ok:true,json:function(){return Promise.resolve({});}});};
      s.value='won';s.dispatchEvent(new Event('change',{bubbles:true}));
      return new Promise(function(resolve){setTimeout(function(){window.fetch=orig;resolve({found:true,hasDel:!!d,attrs:attrs,upd:window.__upd,csp:window.__csp||[]});},300);});
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  const dv = delegate.result && delegate.result.result && delegate.result.result.value || {};
  check('线索表有委托状态选择器', dv.found === true, JSON.stringify(dv));
  check('线索表有委托删除按钮', dv.hasDel === true, JSON.stringify(dv));
  check('后台页面无内联事件属性', dv.attrs === 0, 'attrs=' + dv.attrs);
  check('状态变更走 /api/admin/leads/update', !!dv.upd && /\/api\/admin\/leads\/update/.test(dv.upd.url || '') && /"status":"won"/.test((dv.upd && dv.upd.body) || ''), JSON.stringify(dv.upd));
  check('委托操作后无 CSP violation', Array.isArray(dv.csp) && dv.csp.length === 0, JSON.stringify(dv.csp));

  console.log('4b) 线索详情与备注');
  const detailOpen = await send('Runtime.evaluate', {
    expression: `(function(){
      var b=document.querySelector('[data-lead-expand]');
      if(!b)return {found:false};
      var id=b.getAttribute('data-lead-expand');
      b.click();
      var row=document.getElementById('det-'+id);
      return {found:true,id:id,detail:!!row,text:row?row.textContent:'',note:!!document.getElementById('note-'+id)};
    })()`,
    returnByValue: true,
  });
  const dov = detailOpen.result && detailOpen.result.result && detailOpen.result.result.value || {};
  check('线索表有委托详情按钮', dov.found === true, JSON.stringify(dov));
  check('点击详情展开完整需求', dov.detail === true && /FULL-DETAIL-SENTINEL/.test(dov.text || ''), JSON.stringify(dov));
  check('详情包含备注输入', dov.note === true, JSON.stringify(dov));
  const noteSave = await send('Runtime.evaluate', {
    expression: `(function(){
      var b=document.querySelector('[data-lead-expand]');
      if(!b)return Promise.resolve({found:false});
      var id=b.getAttribute('data-lead-expand');
      var ta=document.getElementById('note-'+id);
      var save=document.querySelector('[data-lead-note]');
      if(!ta||!save)return Promise.resolve({found:false});
      ta.value='BROWSER-NOTE-SENTINEL';
      var orig=window.fetch;window.__upd=null;
      window.fetch=function(u,o){window.__upd={url:String(u),body:o&&o.body};return Promise.resolve({status:200,ok:true,json:function(){return Promise.resolve({});}});};
      save.click();
      return new Promise(function(resolve){setTimeout(function(){window.fetch=orig;resolve({found:true,upd:window.__upd});},300);});
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  const nv = noteSave.result && noteSave.result.result && noteSave.result.result.value || {};
  check('备注保存走 /api/admin/leads/update', nv.found === true && !!nv.upd && /\/api\/admin\/leads\/update/.test(nv.upd.url || '') && /"note":"BROWSER-NOTE-SENTINEL"/.test((nv.upd && nv.upd.body) || ''), JSON.stringify(nv.upd));
  const leadsBefore = initialRequests.filter(function (u) { return u.indexOf('/admin/app-leads.js') >= 0; }).length;
  check('点击线索前未加载 leads 模块', leadsBefore === 0, 'before=' + leadsBefore);
  check('点击线索后才加载 leads 模块', countReq('app-leads.js') === 1, 'leads=' + countReq('app-leads.js'));

  console.log('5) tab 模块失败隔离与一次重试');
  await send('Network.setBlockedURLs', { urls: ['*app-solutions.js*'] });
  const clickSolutions = await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"solutions\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  check('找到方案 tab 并点击', clickSolutions.result && clickSolutions.result.result && clickSolutions.result.result.value === true);
  await sleep(1200);
  const failed = await send('Runtime.evaluate', {
    expression: "(function(){var p=document.getElementById('tab-solutions');var b=p.querySelector('[data-retry-tab]');return {error:!!p.querySelector('.tab-error'),retry:!!b,text:(p.textContent||'').slice(0,120),shell:!!document.querySelector('.shell'),nav:document.querySelectorAll('.navitem').length};})()",
    returnByValue: true,
  });
  const fv = failed.result && failed.result.result && failed.result.result.value || {};
  check('模块失败只在当前 tab 显示错误面板', fv.error === true && fv.retry === true, JSON.stringify(fv));
  check('模块失败不影响控制台骨架', fv.shell === true && fv.nav === 7, JSON.stringify(fv));
  check('失败面板包含可点击重试入口', fv.retry === true && /重试/.test(fv.text || ''), JSON.stringify(fv));
  await send('Network.setBlockedURLs', { urls: [] });
  const retryClick = await send('Runtime.evaluate', {
    expression: "(function(){var b=document.querySelector('[data-retry-tab=\"solutions\"]');if(b)b.click();return !!b;})()",
    returnByValue: true,
  });
  check('点击重试按钮', retryClick.result && retryClick.result.result && retryClick.result.result.value === true);
  await waitForMarkup(send, "document.getElementById('tab-solutions').textContent.length > 20 && !document.querySelector('#tab-solutions .tab-error')");
  const recovered = await send('Runtime.evaluate', {
    expression: "({error:!!document.querySelector('#tab-solutions .tab-error'),len:(document.getElementById('tab-solutions').textContent||'').length,title:(document.getElementById('pagetitle')||{}).textContent||''})",
    returnByValue: true,
  });
  const rv = recovered.result && recovered.result.result && recovered.result.result.value || {};
  check('重试后方案 tab 恢复渲染', rv.error === false && rv.len > 20, JSON.stringify(rv));
  const retryRequest = events.requests.some(function (u) {
    return u.indexOf('/admin/app-solutions.js') >= 0 && /[?&]r=/.test(u);
  });
  check('重试请求带独立 retry 参数', retryRequest, events.requests.filter(function (u) { return u.indexOf('/admin/app-solutions.js') >= 0; }).join(' | '));

  console.log('6) 全部 tab 切换与渲染');
  for (const tab of ['dash', 'solutions', 'rules', 'products', 'logs', 'settings', 'leads']) {
    await send('Runtime.evaluate', {
      expression: "(function(){var t=document.querySelector('[data-tab=\"" + tab + "\"]');if(t)t.click();return !!t;})()",
      returnByValue: true,
    });
    await waitForMarkup(send, "(document.getElementById('tab-" + tab + "')?.textContent || '').length > 20");
    const r = await send('Runtime.evaluate', {
      expression: "({visible:getComputedStyle(document.getElementById('tab-" + tab + "')).display!=='none',len:(document.getElementById('tab-" + tab + "').textContent||'').length,title:(document.getElementById('pagetitle')||{}).textContent||''})",
      returnByValue: true,
    });
    const v = r.result && r.result.result && r.result.result.value || {};
    check('tab ' + tab + ' 可切换并渲染', v.visible === true && v.len > 20,
      JSON.stringify(v) + ' title=' + (v.title || ''));
  }
  check('全部 tab 切换后无 JS 异常', events.exceptions.length === 0, events.exceptions.join(' | '));
  const styleAttrs = await send('Runtime.evaluate', {
    expression: "document.querySelectorAll('.main [style], #toast[style]').length",
    returnByValue: true,
  });
  const styleCount = styleAttrs.result && styleAttrs.result.result && styleAttrs.result.result.value;
  check('控制台渲染后无内联 style 属性', styleCount === 0, 'count=' + styleCount);
  const moduleCounts = ['app-dash.js', 'app-leads.js', 'app-solutions.js', 'app-rules.js', 'app-products.js', 'app-logs.js', 'app-settings.js']
    .map(function (f) { return f + '=' + countReq(f); }).join(' ');
  check('失败模块外五个 tab 各只请求一次，方案模块含失败+重试',
    ['app-dash.js', 'app-leads.js', 'app-rules.js', 'app-products.js', 'app-logs.js', 'app-settings.js']
      .every(function (f) { return countReq(f) === 1; }) && countReq('app-solutions.js') >= 2,
    moduleCounts);

  console.log('6b) 配置写操作真实闭环');
  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"rules\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(700);
  const ruleEdit = await send('Runtime.evaluate', {
    expression: `(function(){
      var inp=document.querySelector('input[data-rule="0"][data-rf="test"]');
      var b=document.getElementById('rsave');
      if(!inp||!b)return {found:false};
      inp.value='BROWSER-RULE-SENTINEL|hotel';
      inp.dispatchEvent(new Event('input',{bubbles:true}));
      b.click();
      return {found:true,handler:typeof b.onclick};
    })()`,
    returnByValue: true,
  });
  const rev = ruleEdit.result && ruleEdit.result.result && ruleEdit.result.result.value || {};
  check('规则保存按钮有事件处理器', rev.found === true && rev.handler === 'function', JSON.stringify(rev));
  await sleep(1000);
  const ruleSaved = await send('Runtime.evaluate', {
    expression: `fetch('/api/admin/rules').then(function(r){return r.json();}).then(function(j){return {toast:(document.getElementById('toast')||{}).textContent||'',err:(document.getElementById('rerr')||{}).textContent||'',first:j.rules&&j.rules[0]&&j.rules[0].test};})`,
    awaitPromise: true, returnByValue: true,
  });
  const rsv = ruleSaved.result && ruleSaved.result.result && ruleSaved.result.result.value || {};
  check('规则保存落盘并提示成功',
    /BROWSER-RULE-SENTINEL/.test(rsv.first || '') && /规则已保存/.test(rsv.toast || '') && !rsv.err,
    JSON.stringify(rsv));

  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"settings\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(700);
  const annEdit = await send('Runtime.evaluate', {
    expression: `(function(){
      var on=document.getElementById('annOn'),text=document.getElementById('annText'),b=document.getElementById('annSave');
      if(!on||!text||!b)return {found:false};
      on.checked=true;text.value='BROWSER-SETTINGS-SENTINEL';b.click();
      return {found:true,handler:typeof b.onclick};
    })()`,
    returnByValue: true,
  });
  const aev = annEdit.result && annEdit.result.result && annEdit.result.result.value || {};
  check('设置保存按钮有事件处理器', aev.found === true && aev.handler === 'function', JSON.stringify(aev));
  await sleep(800);
  const settingsSaved = await send('Runtime.evaluate', {
    expression: `fetch('/api/admin/settings').then(function(r){return r.json();}).then(function(j){return {toast:(document.getElementById('toast')||{}).textContent||'',text:j.settings&&j.settings.announcement&&j.settings.announcement.text};})`,
    awaitPromise: true, returnByValue: true,
  });
  const ssv = settingsSaved.result && settingsSaved.result.result && settingsSaved.result.result.value || {};
  check('设置保存落盘并提示成功', ssv.text === 'BROWSER-SETTINGS-SENTINEL' && /公告已更新/.test(ssv.toast || ''), JSON.stringify(ssv));

  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"solutions\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(900);
  const solEdit = await send('Runtime.evaluate', {
    expression: `(function(){
      var inp=document.querySelector('input[data-sol="0"][data-f="name"][data-lg="zh"]');
      var alt=document.querySelector('input[data-sol="0"][data-f="alt"][data-lg="zh"]');
      var b=document.getElementById('solsave');
      if(!inp||!alt||!b)return {found:false};
      alt.value='测试用场景示意图';
      alt.dispatchEvent(new Event('input',{bubbles:true}));
      inp.value='BROWSER-SOL-SENTINEL';
      inp.dispatchEvent(new Event('input',{bubbles:true}));
      b.click();
      return {found:true,handler:typeof b.onclick};
    })()`,
    returnByValue: true,
  });
  const sev = solEdit.result && solEdit.result.result && solEdit.result.result.value || {};
  check('方案保存按钮有事件处理器', sev.found === true && sev.handler === 'function', JSON.stringify(sev));
  await sleep(1000);
  const solSaved = await send('Runtime.evaluate', {
    expression: `fetch('/api/admin/solutions').then(function(r){return r.json();}).then(function(j){return {toast:(document.getElementById('toast')||{}).textContent||'',name:j.solutions[0]?.name?.zh,alt:j.solutions[0]?.alt?.zh,err:(document.getElementById('solerr')||{}).textContent||''};})`,
    awaitPromise: true, returnByValue: true,
  });
  const slv = solSaved.result && solSaved.result.result && solSaved.result.result.value || {};
  check('方案和图片说明保存落盘并提示成功', slv.name === 'BROWSER-SOL-SENTINEL' && slv.alt === '测试用场景示意图' && /场景方案已保存/.test(slv.toast || '') && !slv.err, JSON.stringify(slv));

  console.log('6d) 商品库 tab：预演 / 同步 / 覆盖保存 / 恢复主库值');
  const confirmStub = "window.confirm=function(){return true;};";
  await send('Runtime.evaluate', { expression: confirmStub, returnByValue: true });
  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"products\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(900);
  const prodEmpty = await send('Runtime.evaluate', {
    expression: "({text:(document.getElementById('tab-products')||{}).textContent||'',rows:document.querySelectorAll('#tab-products [data-pact=\"edit\"]').length,dry:!!document.getElementById('psync-dry'),apply:!!document.getElementById('psync-apply'),save:!!document.getElementById('psave')})",
    returnByValue: true,
  });
  const pev2 = prodEmpty.result && prodEmpty.result.result && prodEmpty.result.result.value || {};
  check('商品库 tab 无 base 时提示未接主库、不报错', /未接主库/.test(pev2.text || '') && pev2.rows === 0 && !/加载失败|HTTP 5\d\d/.test(pev2.text || ''), JSON.stringify(pev2).slice(0, 160));
  check('商品库 tab 有同步与保存入口', pev2.dry === true && pev2.apply === true && pev2.save === true);
  await send('Runtime.evaluate', {
    expression: "(function(){var f=document.getElementById('psync-fixture');if(f)f.value='valid';document.getElementById('psync-dry').click();return true;})()",
    returnByValue: true,
  });
  await sleep(1500);
  const dryState = await send('Runtime.evaluate', {
    expression: "fetch('/api/admin/products').then(function(r){return r.json();}).then(function(j){return {out:(document.getElementById('psync-out')||{}).textContent||'',base:j.base};})",
    awaitPromise: true, returnByValue: true,
  });
  const dsv = dryState.result && dryState.result.result && dryState.result.result.value || {};
  check('预演同步显示结果且不落盘', /预演完成/.test(dsv.out || '') && /2 条/.test(dsv.out || '') && dsv.base === null, JSON.stringify(dsv).slice(0, 160));
  await send('Runtime.evaluate', {
    expression: "(function(){document.getElementById('psync-apply').click();return true;})()",
    returnByValue: true,
  });
  await sleep(1800);
  const applied = await send('Runtime.evaluate', {
    expression: "fetch('/api/admin/products').then(function(r){return r.json();}).then(function(j){return {base:j.base,rows:document.querySelectorAll('#tab-products [data-pact=\"edit\"]').length,out:(document.getElementById('psync-out')||{}).textContent||'',hist:(document.getElementById('phistory')||{}).length||0};})",
    awaitPromise: true, returnByValue: true,
  });
  const apv = applied.result && applied.result.result && applied.result.result.value || {};
  check('正式同步后 base 落盘 2 条并刷新列表', !!apv.base && apv.base.count === 2 && apv.rows === 2 && /已写入 base/.test(apv.out || ''), JSON.stringify(apv).slice(0, 160));
  const editProduct = await send('Runtime.evaluate', {
    expression: `(function(){
      var b=document.querySelector('[data-pact="edit"][data-key="sku-reception"]');
      if(!b)return {found:false};
      b.click();
      var inp=document.querySelector('[data-pf="i18n"][data-f="name"][data-lg="zh"]');
      var vis=document.querySelector('[data-pf="visible"]');
      if(!inp||!vis)return {found:true,editor:false};
      inp.value='BROWSER-PRODUCT-SENTINEL';inp.dispatchEvent(new Event('input',{bubbles:true}));inp.dispatchEvent(new Event('change',{bubbles:true}));
      vis.checked=false;vis.dispatchEvent(new Event('change',{bubbles:true}));
      document.getElementById('psave').click();
      return {found:true,editor:true,handler:typeof document.getElementById('psave').onclick};
    })()`,
    returnByValue: true,
  });
  const ee2 = editProduct.result && editProduct.result.result && editProduct.result.result.value || {};
  check('商品编辑器存在且保存按钮有处理器', ee2.found === true && ee2.editor === true, JSON.stringify(ee2));
  await sleep(1400);
  const overrideSaved = await send('Runtime.evaluate', {
    expression: `Promise.all([fetch('/api/admin/products').then(function(r){return r.json();}),fetch('/api/admin/export').then(function(r){return r.json();})]).then(function(a){var j=a[0],e=a[1];var row=j.products.filter(function(p){return p.key==='sku-reception';})[0]||{};return {toast:(document.getElementById('toast')||{}).textContent||'',err:(document.getElementById('perr')||{}).textContent||'',overridden:row.overridden,visible:row.visible,name:row.effective&&row.effective.name&&row.effective.name.zh,patch:row.override,front:(e.products&&e.products.products||[]).map(function(p){return p.id;}).join(',')};})`,
    awaitPromise: true, returnByValue: true,
  });
  const osv = overrideSaved.result && overrideSaved.result.result && overrideSaved.result.result.value || {};
  check('官网差异保存落盘并提示成功',
    osv.overridden === true && osv.visible === false && osv.name === 'BROWSER-PRODUCT-SENTINEL' && !osv.err && /官网差异已保存/.test(osv.toast || ''),
    JSON.stringify(osv));
  check('差异只含改动的字段（name.zh + visible）', !!osv.patch && osv.patch.name && osv.patch.name.zh === 'BROWSER-PRODUCT-SENTINEL' && osv.patch.visible === false && Object.keys(osv.patch).length === 2, JSON.stringify(osv.patch));
  check('同进程前台 effective 立即生效（隐藏条目不出现、免重启）', osv.front === 'P-sku-hotel', 'front=' + (osv.front || ''));
  const restoreProduct = await send('Runtime.evaluate', {
    expression: `(function(){
      var b=document.querySelector('[data-pact="restore"][data-key="sku-reception"]');
      if(!b)return {found:false};
      b.click();
      var s=document.getElementById('psave');
      if(!s)return {found:true,saved:false};
      s.click();
      return {found:true,saved:true};
    })()`,
    returnByValue: true,
  });
  const rp3 = restoreProduct.result && restoreProduct.result.result && restoreProduct.result.result.value || {};
  check('恢复主库值入口存在并触发保存', rp3.found === true && rp3.saved === true, JSON.stringify(rp3));
  await sleep(1400);
  const restored = await send('Runtime.evaluate', {
    expression: `Promise.all([fetch('/api/admin/products').then(function(r){return r.json();}),fetch('/api/admin/logs').then(function(r){return r.json();})]).then(function(a){var j=a[0];var row=j.products.filter(function(p){return p.key==='sku-reception';})[0]||{};return {overridden:row.overridden,visible:row.visible,items:j.overrides.count,audit:JSON.stringify(a[1]).indexOf('products.overrides.save')>=0,syncAudit:JSON.stringify(a[1]).indexOf('products.sync.apply')>=0};})`,
    awaitPromise: true, returnByValue: true,
  });
  const rsv3 = restored.result && restored.result.result && restored.result.result.value || {};
  check('恢复主库值后该条覆盖清空、前台恢复显示', rsv3.overridden === false && rsv3.visible === true && rsv3.items === 0, JSON.stringify(rsv3));
  check('商品库写操作进操作日志', rsv3.audit === true && rsv3.syncAudit === true, JSON.stringify(rsv3));
  const prodCsp = await send('Runtime.evaluate', {
    expression: "({csp:window.__csp||[],attrs:document.querySelectorAll('#tab-products [onclick],[onchange],[oninput],[style]').length})",
    returnByValue: true,
  });
  const pcv = prodCsp.result && prodCsp.result.result && prodCsp.result.result.value || {};
  check('商品库 tab 无 CSP violation、无内联事件/样式', Array.isArray(pcv.csp) && pcv.csp.length === 0 && pcv.attrs === 0, JSON.stringify(pcv));
  check('商品库写操作无 JS 异常', events.exceptions.length === 0, events.exceptions.join(' | '));
  check('商品库模块只请求一次', countReq('app-products.js') === 1, 'products=' + countReq('app-products.js'));

  console.log('6c) 备份文件选择、取消与导入重载');
  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"settings\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(700);
  const exportResult = await send('Runtime.evaluate', {
    expression: "fetch('/api/admin/export').then(function(r){return r.text();})",
    awaitPromise: true, returnByValue: true,
  });
  const exportText = exportResult.result && exportResult.result.result && exportResult.result.result.value || '';
  let importBackup = null;
  try { importBackup = JSON.parse(exportText); } catch (e) { /* checked below */ }
  check('后台导出可用于导入备份', !!(importBackup && importBackup.settings && importBackup.leads), 'bytes=' + String(exportText).length);
  if (importBackup) {
    importBackup.settings = importBackup.settings || {};
    importBackup.settings.announcement = { enabled: true, text: 'BROWSER-IMPORT-SENTINEL' };
    importPath = path.join(os.tmpdir(), 'sm-import-' + process.pid + '-' + Date.now() + '.json');
    fs.writeFileSync(importPath, JSON.stringify(importBackup));
  }
  await send('DOM.enable');
  const doc = await send('DOM.getDocument', { depth: -1 });
  const fileInput = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#impfile' });
  const fileNodeId = fileInput.result && fileInput.result.nodeId;
  check('导入控件存在于设置页', !!fileNodeId, 'nodeId=' + fileNodeId);
  await send('Runtime.evaluate', {
    expression: "window.__importConfirm=false;window.__importConfirmMsg='';window.confirm=function(m){window.__importConfirm=true;window.__importConfirmMsg=String(m||'');return false;};",
    returnByValue: true,
  });
  if (fileNodeId) await send('DOM.setFileInputFiles', { files: [importPath], nodeId: fileNodeId });
  await sleep(600);
  const cancelled = await send('Runtime.evaluate', {
    expression: "fetch('/api/admin/settings').then(function(r){return r.json();}).then(function(j){return {confirm:!!window.__importConfirm,msg:window.__importConfirmMsg||'',input:(document.getElementById('impfile')||{}).value||'',text:j.settings&&j.settings.announcement&&j.settings.announcement.text};})",
    awaitPromise: true, returnByValue: true,
  });
  const cv = cancelled.result && cancelled.result.result && cancelled.result.result.value || {};
  check('导入前必须确认且取消不写数据', cv.confirm === true && /覆盖/.test(cv.msg || '') && cv.input === '' && cv.text === 'BROWSER-SETTINGS-SENTINEL', JSON.stringify(cv));
  await send('Runtime.evaluate', {
    expression: "window.__importConfirm=false;window.confirm=function(){window.__importConfirm=true;return true;};",
    returnByValue: true,
  });
  if (fileNodeId) await send('DOM.setFileInputFiles', { files: [importPath], nodeId: fileNodeId });
  await sleep(600);
  /* 导入 POST 的响应时间在 CI 上会抖动；900ms 后页面会 reload，
     所以这里轮询“导入完成”提示，而不是用固定 600ms 去赌响应已回来。 */
  let iv = {};
  for (let i = 0; i < 20; i++) {
    const importing = await send('Runtime.evaluate', {
      expression: "({confirm:!!window.__importConfirm,msg:(document.getElementById('impmsg')||{}).textContent||''})",
      returnByValue: true,
    });
    iv = importing.result && importing.result.result && importing.result.result.value || {};
    if (/导入完成/.test(iv.msg || '')) break;
    await sleep(50);
  }
  check('确认后导入请求并显示完成提示', iv.confirm === true && /导入完成/.test(iv.msg || ''), JSON.stringify(iv));
  await sleep(1500);
  const reloaded = await send('Runtime.evaluate', {
    expression: "({path:location.pathname,type:(performance.getEntriesByType('navigation')[0]||{}).type||'',shell:!!document.querySelector('.shell')})",
    returnByValue: true,
  });
  const rlv = reloaded.result && reloaded.result.result && reloaded.result.result.value || {};
  check('导入成功后整页重载', rlv.path === '/admin' && rlv.type === 'reload' && rlv.shell === true, JSON.stringify(rlv));
  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"settings\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(800);
  const importedUi = await send('Runtime.evaluate', {
    expression: "({text:(document.getElementById('annText')||{}).value||'',err:(document.getElementById('annErr')||{}).textContent||''})",
    returnByValue: true,
  });
  const iuv = importedUi.result && importedUi.result.result && importedUi.result.result.value || {};
  check('重载后设置页显示导入值', iuv.text === 'BROWSER-IMPORT-SENTINEL' && !iuv.err, JSON.stringify(iuv));

  await send('Runtime.evaluate', {
    expression: "(function(){var t=document.querySelector('[data-tab=\"settings\"]');if(t)t.click();return !!t;})()",
    returnByValue: true,
  });
  await sleep(500);
  const pwEdit = await send('Runtime.evaluate', {
    expression: `(function(){
      var b=document.getElementById('pwsave'),o=document.getElementById('pwold'),n=document.getElementById('pwnew'),n2=document.getElementById('pwnew2');
      if(!b||!o||!n||!n2)return {found:false};
      o.value='${PASSWORD}';n.value='BrowserPass-67890';n2.value='BrowserPass-67890';
      b.click();
      return {found:true,handler:typeof b.onclick};
    })()`,
    returnByValue: true,
  });
  const pev = pwEdit.result && pwEdit.result.result && pwEdit.result.result.value || {};
  check('修改口令按钮有事件处理器', pev.found === true && pev.handler === 'function', JSON.stringify(pev));
  await sleep(1200);
  const pwState = await send('Runtime.evaluate', {
    expression: "({path:location.pathname,toast:(document.getElementById('toast')||{}).textContent||'',err:(document.getElementById('pwerr')||{}).textContent||''})",
    returnByValue: true,
  });
  const psv = pwState.result && pwState.result.result && pwState.result.result.value || {};
  check('修改口令成功后回到登录页', psv.path === '/admin/login', JSON.stringify(psv));
  const newLogin = await send('Runtime.evaluate', {
    expression: `fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'BrowserPass-67890'})}).then(function(r){return r.status;})`,
    awaitPromise: true, returnByValue: true,
  });
  const nlv = newLogin.result && newLogin.result.result && newLogin.result.result.value;
  check('新口令可以重新登录', nlv === 200, 'status=' + nlv);
  const writeCsp = await send('Runtime.evaluate', {
    expression: "({csp:window.__csp||[],exceptions:0})",
    returnByValue: true,
  });
  const wcv = writeCsp.result && writeCsp.result.result && writeCsp.result.result.value || {};
  check('配置写操作无 CSP violation', Array.isArray(wcv.csp) && wcv.csp.length === 0, JSON.stringify(wcv.csp));
  check('配置写操作无 JS 异常', events.exceptions.length === 0, events.exceptions.join(' | '));

  console.log('7) 公共首页 CSP 与地图延迟');
  const homeRes = await fetch(BASE + '/');
  const homeCsp = homeRes.headers.get('content-security-policy') || '';
  check('公共首页 CSP 的 style-src 收为 self', /style-src 'self'/.test(homeCsp) && !/style-src[^;]*unsafe-inline/.test(homeCsp), homeCsp.slice(0, 140));
  check('公共首页仍允许 self 脚本', /script-src 'self'/.test(homeCsp), homeCsp.slice(0, 100));

  events.exceptions.length = 0;
  events.logs.length = 0;
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(1800);
  const pub = await send('Runtime.evaluate', {
    expression: "(function(){var b=document.querySelector('#mapHost .wm-band');var h=document.querySelector('#mapHost .wm-hub');var a=document.querySelector('#mapHost .wm-arc');return {svg:!!document.querySelector('#mapHost svg'),bands:document.querySelectorAll('#mapHost .wm-band').length,hubs:document.querySelectorAll('#mapHost .wm-hub').length,arcs:document.querySelectorAll('#mapHost .wm-arc').length,bd:b?getComputedStyle(b).getPropertyValue('--bd').trim():'',ad:h?getComputedStyle(h).getPropertyValue('--ad').trim():'',arcAd:a?getComputedStyle(a).getPropertyValue('--ad').trim():'',csp:window.__csp||[]};})()",
    returnByValue: true,
  });
  const pv = pub.result && pub.result.result && pub.result.result.value || {};
  check('公共首页地图 SVG 已挂载', pv.svg === true && pv.bands > 0 && pv.hubs > 0 && pv.arcs > 0, JSON.stringify(pv));
  check('地图 band/hub/arc 的延迟变量已写入', /ms$/.test(pv.bd || '') && /ms$/.test(pv.ad || '') && /ms$/.test(pv.arcAd || ''), JSON.stringify({ bd: pv.bd, ad: pv.ad, arcAd: pv.arcAd }));
  check('公共首页无 CSP violation', Array.isArray(pv.csp) && pv.csp.length === 0, JSON.stringify(pv.csp));
  check('公共首页无 CSP 日志', events.logs.length === 0, events.logs.join(' | '));
  const directory = await send('Runtime.evaluate', {
    expression: `(() => {
      const market = document.querySelector('#projectMarket');
      market.value = 'US';
      market.dispatchEvent(new Event('change'));
      const ids = Array.from(document.querySelectorAll('#solTrack article'), card => card.dataset.card);
      const buttons = Array.from(document.querySelectorAll('.directory button[data-flow]'));
      const questions = buttons.map(button => {
        button.click();
        return document.querySelector('#summonForm label').textContent;
      });
      document.querySelector('#solTrack [data-card="skills"] button').click();
      document.querySelector('#summonInput').value = 'G1 demo';
      document.querySelector('#directAdvisorBtn').click();
      return {
        ids, count: buttons.length,
        valid: questions.every(q => q && !q.includes('directory.')),
        source: window.__smSource, text: document.querySelector('#contactForm textarea').value
      };
    })()`,
    returnByValue: true,
  });
  const service = directory.result?.result?.value || {};
  check('美区首发场景按项目优先级排列', service.ids?.join(',') === 'events,enterprise,skills,education');
  check('服务与行业入口都有首问', service.count === 17 && service.valid);
  check('技能咨询带入地区、来源和用户回答', service.source === 'card:skills:US' && service.text?.includes('G1 demo'));

  console.log('6f) 卡 02：自由提问与服务首问交接 / 防叠加 / 改口清 ref / 草稿隔离 / 实际请求');
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(1200);
  const c02Zh = await send('Runtime.evaluate', {
    expression: `(async () => {
      const sent = [];
      const origFetch = window.fetch.bind(window);
      window.fetch = async (url, init) => {
        if (String(url).includes('/api/contact')) {
          const body = JSON.parse(init && init.body || '{}');
          const res = await origFetch(url, init);
          sent.push({ status: res.status, body });
          return res;
        }
        return origFetch(url, init);
      };
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      const market = document.querySelector('#projectMarket');
      market.value = 'global';
      market.dispatchEvent(new Event('change'));
      const sIn = document.querySelector('#summonInput');
      sIn.value = '上海展位需要一台人形机器人讲解两天';
      sIn.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#summonBtn').click();
      await wait(3200);
      const oldRef = (document.querySelector('#resultId') || {}).textContent.trim();

      document.querySelector('.hero__cta [data-open-contact]').click();
      await wait(350);
      const m1 = document.querySelector('#contactForm textarea[name="message"]').value;
      document.querySelector('.modal__x').click();
      await wait(450);

      document.querySelector('.hero__cta [data-open-contact]').click();
      await wait(350);
      const m2 = document.querySelector('#contactForm textarea[name="message"]').value;
      document.querySelector('.modal__x').click();
      await wait(450);

      // 改口后旧 ref 应被清除且不混入旧预填
      sIn.value = '改为深圳商场开业活动';
      sIn.dispatchEvent(new Event('input', { bubbles: true }));
      const staleShown = document.querySelector('#summonResult').classList.contains('is-shown');
      document.querySelector('.hero__cta [data-open-contact]').click();
      await wait(350);
      const mRev = document.querySelector('#contactForm textarea[name="message"]').value;

      // 用户手改补充后重开保留且不叠加
      const f = document.querySelector('#contactForm');
      const ta = f.querySelector('textarea[name="message"]');
      ta.value = ta.value + '\\n补充：预算待确认';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('.modal__x').click();
      await wait(450);
      document.querySelector('.hero__cta [data-open-contact]').click();
      await wait(350);
      const mEdited = ta.value;

      // 实际提交自由提问表单
      f.querySelector('[name="name"]').value = 'C02 Free ZH';
      f.querySelector('[name="email"]').value = 'c02-free-zh@example.com';
      f.querySelector('button[type="submit"]').click();
      await wait(700);
      const freeReq = sent[sent.length - 1];

      // 合作伙伴表单独立不串草稿，并独立提交
      document.querySelector('[data-open-partner]').click();
      await wait(350);
      const partnerEmpty = ta.value === '';
      f.querySelector('[name="name"]').value = 'C02 Partner';
      f.querySelector('[name="email"]').value = 'c02-partner@example.com';
      ta.value = '我们可以提供上海本地交付';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.querySelector('button[type="submit"]').click();
      await wait(700);
      const partnerReq = sent[sent.length - 1];

      // 切换另一场景不串直接联系草稿，直接联系独立提交
      document.querySelector('.directory [data-flow="events"]').click();
      sIn.value = '展会三天互动';
      document.querySelector('#directAdvisorBtn').click();
      await wait(350);
      const eventsMsg = ta.value;
      document.querySelector('.modal__x').click();
      await wait(450);
      document.querySelector('.nav__cta[data-open-contact]').click();
      await wait(350);
      // 此时选中的是 events，清回自由空态再测直接联系
      document.querySelector('.modal__x').click();
      await wait(450);
      document.querySelector('#serviceContext button').click();
      sIn.value = '';
      sIn.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('.nav__cta[data-open-contact]').click();
      await wait(350);
      const directEmpty = ta.value === '';
      f.querySelector('[name="name"]').value = 'C02 Direct';
      f.querySelector('[name="email"]').value = 'c02-direct@example.com';
      ta.value = 'A'.repeat(2001);
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.querySelector('button[type="submit"]').click();
      await wait(700);
      const tooLongReq = sent[sent.length - 1];
      const tooLongState = {
        hidden: document.querySelector('#formErr').hidden,
        err: document.querySelector('#formErr').textContent,
        modalHidden: document.querySelector('#modal').hidden,
        len: ta.value.length,
      };
      // 精简后同一直接联系表单正常提交
      ta.value = '直接联系简短需求';
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.querySelector('button[type="submit"]').click();
      await wait(700);
      const directOkReq = sent[sent.length - 1];

      return { oldRef, m1, m2, staleShown, mRev, mEdited, freeReq, partnerEmpty, partnerReq, eventsMsg, directEmpty, tooLongReq, tooLongState, directOkReq };
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  const cz = c02Zh.result?.result?.value || {};
  check('中文自由提问带入原话、地区与参考编号', /上海展位/.test(cz.m1 || '') && /项目地区/.test(cz.m1 || '') && cz.m1?.includes(cz.oldRef), cz.m1);
  check('自由提问重开不叠加摘要', cz.m2 === cz.m1);
  check('改口后隐藏旧结果并清除旧 ref/旧预填', cz.staleShown === false && /改为深圳商场开业活动/.test(cz.mRev || '') && !cz.mRev?.includes(cz.oldRef) && !/上海展位/.test(cz.mRev || ''), cz.mRev);
  check('手改补充后重开保留且不叠加', /预算待确认/.test(cz.mEdited || '') && (cz.mEdited || '').split('改为深圳商场开业活动').length === 2);
  check('自由提问最终请求携带 source/lang/message', cz.freeReq?.status === 202 && cz.freeReq?.body?.source === 'free:global' && cz.freeReq?.body?.lang === 'zh' && /改为深圳商场开业活动/.test(cz.freeReq?.body?.message || ''), JSON.stringify(cz.freeReq));
  check('合作伙伴表单不串草稿且可独立提交', cz.partnerEmpty === true && cz.partnerReq?.status === 202 && cz.partnerReq?.body?.kind === 'partner' && cz.partnerReq?.body?.source === 'partner', JSON.stringify(cz.partnerReq));
  check('另一场景与直接联系不串草稿', /展会三天互动/.test(cz.eventsMsg || '') && cz.directEmpty === true);
  check('超 2000 字返回 400 并保留草稿提示', cz.tooLongReq?.status === 400 && cz.tooLongState?.hidden === false && /2000/.test(cz.tooLongState?.err || '') && cz.tooLongState?.modalHidden === false && cz.tooLongState?.len === 2001, JSON.stringify(cz.tooLongState));
  check('直接联系缩短后可独立提交', cz.directOkReq?.status === 202 && cz.directOkReq?.body?.source === 'cta' && cz.directOkReq?.body?.message === '直接联系简短需求', JSON.stringify(cz.directOkReq));

  await send('Page.navigate', { url: BASE + '/en/' });
  await sleep(1000);
  const c02En = await send('Runtime.evaluate', {
    expression: `(async () => {
      const sent = [];
      const origFetch = window.fetch.bind(window);
      window.fetch = async (url, init) => {
        if (String(url).includes('/api/contact')) {
          const body = JSON.parse(init && init.body || '{}');
          const res = await origFetch(url, init);
          sent.push({ status: res.status, body });
          return res;
        }
        return origFetch(url, init);
      };
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      document.querySelector('.directory [data-flow="skills"]').click();
      document.querySelector('#summonInput').value = 'Have G1, need English booth guide';
      document.querySelector('#directAdvisorBtn').click();
      await wait(350);
      const f = document.querySelector('#contactForm');
      f.querySelector('[name="name"]').value = 'C02 EN';
      f.querySelector('[name="email"]').value = 'c02-en@example.com';
      f.querySelector('button[type="submit"]').click();
      await wait(700);
      return sent[sent.length - 1];
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  const ce = c02En.result?.result?.value || {};
  check('英文技能咨询实际请求正确', ce?.status === 202 && ce?.body?.lang === 'en' && /^directory:skills:/.test(ce?.body?.source || '') && /Skill upgrades/.test(ce?.body?.message || '') && /Have G1, need English booth guide/.test(ce?.body?.message || ''), JSON.stringify(ce));

  await send('Page.navigate', { url: BASE + '/ja/' });
  await sleep(1000);
  const c02Ja = await send('Runtime.evaluate', {
    expression: `(async () => {
      const sent = [];
      const origFetch = window.fetch.bind(window);
      window.fetch = async (url, init) => {
        if (String(url).includes('/api/contact')) {
          const body = JSON.parse(init && init.body || '{}');
          const res = await origFetch(url, init);
          sent.push({ status: res.status, body });
          return res;
        }
        return origFetch(url, init);
      };
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      document.querySelector('.directory [data-flow="cleaning"]').click();
      document.querySelector('#summonInput').value = '東京のオフィスビル清掃';
      document.querySelector('#directAdvisorBtn').click();
      await wait(350);
      const f = document.querySelector('#contactForm');
      f.querySelector('[name="name"]').value = 'C02 JA';
      f.querySelector('[name="email"]').value = 'c02-ja@example.com';
      f.querySelector('button[type="submit"]').click();
      await wait(700);
      return sent[sent.length - 1];
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  const cj = c02Ja.result?.result?.value || {};
  check('日文清洁咨询实际请求正确', cj?.status === 202 && cj?.body?.lang === 'ja' && /^directory:cleaning:/.test(cj?.body?.source || '') && /業務清掃/.test(cj?.body?.message || '') && /東京のオフィスビル清掃/.test(cj?.body?.message || ''), JSON.stringify(cj));

  console.log('6g) 探索服务 × 小召 AI 多轮闭环 & FAQ 分类筛选');
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(1000);
  const advisorAndFaq = await send('Runtime.evaluate', {
    expression: `(async () => {
      const wait = (ms) => new Promise(r => setTimeout(r, ms));
      document.querySelector('.directory [data-flow="rent"]').click();
      const sIn = document.querySelector('#summonInput');
      sIn.value = '上海展位需要2台G1租赁3天';
      sIn.dispatchEvent(new Event('input', { bubbles: true }));
      const btnText = document.querySelector('#summonBtn span').textContent.trim();
      const directVisible = !document.querySelector('#serviceDirectBar').hidden;
      document.querySelector('#summonBtn').click();
      await wait(3500);
      const box = document.querySelector('#advisorBox');
      const boxText = box ? box.textContent : '';
      const hasRawKey = /durationDays:|"status":|\\{\\"/.test(boxText);
      const hasNatLabels = /城市：/.test(boxText) && /台数：/.test(boxText) && /周期：/.test(boxText);
      const hasSteps = !!document.querySelector('#advisorBox .advisor-steps li');
      const hasCosts = !!document.querySelector('#advisorBox .advisor-costs li');
      const bgColor = box ? getComputedStyle(box).backgroundImage : '';

      // FAQ 筛选测试
      const tabs = Array.from(document.querySelectorAll('.faq__tab'));
      const pricingTab = document.querySelector('.faq__tab[data-faq-filter="pricing"]');
      pricingTab.click();
      const visiblePricing = Array.from(document.querySelectorAll('.faq__item')).filter(el => !el.hidden).length;
      document.querySelector('.faq__tab[data-faq-filter="all"]').click();
      const visibleAll = Array.from(document.querySelectorAll('.faq__item')).filter(el => !el.hidden).length;

      return {
        btnText, directVisible, boxTextLen: boxText.length, hasRawKey, hasNatLabels, hasSteps, hasCosts,
        tabsCount: tabs.length, visiblePricing, visibleAll, csp: window.__csp || [], bgColor,
      };
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  const af = advisorAndFaq.result?.result?.value || {};
  check('选分类后主按钮保持生成方案且提供直联入口', af.btnText === '生成方案' && af.directVisible === true, JSON.stringify({ btnText: af.btnText, directVisible: af.directVisible }));
  check('小召原地生成多轮初案并映射自然中文标签', af.boxTextLen > 40 && af.hasNatLabels === true && af.hasRawKey === false, JSON.stringify({ len: af.boxTextLen, nat: af.hasNatLabels, raw: af.hasRawKey }));
  check('小召亮色卡片展示 P3 分项费用与建议步骤', af.hasSteps === true && af.hasCosts === true, JSON.stringify({ steps: af.hasSteps, costs: af.hasCosts }));
  check('FAQ 分类筛选切换正确（全部 16 / 费用与租期 3）', af.tabsCount === 4 && af.visiblePricing === 3 && af.visibleAll === 16, JSON.stringify({ tabs: af.tabsCount, pricing: af.visiblePricing, all: af.visibleAll }));
  check('交互后无 CSP violation', Array.isArray(af.csp) && af.csp.length === 0, JSON.stringify(af.csp));

  await checkAdvisor({ send, check, base: BASE, root: ROOT });
  await send('Page.navigate', { url: BASE + '/admin' });
  await sleep(1300);
  const sceneEditor = await send('Runtime.evaluate', {
    expression: String.raw`(async () => {
      const q = s => document.querySelector(s);
      const until = async (ready, why) => {
        for (let n = 0; n < 100; n++) {
          if (ready()) return;
          await new Promise(r => setTimeout(r, 45));
        }
        throw new Error(why);
      };
      const field = key => q('[data-scene-field="' + key + '"]');
      const action = key => q('[data-scene-action="' + key + '"]');
      const notice = () => q('[data-scene-feedback]')?.textContent || '';
      const active = async () => (await (await fetch('/api/admin/advisor/knowledge')).json()).active?.scenes || [];
      q('[data-tab="rules"]').click();
      await until(() => q('[data-asub="agent"]'), '缺小召后台工作台');
      q('[data-asub="agent"]').click();
      q('#advKnowledgeLoad').click();
      await until(() => field('id'), '无场景编辑表单');
      field('id').value = 'browser-cleaning-1';
      field('flow').value = 'cleaning';
      field('cardId').value = 'cleaning';
      field('candidate').selectedIndex = 1;
      if (!field('candidate').value) throw new Error('缺测试设备选项');
      for (const lang of ['zh', 'en', 'ja']) field('goal-' + lang).value = 'Fixture ' + lang;
      field('steps-zh').value = '确认地材';
      field('steps-en').value = 'Inspect flooring';
      action('preview').click();
      await until(() => notice().includes('三语'), '没有定位缺译错误');
      field('steps-ja').value = '床材を確認';
      action('draft').click();
      await until(() => notice() === '草稿已保存。', '没有保存草稿');
      if ((await active()).some(s => s.id === 'browser-cleaning-1')) throw new Error('草稿提前生效');
      q('#advKnowledgeLoad').click();
      await until(() => field('pick')?.querySelector('option[value="browser-cleaning-1"]'), '重新加载没有草稿');
      field('pick').value = 'browser-cleaning-1';
      field('pick').dispatchEvent(new Event('change'));
      if (field('steps-ja').value !== '床材を確認') throw new Error('草稿未还原');
      const originalConfirm = window.confirm;
      try {
        window.confirm = () => true;
        action('publish').click();
        await until(() => notice() === '在线场景已更新。', '未发布场景');
        if (!(await active()).some(s => s.id === 'browser-cleaning-1')) throw new Error('已发布场景没有生效');
        action('revoke').click();
        await until(() => notice() === '在线场景已更新。', '未撤回场景');
        if ((await active()).some(s => s.id === 'browser-cleaning-1')) throw new Error('撤回后仍活跃');
      } finally { window.confirm = originalConfirm; }
      return '选设备、三语校验、保存重载、发布与撤回';
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  check('后台现场编辑一份场景资料', typeof sceneEditor.result?.result?.value === 'string',
    sceneEditor.result?.exceptionDetails?.exception?.description || sceneEditor.result?.result?.value);
  await checkVersionedPlans({ send, check, base: BASE });
  }
  check('公共首页无 JS 异常', events.exceptions.length === 0, events.exceptions.join(' | '));

  if (fail.length) {
    console.error('✗ 后台浏览器回归失败 ' + fail.length + ' 项');
    process.exitCode = 1;
  } else {
    console.log('✅ 后台浏览器回归通过（ES module + 首屏懒加载 + tab 失败隔离/重试 + CSP nonce + HSTS + 登录 + SPA 挂载 + 配置写操作/备份导入 + 公共首页 CSP/地图）');
  }
} catch (e) {
  console.error('✗ 后台浏览器回归异常：' + (e && e.message));
  process.exitCode = 1;
} finally {
  try { if (closeDevTools) closeDevTools(); } catch (e) { /* noop */ }
  try { if (chrome) chrome.kill(); } catch (e) { /* noop */ }
  try { if (profile) fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* noop */ }
  try { server.kill(); } catch (e) { /* noop */ }
  if (importPath) { try { fs.rmSync(importPath, { force: true }); } catch (e) { /* noop */ } }
  await sleep(150);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* noop */ }
}
