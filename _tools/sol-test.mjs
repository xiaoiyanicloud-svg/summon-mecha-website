/**
 * _tools/sol-test.mjs — 后台场景方案编辑器端到端验证
 * 登录 → 切到「场景方案」→ 校验卡片数/徽标/预览 → 截图
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9700 + Math.floor(Math.random() * 200);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mecha-soltest-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--mute-audio', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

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

let id = 0;
const send = (method, params = {}) => {
  const mid = ++id;
  ws.send(JSON.stringify({ id: mid, method, params }));
  return new Promise((resolve, reject) => {
    const onMsg = (raw) => {
      const m = JSON.parse(raw.data.toString());
      if (m.id === mid) { ws.removeEventListener('message', onMsg); m.error ? reject(new Error(method + ': ' + JSON.stringify(m.error))) : resolve(m.result); }
    };
    ws.addEventListener('message', onMsg);
  });
};
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.result.exceptionDetails.exception));
  return r.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://localhost:8788/admin/login' });
await sleep(2000);

/* 登录（fetch 不触发跳转，保住上下文） */
const login = await evalJs(`fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'summon2026'})}).then(r=>r.status)`);
if (login !== 200) throw new Error('登录失败: ' + login);

/* 带会话进入后台并切到场景方案 */
await send('Page.navigate', { url: 'http://localhost:8788/admin' });
await sleep(1800);
await evalJs(`document.querySelector('[data-tab="solutions"]').click()`);
await sleep(1000);

/* 场景方案 */
await evalJs(`document.querySelector('[data-tab="solutions"]').click()`);
await sleep(900);
const sol = await evalJs(`JSON.stringify({cards:document.querySelectorAll('#tab-solutions fieldset').length, badge:document.querySelector('[data-solmiss]') && document.querySelector('[data-solmiss]').textContent, previews:document.querySelectorAll('#tab-solutions [data-prev]').length, side:!!document.querySelector('.side'), title:document.getElementById('pagetitle').textContent})`);
console.log('SOLUTIONS:', sol);
await evalJs(`document.querySelector('#tab-solutions').scrollIntoView()`);
await sleep(400);
let shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.shots/sol-editor.png', Buffer.from(shot.data, 'base64'));

/* 操作日志 */
await evalJs(`document.querySelector('[data-tab="logs"]').click()`);
await sleep(700);
const logs = await evalJs(`JSON.stringify({rows:Math.max(0,document.querySelectorAll('#tab-logs tr').length-1), sample:(document.querySelectorAll('#tab-logs tr')[1]||{textContent:''}).textContent.slice(0,44), title:document.getElementById('pagetitle').textContent})`);
console.log('LOGS:', logs);
shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.shots/logs-page.png', Buffer.from(shot.data, 'base64'));

/* 推荐规则：结构化编辑器 + 测试台 */
await evalJs("document.querySelector('[data-tab=rules]').click()"); await sleep(800);
const rules = await evalJs('(function(){ var rl=document.getElementById("rlist"); try{ return JSON.stringify({rlExists:!!rl, rlLen:rl?rl.innerHTML.length:0, cards:document.querySelectorAll("#rlist fieldset").length, inputs:document.querySelectorAll("#rlist [data-rule]").length, tabVis:document.getElementById("tab-rules").style.display, tabHTML:document.getElementById("tab-rules").innerHTML.slice(0,200), hint:(document.querySelector("#tab-rules .hint")||{textContent:""}).textContent.slice(0,40)}); }catch(e){ return "ERR:"+e.message; } })()');
console.log('RULES:', rules);
await evalJs("document.getElementById('rtneed').value='我需要机器人用于迪拜酒店接待'; document.getElementById('rtest').click()"); await sleep(600);
const rtest = await evalJs("JSON.stringify({out:document.getElementById('rtout').textContent.slice(0,60)})");
console.log('RTEST:', rtest);
shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.shots/rules-page.png', Buffer.from(shot.data, 'base64'));

/* 扩展配置：改密卡 + 信任结构化编辑器 */
await evalJs(`document.querySelector('[data-tab="settings"]').click()`);
await sleep(800);
const set = await evalJs(`JSON.stringify({pwcard:!!document.getElementById('pwsave'), groups:['credential','verify','cases','team'].map(function(g){return !!document.getElementById('tbody-'+g);}), entityField:!!document.getElementById('te_legalName'), tjsonGone:!document.getElementById('tjson'), title:document.getElementById('pagetitle').textContent})`);
console.log('SETTINGS:', set);
await evalJs(`document.getElementById('trustedit').scrollIntoView()`);
await sleep(400);
shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('.shots/settings-page.png', Buffer.from(shot.data, 'base64'));
const state = 'ok';

ws.close();
chrome.kill();
try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* best effort */ }
