#!/usr/bin/env node
/* admin-ui-gate.mjs — 后台 UI 拆分后的结构门禁
   ─────────────────────────────────────────────────────────────
   1. admin-ui.js 只做 HTML 骨架，不再内联 CSS/600 行脚本；
   2. CSS/登录脚本/控制台脚本必须是独立文件；
   3. admin.js 必须提供 /admin/app.css、/admin/login.js、/admin/app.js，且 HTML 使用内容版本；
   4. app-core.js 通过 importmap 映射到版本化 URL，避免静态 import 的裸 URL；
   5. index.js 的 /admin/ 前缀必须进后台路由，否则资源会被静态 404。
   行为仍由 admin-browser.mjs（真实 Chrome）和 admin-gate.mjs 兜底。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uiSrc = fs.readFileSync(path.join(ROOT, 'server', 'admin-ui.js'), 'utf8');
const uiCss = fs.readFileSync(path.join(ROOT, 'server', 'admin-ui', 'app.css'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'server', 'admin-ui', 'app.js'), 'utf8');
const sharedSrc = fs.readFileSync(path.join(ROOT, 'server', 'admin-shared.js'), 'utf8');
const assetsSrc = fs.readFileSync(path.join(ROOT, 'server', 'admin-ui-assets.js'), 'utf8');
const indexSrc = fs.readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
const assets = ['app.css', 'login.js', 'app-core.js', 'app-dash.js', 'app-leads.js',
  'app-solutions.js', 'app-rules.js', 'app-products.js', 'app-logs.js', 'app-settings.js', 'app.js'];
const appScripts = ['app-core.js', 'app-dash.js', 'app-leads.js', 'app-solutions.js',
  'app-rules.js', 'app-products.js', 'app-logs.js', 'app-settings.js', 'app.js'].map(function (f) {
  return '/admin/' + f;
});

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

check('admin-ui.js 不再内联 BASE_CSS', !/BASE_CSS/.test(uiSrc));
check('admin-ui.js 不再内联 ADMIN_JS', !/ADMIN_JS/.test(uiSrc));
check('admin-ui.js 不再输出 <style>', !/<style[\s>]/i.test(uiSrc));
check('admin-ui.js 不再输出内联 style 属性', !/\bstyle\s*=/.test(uiSrc));
check('登录/骨架样式有 class 承载',
  /\.login-wrap\{/.test(uiCss) && /\.login-input\{/.test(uiCss) && /\.tab-pane\{/.test(uiCss) && /\.toast\{/.test(uiCss));
check('tab 切换用 class 而不是内联 display',
  /\.tab-pane--active\{display:block\}/.test(uiCss) && /classList\.toggle\('tab-pane--active'/.test(appSrc) && !/\.style\.display/.test(appSrc));
check('admin-ui.js 行数不超过 120', uiSrc.split(/\r?\n/).length <= 120, uiSrc.split(/\r?\n/).length + ' 行');
check('登录页引用 /admin/login.js', /\/admin\/login\.js/.test(uiSrc));
check('控制台引用 /admin/app.js', /\/admin\/app\.js/.test(uiSrc));
check('admin-ui.js 使用 assetUrl 生成版本化 URL',
  /require\('\.\/admin-ui-assets'\)/.test(uiSrc) &&
  /assetUrl\('\/admin\/app\.css'\)/.test(uiSrc) &&
  /assetUrl\('\/admin\/login\.js'\)/.test(uiSrc) &&
  /assetUrl\('\/admin\/app\.js'\)/.test(uiSrc) &&
  /assetUrl\('\/admin\/app-core\.js'\)/.test(uiSrc));
check('控制台用 importmap 版本化 app-core',
  /type="importmap"/.test(uiSrc) && /coreImportMap/.test(uiSrc) &&
  /'\/admin\/app-core\.js': assetUrl\('\/admin\/app-core\.js'\)/.test(uiSrc));
check('admin-ui.js 不输出未版本化 href/src',
  !/href="\/admin\/app\.css"/.test(uiSrc) && !/src="\/admin\/app\.js"/.test(uiSrc) && !/src="\/admin\/login\.js"/.test(uiSrc));
check('admin-ui-assets.js 提供内容版本与 assetUrl',
  /crypto\.createHash\('sha256'\)/.test(assetsSrc) && /function getAssetVersion\(\)/.test(assetsSrc) &&
  /function assetUrl\(pathname\)/.test(assetsSrc));
check('admin-ui-assets.js 版本化缓存与裸 URL 不缓存',
  /immutable/.test(assetsSrc) && /requestVersion\(req\)/.test(assetsSrc) && /no-store/.test(assetsSrc));
check('控制台只装载 app.js 入口模块', uiSrc.includes('/admin/app.js') &&
  appScripts.filter(function (p) { return p !== '/admin/app.js' && p !== '/admin/app-core.js'; })
    .every(function (p) { return !uiSrc.includes(p); }) &&
  !/src="\/admin\/app-core\.js"/.test(uiSrc));
check('app.js 是 ES module 入口', /^import\s/m.test(appSrc) && /from\s+['"]\.\/app-core\.js['"]/.test(appSrc));
check('页面引用 /admin/app.css', /\/admin\/app\.css/.test(uiSrc));
check('admin-ui/app.js 入口不超过 120 行',
  fs.readFileSync(path.join(ROOT, 'server', 'admin-ui', 'app.js'), 'utf8').split(/\r?\n/).length <= 120);

for (const file of assets) {
  const full = path.join(ROOT, 'server', 'admin-ui', file);
  let st = null;
  try { st = fs.statSync(full); } catch (e) { /* 下面报 */ }
  check('存在 server/admin-ui/' + file, !!st && st.isFile() && st.size > 20, st ? st.size + 'B' : 'missing');
}

for (const assetPath of assets.map(function (f) { return '/admin/' + f; })) {
  check('admin-ui-assets.js 提供 ' + assetPath, assetsSrc.includes(assetPath));
}
check('UI 资源走 PUBLIC_HEADERS', /security\.PUBLIC_HEADERS/.test(assetsSrc));
for (const script of appScripts) {
  const escaped = script.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  check(script + ' 资源标记为需要会话',
    new RegExp("'" + escaped + "':\\s*\\{[^}]*auth:\\s*true").test(assetsSrc));
}
check('后台公共层复用共享 http.send', /httpBody\.send\(/.test(sharedSrc));
check('index.js 将 /admin/ 前缀交给后台', /pathname\.startsWith\('\/admin\/'\)/.test(indexSrc));

if (failed) {
  console.error('✗ 后台 UI 结构门禁失败：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ 后台 UI 结构门禁通过：HTML 骨架 ' + uiSrc.split(/\r?\n/).length +
  ' 行，CSS/客户端脚本 ' + assets.length + ' 个文件独立提供');
