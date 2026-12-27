#!/usr/bin/env node
/* store-module-gate.mjs — 防止 store.js 再次长回单体
   ─────────────────────────────────────────────────────────────
   约束：
   1. store 的纯格式/耐久写/归档/快照实现必须在 server/store/ 下；
   2. store.js 不得重新定义这些函数（避免“复制回来一份更省事”）；
   3. store.js 对外导出面保持 32 个名字，拆分不改调用方契约；
   4. 子模块不得反向 require store.js，避免循环依赖。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const store = require(path.join(ROOT, 'server', 'store.js'));
const storeSrc = fs.readFileSync(path.join(ROOT, 'server', 'store.js'), 'utf8');

let failed = 0;
function check(name, ok, detail) {
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
  if (!ok) failed++;
}

const expected = [
  'appendLead', 'appendMerge', 'readLeads', 'readAllLeads', 'leadCount', 'totalLeadCount',
  'archivedLeadCount', 'listArchives', 'archiveSummary', 'leadsBytes', 'findRecentByEmail', 'findLeadBySubmissionId',
  'invalidateLeads', 'tornLineCount', 'updateLead', 'deleteLead', 'readJson', 'writeJson',
  'DATA_DIR', 'appendFileCapped', 'pruneBackups', 'snapshotData', 'maybeSnapshot', 'init',
  'quarantineCount', 'fsyncMode', 'bootRepairInfo', 'foldText', 'leadLinesFromItems',
  'replaceAllLeads', 'replaceAllLeadLines', 'finishPendingRestore', 'isSnapshotRunning',
];
const actual = Object.keys(store);
const missing = expected.filter((k) => !actual.includes(k));
check('store 对外导出面完整', missing.length === 0, missing.length ? '缺少 ' + missing.join(', ') : actual.length + ' 个出口');

for (const name of [
  'findRecentByEmail', 'findLeadBySubmissionId', 'foldText', 'leadLineFromItem', 'leadLinesFromItems', 'fsyncFile', 'fsyncDir',
  'appendDurable', 'writeFileDurable', 'listArchives', 'archiveSummary', 'archiveLineCount',
  'archivedLeadCount', 'snapshotData', 'maybeSnapshot', 'isSnapshotRunning',
]) {
  const re = new RegExp('^function\\s+' + name + '\\s*\\(', 'm');
  check('store.js 不再内联 ' + name, !re.test(storeSrc));
}

const lines = storeSrc.split(/\r?\n/).length;
check('store.js 行数不超过 540', lines <= 540, lines + ' 行');

for (const mod of ['durable.js', 'archive.js', 'snapshot.js', 'lead-lookup.js']) {
  const src = fs.readFileSync(path.join(ROOT, 'server', 'store', mod), 'utf8');
  check(mod + ' 不反向依赖 store.js', !/require\(['"]\.\.?\/store(?:\.js)?['"]\)/.test(src));
}
const leadFormat = fs.readFileSync(path.join(ROOT, 'server', 'store', 'lead-format.js'), 'utf8');
check('lead-format.js 保持纯函数（无 fs/path）', !/require\(['"](?:node:)?(?:fs|path)['"]\)/.test(leadFormat));

if (failed) {
  console.error('✗ store 模块边界失败：' + failed + ' 项');
  process.exit(1);
}
console.log('✅ store 模块边界通过：纯格式/耐久写/归档/快照已拆出，store.js 仍导出 ' + actual.length + ' 个名字');
