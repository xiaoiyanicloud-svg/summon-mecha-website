#!/usr/bin/env node
/* admin-inline-gate.mjs — 后台客户端内联事件与 CSP 收口门禁
   ─────────────────────────────────────────────────────────────
   1. 后台 HTML 骨架和客户端脚本不得再生成 onclick/onchange 等事件属性；
   2. 线索表改用 data-* + 事件委托，详情/状态/删除/分页/备注都走同一容器；
   3. 后台 CSP 关闭 script-src-attr，不再为属性处理器保留 unsafe-inline；
   4. 不允许 javascript: URL，避免用伪协议绕过脚本边界。
   行为由 admin-browser.mjs（真实 Chrome）兜底。
*/
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { adminHeaders } = require('../server/security');
const adminCsp = adminHeaders('gate-nonce')['Content-Security-Policy'];
const uiSrc = read('server/admin-ui.js');
const leadsSrc = read('server/admin-ui/app-leads.js');
const solutionsSrc = read('server/admin-ui/app-solutions.js');
const clientFiles = fs.readdirSync(path.join(ROOT, 'server', 'admin-ui'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ name: f, src: read('server/admin-ui/' + f) }));
const eventAttr = /\bon(?:click|change|input|keydown|submit|load|error)\s*=\s*["']/i;
const jsUrl = /\bjavascript\s*:/i;
const styleAttr = /\bstyle\s*=/;
const styleProp = /\.style\./;

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

check('后台 CSP 显式关闭 script-src-attr', /script-src-attr\s+'none'/.test(adminCsp));
check('后台 CSP 的 script-src 不含 unsafe-inline', !/script-src[^;]*unsafe-inline/.test(adminCsp));
check('后台 CSP 的 script-src-attr 不含 unsafe-inline', !/script-src-attr[^;]*unsafe-inline/.test(adminCsp));
check('后台 CSP 的 style-src 不含 unsafe-inline', !/style-src[^;]*unsafe-inline/.test(adminCsp));
check('admin-ui.js 骨架无内联 style 属性', !styleAttr.test(uiSrc));
check('客户端脚本均无内联 style 属性', clientFiles.every((f) => !styleAttr.test(f.src)),
  clientFiles.filter((f) => styleAttr.test(f.src)).map((f) => f.name).join(',') || clientFiles.length + ' 个文件');
check('客户端脚本均无 CSSOM style 写入', clientFiles.every((f) => !styleProp.test(f.src)),
  clientFiles.filter((f) => styleProp.test(f.src)).map((f) => f.name).join(',') || clientFiles.length + ' 个文件');
check('admin-ui.js 骨架无内联事件属性', !eventAttr.test(uiSrc));
check('admin-ui.js 骨架无 javascript: URL', !jsUrl.test(uiSrc));
check('客户端脚本均无内联事件属性', clientFiles.every((f) => !eventAttr.test(f.src)),
  clientFiles.filter((f) => eventAttr.test(f.src)).map((f) => f.name).join(',') || clientFiles.length + ' 个文件');
check('客户端脚本均无 javascript: URL', clientFiles.every((f) => !jsUrl.test(f.src)),
  clientFiles.filter((f) => jsUrl.test(f.src)).map((f) => f.name).join(',') || clientFiles.length + ' 个文件');
check('线索表按 data-lead-status 委托状态变更', /data-lead-status/.test(leadsSrc));
check('线索表按 data-lead-del 委托删除', /data-lead-del/.test(leadsSrc));
check('线索表按 data-lead-page 委托分页', /data-lead-page/.test(leadsSrc));
check('线索表按 data-lead-expand 委托详情', /data-lead-expand/.test(leadsSrc) && /if\(exp\)\{leadExpand\(exp\.getAttribute/.test(leadsSrc));
check('线索表按 data-lead-note 委托备注', /data-lead-note/.test(leadsSrc));
check('线索容器安装 click 委托', /el\.onclick\s*=\s*function/.test(leadsSrc));
check('线索容器安装 change 委托', /el\.onchange\s*=\s*function/.test(leadsSrc));
check('恢复内置默认使用 button 而非 href=javascript:', /<button[^>]+id="solreset"/.test(solutionsSrc) && !/<a[^>]+id="solreset"/.test(solutionsSrc));

if (failed) {
  console.error('✗ 后台内联事件/CSP 门禁失败：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ 后台内联事件/CSP 门禁通过：' + clientFiles.length + ' 个客户端脚本无事件属性，script-src-attr=none');
