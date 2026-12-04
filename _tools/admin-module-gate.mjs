#!/usr/bin/env node
/* admin-module-gate.mjs — 后台客户端 ES module 依赖图门禁
   ─────────────────────────────────────────────────────────────
   1. 控制台 HTML 只加载 app.js 一个 module 入口；
   2. app.js 只静态 import core，七个 tab 模块按需动态 import，并继承入口 ?v= 版本；
   3. 模块加载失败只在当前 tab 显示错误面板和重试按钮，不把整个控制台打空；
   4. 每个 tab 模块显式 import core，并 export renderX；
   5. 客户端脚本不再挂 window.__ 函数，模块边界不靠全局变量；
   行为由 admin-browser.mjs（真实 Chrome）与 admin-inline-gate 兜底。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const uiSrc = read('server/admin-ui.js');
const appSrc = read('server/admin-ui/app.js');
const tabs = [
  ['app-dash.js', 'renderDash'],
  ['app-leads.js', 'renderLeads'],
  ['app-solutions.js', 'renderSolutions'],
  ['app-rules.js', 'renderRules'],
  ['app-products.js', 'renderProducts'],
  ['app-logs.js', 'renderLogs'],
  ['app-settings.js', 'renderSettings'],
];
const tabSrcs = tabs.map(function (t) { return { file: t[0], render: t[1], src: read('server/admin-ui/' + t[0]) }; });
const clientSrcs = fs.readdirSync(path.join(ROOT, 'server', 'admin-ui'))
  .filter(function (f) { return f.endsWith('.js'); })
  .map(function (f) { return { file: f, src: read('server/admin-ui/' + f) }; });

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

check('后台控制台脚本带 type="module"', /type="module"/.test(uiSrc));
check('控制台只引用 /admin/app.js 入口', uiSrc.includes('/admin/app.js') &&
  ['app-dash.js', 'app-leads.js', 'app-solutions.js', 'app-rules.js', 'app-products.js', 'app-logs.js', 'app-settings.js']
    .every(function (f) { return !uiSrc.includes('/admin/' + f); }) &&
  !/src="\/admin\/app-core\.js"/.test(uiSrc));
check('app.js 是 ES module（含 import）', /^import\s/m.test(appSrc));
check('app.js import app-core.js', /from\s+['"]\.\/app-core\.js['"]/.test(appSrc));
check('app.js 不静态 import 七个 tab 模块',
  !/^import\s+[^;]*from\s+['"]\.\/app-(dash|leads|solutions|rules|products|logs|settings)\.js['"]/m.test(appSrc));
check('app.js 动态 import 七个 tab 模块', tabs.every(function (t) {
  return new RegExp("import\\(\\s*assetUrl\\(\\s*['\"]" + t[0].replace('.', '\\.') + "['\"]\\s*(?:,\\s*retry)?\\)\\s*\\)").test(appSrc);
}));
check('app.js 动态 import 继承入口版本', /import\.meta\.url/.test(appSrc) && /searchParams\.get\(['"]v['"]\)/.test(appSrc) && /function assetUrl\(/.test(appSrc));
check('app.js 模块加载失败进入当前 tab 错误面板', /showTabError\(tab, e\)/.test(appSrc) && /class="tab-error"/.test(appSrc));
check('app.js 错误面板有非内联重试按钮', /data-retry-tab/.test(appSrc) && /addEventListener\('click'/.test(appSrc));
check('app.js 重试请求带 retry 参数', /function assetUrl\(file,retry\)/.test(appSrc) && /attempts\[tab\]/.test(appSrc) && /LOADERS\[tab\]\(n>1\?n:0\)/.test(appSrc));
check('七个 tab 模块都 import app-core.js', tabSrcs.every(function (t) { return /from\s+['"]\.\/app-core\.js['"]/.test(t.src); }));
check('七个 tab 模块都 export renderX', tabSrcs.every(function (t) { return new RegExp('export\\s+function\\s+' + t.render + '\\s*\\(').test(t.src); }));
const rulesSrc = tabSrcs.filter(function (t) { return t.file === 'app-rules.js'; })[0].src;
check('app-rules.js 导入 toast（保存成功提示不抛 ReferenceError）',
  /import\s*\{[^}]*\btoast\b[^}]*\}\s*from\s*['"]\.\/app-core\.js['"]/.test(rulesSrc));
const settingsSrc = tabSrcs.filter(function (t) { return t.file === 'app-settings.js'; })[0].src;
check('app-settings.js 绑定修改口令按钮', /getElementById\('pwsave'\)\.onclick\s*=/.test(settingsSrc));
check('app-settings.js 修改口令调用后端并回登录页',
  /\/api\/admin\/password/.test(settingsSrc) && /location\.href\s*=\s*['"]\/admin\/login['"]/.test(settingsSrc));
check('app-settings.js 导入成功后整页重载', /location\.reload\(\)/.test(settingsSrc));
check('app-settings.js 导入取消或失败清空文件输入', /input\.value\s*=\s*['"]{2}/.test(settingsSrc));
check('app.js 引用七个 renderX', tabs.every(function (t) { return appSrc.includes(t[1]); }),
  tabs.filter(function (t) { return !appSrc.includes(t[1]); }).map(function (t) { return t[1]; }).join(',') || 'all');
check('客户端脚本不再挂 window.__ 函数', clientSrcs.every(function (f) { return !/window\.__/.test(f.src); }),
  clientSrcs.filter(function (f) { return /window\.__/.test(f.src); }).map(function (f) { return f.file; }).join(',') || clientSrcs.length + ' 个文件');
check('客户端脚本不再挂 window.solLeadCache', clientSrcs.every(function (f) { return !/window\.solLeadCache/.test(f.src); }));

if (failed) {
  console.error('✗ 后台客户端模块门禁失败：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ 后台客户端模块门禁通过：1 个 module 入口 + ' + tabs.length + ' 个 tab 模块按需动态 import');
