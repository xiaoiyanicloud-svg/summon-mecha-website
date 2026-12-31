#!/usr/bin/env node
/* ci-gate.mjs — 防止 CI 与 package.json 两套门禁再次漂移
   ─────────────────────────────────────────────────────────────
   约束：
   1. verify job 只跑 `npm test`，不再复制一串 node _tools/...；
   2. package.json 的 test 必须包含关键门禁：语法、仓库卫生、后台路由、
      单实例、HTML 缓存、冒烟。
   任何一个被删/被替换，CI 都会红。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
const verify = ci.split(/\n  docker:/)[0];
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const test = String(pkg.scripts && pkg.scripts.test || '');

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

check('CI verify 调用 npm test', /^\s*run:\s*npm test\s*$/m.test(verify));
check('CI verify 不再复制 node _tools 清单', !/^\s*run:\s*node _tools\//m.test(verify));
for (const gate of [
  '_tools/syntax-check.mjs',
  '_tools/store-module-gate.mjs',
  '_tools/http-gate.mjs',
  '_tools/admin-ui-gate.mjs',
  '_tools/admin-route-gate.mjs',
  '_tools/admin-module-gate.mjs',
  '_tools/admin-inline-gate.mjs',
  '_tools/docs-gate.mjs',
  '_tools/public-style-gate.mjs',
  '_tools/repo-hygiene.mjs --strict',
  '_tools/admin-routes.mjs',
  '_tools/advisor-suite.mjs',
  '_tools/instance-gate.mjs',
  '_tools/html-cache-gate.mjs',
  '_tools/smoke.mjs',
]) {
  check('package test 含 ' + gate, test.includes(gate));
}

const advisorSuite = fs.readFileSync(path.join(ROOT, '_tools', 'advisor-suite.mjs'), 'utf8');
const advisorGroups = advisorSuite.match(/const groups = \[[\s\S]*?\n\];/)?.[0] || '';
for (const entry of ['advisor-gate.mjs', 'project-payload-gate.mjs', 'advisor-replay.mjs', 'advisor-knowledge-gate.mjs',
  'advisor-model-gate.mjs', 'advisor-metrics-gate.mjs', 'advisor-release-gate.mjs', '--operations-only', '--model-only', '--followup-only',
  '--metrics-only', '--conversion-only', '--entries-only']) {
  check('小召专项单次执行 ' + entry, advisorGroups.split("'" + entry + "'").length === 2 && !test.includes(entry));
}

if (failed) {
  console.error('✗ CI 门禁漂移：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ CI 门禁一致：verify 只跑 npm test，关键门禁都在 package.json');
