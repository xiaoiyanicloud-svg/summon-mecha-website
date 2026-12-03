#!/usr/bin/env node
/* admin-route-gate.mjs — 后台入口按路由域拆分后的结构门禁
   ─────────────────────────────────────────────────────────────
   1. admin.js 只保留 UI/登录/会话门/分发，不再内联线索、数据、配置路由；
   2. 三个域模块各自有 handle，且只包含本域路径；
   3. 公共响应/body/登录/审计收敛到 admin-shared；UI 资源与规则校验分别独立；
   4. 入口/域模块行数有上限，防止“拆完又长回去”。
   行为由 admin-routes.mjs、admin-browser.mjs、smoke.mjs 兜底。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => {
  try { return fs.readFileSync(path.join(ROOT, 'server', f), 'utf8'); }
  catch (e) { return ''; }
};
const lineCount = (s) => s.split('\n').length;
const admin = read('admin.js');
const shared = read('admin-shared.js');
const assets = read('admin-ui-assets.js');
const rules = read('admin-rules.js');
const leads = read('admin-leads.js');
const data = read('admin-data.js');
const config = read('admin-config.js');

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

check('admin.js 入口不超过 240 行', lineCount(admin) <= 240, lineCount(admin) + ' 行');
for (const [file, src, max] of [
  ['admin-shared.js', shared, 150],
  ['admin-ui-assets.js', assets, 100],
  ['admin-rules.js', rules, 90],
  ['admin-leads.js', leads, 240],
  ['admin-data.js', data, 160],
  ['admin-config.js', config, 160],
]) {
  check(file + ' 存在且非空', src.length > 20, src.length + 'B');
  check(file + ' 不超过 ' + max + ' 行', lineCount(src) <= max, lineCount(src) + ' 行');
}

for (const mod of ['admin-shared', 'admin-ui-assets', 'admin-leads', 'admin-data', 'admin-config']) {
  check('admin.js 引入 ' + mod, admin.includes("require('./" + mod + "')"));
}
check('admin.js 分发线索域', /await leads\.handle\(/.test(admin));
check('admin.js 分发数据域', /await data\.handle\(/.test(admin));
check('admin.js 分发配置域', /await config\.handle\(/.test(admin));
check('admin.js 保留 UI/登录/会话门', /serveUiAsset/.test(admin) && /\/api\/admin\/login/.test(admin) && /sameOrigin/.test(admin));
check('admin.js 从 admin-ui-assets 引入 UI 服务', /require\('\.\/admin-ui-assets'\)/.test(admin));
check('admin.js 不再内联 UI_ASSETS', !/const\s+UI_ASSETS/.test(admin));

const movedPaths = [
  '/api/admin/summary', '/api/admin/leads', '/api/admin/leads/export',
  '/api/admin/leads/update', '/api/admin/leads/delete',
  '/api/admin/export', '/api/admin/import',
  '/api/admin/solutions', '/api/admin/rules', '/api/admin/settings',
  '/api/admin/password', '/api/admin/logs', '/api/admin/logout',
];
check('admin.js 不再内联已拆出的后台路径',
  movedPaths.every((p) => !admin.includes(p)),
  movedPaths.filter((p) => admin.includes(p)).join(',') || movedPaths.length + ' 条');

for (const [file, src] of [['admin-leads.js', leads], ['admin-data.js', data], ['admin-config.js', config]]) {
  check(file + ' 导出 handle', /module\.exports\s*=\s*\{\s*handle\s*\}/.test(src));
  check(file + ' 有 async handle', /async function handle\(req, res, pathname/.test(src));
}
const domains = [
  ['线索域', leads, ['/api/admin/summary', '/api/admin/leads/export', '/api/admin/leads', '/api/admin/leads/update', '/api/admin/leads/delete']],
  ['数据域', data, ['/api/admin/export', '/api/admin/import']],
  ['配置域', config, ['/api/admin/solutions', '/api/admin/rules', '/api/admin/settings', '/api/admin/password', '/api/admin/logs', '/api/admin/logout']],
];
for (const [name, src, paths] of domains) {
  check(name + '包含本域路径', paths.every((p) => src.includes(p)),
    paths.filter((p) => !src.includes(p)).join(',') || paths.length + ' 条');
}
check('admin-shared 收敛公共响应/body/登录/审计',
  ['function send', 'function html', 'function readBody', 'function sameOrigin',
    'function loginGate', 'function logAct'].every((s) => shared.includes(s)));
check('admin-shared 不再承担 UI 资源与规则校验',
  !/UI_ASSETS|serveUiAsset|validateRules/.test(shared));
check('admin-ui-assets 只负责 UI 资源表与读取',
  /const UI_ASSETS/.test(assets) && /function serveUiAsset/.test(assets) &&
  !/validateRules|\/api\/admin\//.test(assets));
check('admin-rules 只负责规则结构/正则校验',
  /function validateRulesShape/.test(rules) && /async function validateRules/.test(rules) &&
  /recommend\.compileRules/.test(rules) && !/\/api\/admin\//.test(rules));
check('配置域从 admin-rules 引入校验', /require\('\.\/admin-rules'\)/.test(config));
check('数据域从 admin-rules 引入校验', /require\('\.\/admin-rules'\)/.test(data));
check('admin-shared 不包含 /api/admin 路由', !shared.includes('/api/admin/'));

if (failed) {
  console.error('✗ 后台路由域结构门禁失败：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ 后台路由域结构门禁通过：入口 ' + lineCount(admin) + ' 行；共享 ' +
  lineCount(shared) + ' 行；UI ' + lineCount(assets) + ' 行；规则 ' + lineCount(rules) +
  ' 行；线索 ' + lineCount(leads) + ' 行；数据 ' + lineCount(data) +
  ' 行；配置 ' + lineCount(config) + ' 行');
