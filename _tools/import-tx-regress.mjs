#!/usr/bin/env node
/* import-tx-regress.mjs — 导入事务的崩溃/失败边界
   ─────────────────────────────────────────────────────────────
   不启动服务，直接测 server/import-tx.js：
     - configs + leads 正常提交；
     - leads 失败时配置完全不动；
     - 进程在 configs 阶段崩溃 → recover 补完；
     - 进程在 leads 阶段崩溃（热文件已是新内容）→ recover 补配置；
     - leads 未提交 → recover 放弃配置暂存，保留旧配置；
     - leads 已写盘但替换函数报错 → 以热文件哈希判定已提交，继续补配置；
     - stage 中途失败 → 自清理暂存；无 journal 的 .import-* → 启动清理；
     - journal 损坏 → 拒绝恢复，保留 .bad 与暂存目录；
     - prepared → 放弃暂存；done → 只清理不回写。
   ═══════════════════════════════════════════════════════════ */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createImportTx } = require('../server/import-tx');
const { createDurable } = require('../server/store/durable');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}
function hashText(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }
function read(file) { return fs.readFileSync(file, 'utf8'); }
function journalExists(dir) { return fs.existsSync(path.join(dir, 'import-journal.json')); }
function stageDirs(dir) { return fs.readdirSync(dir).filter((f) => f.startsWith('.import-')); }

function makeTx(dir, durable, opts = {}) {
  const leadsFile = path.join(dir, 'leads.jsonl');
  return createImportTx({
    dataDir: dir,
    leadsFile: leadsFile,
    writeFileDurable: durable.writeFileDurable,
    fsyncDir: durable.fsyncDir,
    replaceAllLeadLines(lines) {
      if (opts.failLeads) throw new Error('leads failed');
      const text = lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + (lines.length ? '\n' : '');
      durable.writeFileDurable(leadsFile, text);
      if (opts.failLeadsAfterWrite) throw new Error('leads post-write failed');
      return { records: lines.length, lines: lines.length, archivesMoved: 0 };
    },
    finishPendingRestore() { return false; },
  });
}

const durable = createDurable(true);
const dirs = [];
try {
  /* 1. 正常提交：配置和 leads 都落盘，journal/暂存目录清掉 */
  const d1 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-ok-'));
  dirs.push(d1);
  durable.writeFileDurable(path.join(d1, 'settings.json'), JSON.stringify({ old: true }));
  const tx1 = makeTx(d1, durable);
  const r1 = tx1.commit({
    configs: [
      { name: 'settings.json', value: { next: true } },
      { name: 'rules.json', value: [{ test: 'x', result: { robot: { zh: 'a', en: 'b', ja: 'c' }, scene: { zh: 'a', en: 'b', ja: 'c' }, deploy: { zh: 'a', en: 'b', ja: 'c' }, delivery: { zh: 'a', en: 'b', ja: 'c' } } }] },
    ],
    leadLines: [{ id: 'LD-1' }],
  });
  check('configs+leads 正常提交', r1.configs === 2 && !!r1.leads && r1.leads.records === 1 &&
    JSON.parse(read(path.join(d1, 'settings.json'))).next === true &&
    JSON.parse(read(path.join(d1, 'rules.json'))).length === 1 &&
    read(path.join(d1, 'leads.jsonl')).indexOf('LD-1') >= 0 &&
    !journalExists(d1) && stageDirs(d1).length === 0, JSON.stringify(r1));

  /* 2. leads 失败：配置不能提前落盘 */
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-fail-'));
  dirs.push(d2);
  durable.writeFileDurable(path.join(d2, 'settings.json'), JSON.stringify({ old: true }));
  const tx2 = makeTx(d2, durable, { failLeads: true });
  let err2 = null;
  try { tx2.commit({ configs: [{ name: 'settings.json', value: { next: true } }], leadLines: [{ id: 'LD-2' }] }); }
  catch (e) { err2 = e; }
  check('leads 失败时配置完全不动', !!err2 && err2.message === 'leads failed' &&
    JSON.parse(read(path.join(d2, 'settings.json'))).old === true &&
    !journalExists(d2) && stageDirs(d2).length === 0, err2 ? err2.message : '未抛错');

  /* 3. 进程在 configs 阶段挂了：recover 按 journal 补完 */
  const d3 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-recover-'));
  dirs.push(d3);
  durable.writeFileDurable(path.join(d3, 'settings.json'), JSON.stringify({ old: true }));
  const stage3 = path.join(d3, '.import-crash');
  fs.mkdirSync(stage3, { recursive: true });
  durable.writeFileDurable(path.join(stage3, 'settings.json'), JSON.stringify({ next: true }));
  durable.writeFileDurable(path.join(stage3, 'rules.json'), JSON.stringify([]));
  durable.writeFileDurable(path.join(d3, 'import-journal.json'), JSON.stringify({
    phase: 'configs',
    stageDir: stage3,
    entries: [
      { name: 'settings.json', stage: path.join(stage3, 'settings.json'), target: path.join(d3, 'settings.json') },
      { name: 'rules.json', stage: path.join(stage3, 'rules.json'), target: path.join(d3, 'rules.json') },
    ],
  }));
  const tx3 = makeTx(d3, durable);
  const r3 = tx3.recover();
  check('configs 阶段崩溃可补完', r3 === true &&
    JSON.parse(read(path.join(d3, 'settings.json'))).next === true &&
    Array.isArray(JSON.parse(read(path.join(d3, 'rules.json')))) &&
    !journalExists(d3) && stageDirs(d3).length === 0, 'recover=' + r3);

  /* 4. 进程在 leads 阶段挂了，但 leads 已提交：recover 补配置 */
  const d4 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-leads-hot-'));
  dirs.push(d4);
  durable.writeFileDurable(path.join(d4, 'settings.json'), JSON.stringify({ old: true }));
  const leads4 = '{"id":"LD-4"}\n';
  durable.writeFileDurable(path.join(d4, 'leads.jsonl'), leads4);
  const stage4 = path.join(d4, '.import-hot');
  fs.mkdirSync(stage4, { recursive: true });
  durable.writeFileDurable(path.join(stage4, 'settings.json'), JSON.stringify({ next: true }));
  durable.writeFileDurable(path.join(d4, 'import-journal.json'), JSON.stringify({
    phase: 'leads',
    leadsHash: hashText(leads4),
    stageDir: stage4,
    entries: [{ name: 'settings.json', stage: path.join(stage4, 'settings.json'), target: path.join(d4, 'settings.json') }],
  }));
  const tx4 = makeTx(d4, durable);
  const r4 = tx4.recover();
  check('leads 已提交时 recover 补配置', r4 === true &&
    JSON.parse(read(path.join(d4, 'settings.json'))).next === true &&
    !journalExists(d4) && stageDirs(d4).length === 0, 'recover=' + r4);

  /* 5. leads 未提交：recover 放弃配置暂存，旧配置保留 */
  const d5 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-leads-cold-'));
  dirs.push(d5);
  durable.writeFileDurable(path.join(d5, 'settings.json'), JSON.stringify({ old: true }));
  durable.writeFileDurable(path.join(d5, 'leads.jsonl'), '{"id":"LD-OLD"}\n');
  const stage5 = path.join(d5, '.import-cold');
  fs.mkdirSync(stage5, { recursive: true });
  durable.writeFileDurable(path.join(stage5, 'settings.json'), JSON.stringify({ next: true }));
  durable.writeFileDurable(path.join(d5, 'import-journal.json'), JSON.stringify({
    phase: 'leads',
    leadsHash: hashText('{"id":"LD-NEW"}\n'),
    stageDir: stage5,
    entries: [{ name: 'settings.json', stage: path.join(stage5, 'settings.json'), target: path.join(d5, 'settings.json') }],
  }));
  const tx5 = makeTx(d5, durable);
  const r5 = tx5.recover();
  check('leads 未提交时放弃配置暂存', r5 === false &&
    JSON.parse(read(path.join(d5, 'settings.json'))).old === true &&
    !journalExists(d5) && stageDirs(d5).length === 0, 'recover=' + r5);

  /* 6. leads 已写盘但替换函数在 rename 之后抛错（归档/fsync 失败）：
     不能把这次当成“leads 失败”而回滚配置，否则会留下新 leads + 旧配置。 */
  const d6 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-postwrite-'));
  dirs.push(d6);
  durable.writeFileDurable(path.join(d6, 'settings.json'), JSON.stringify({ old: true }));
  const tx6 = makeTx(d6, durable, { failLeadsAfterWrite: true });
  let err6 = null;
  let r6 = null;
  try { r6 = tx6.commit({ configs: [{ name: 'settings.json', value: { next: true } }], leadLines: ['{"id":"LD-6"}'] }); }
  catch (e) { err6 = e; }
  check('leads 已写盘后报错仍提交配置', !err6 && r6 && r6.leads && r6.leads.warning &&
    JSON.parse(read(path.join(d6, 'settings.json'))).next === true &&
    read(path.join(d6, 'leads.jsonl')).indexOf('LD-6') >= 0 &&
    !journalExists(d6) && stageDirs(d6).length === 0, err6 ? err6.message : JSON.stringify(r6));

  /* 7. stage 写第二个配置时失败：不能留下半套暂存目录或 journal */
  const d7 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-stage-fail-'));
  dirs.push(d7);
  durable.writeFileDurable(path.join(d7, 'settings.json'), JSON.stringify({ old: true }));
  const flakyStage = {
    writeFileDurable(file, data) {
      if (file.indexOf('.import-') >= 0 && file.endsWith('rules.json')) throw new Error('stage disk full');
      return durable.writeFileDurable(file, data);
    },
    fsyncDir: durable.fsyncDir,
  };
  const tx7 = makeTx(d7, flakyStage);
  let err7 = null;
  try { tx7.commit({ configs: [{ name: 'settings.json', value: { next: true } }, { name: 'rules.json', value: [] }], leadLines: null }); }
  catch (e) { err7 = e; }
  check('stage 失败自清理暂存', !!err7 && err7.message === 'stage disk full' &&
    JSON.parse(read(path.join(d7, 'settings.json'))).old === true &&
    !journalExists(d7) && stageDirs(d7).length === 0, err7 ? err7.message : '未抛错');

  /* 8. 没有 journal 的 .import-* 是上次 stage 后崩溃的垃圾：recover 启动时清掉 */
  const d8 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-orphan-'));
  dirs.push(d8);
  fs.mkdirSync(path.join(d8, '.import-leftover'), { recursive: true });
  durable.writeFileDurable(path.join(d8, '.import-leftover', 'settings.json'), JSON.stringify({ orphan: true }));
  const tx8 = makeTx(d8, durable);
  const r8 = tx8.recover();
  check('无 journal 的暂存目录启动清理', r8 === false && !journalExists(d8) && stageDirs(d8).length === 0, 'recover=' + r8);

  /* 9. journal 损坏：必须抛错而不是静默当没有；暂存目录保留供人工判断 */
  const d9 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-bad-journal-'));
  dirs.push(d9);
  fs.mkdirSync(path.join(d9, '.import-corrupt'), { recursive: true });
  durable.writeFileDurable(path.join(d9, 'import-journal.json'), '{not json');
  const tx9 = makeTx(d9, durable);
  let err9 = null;
  try { tx9.recover(); } catch (e) { err9 = e; }
  check('损坏 journal 拒绝恢复', !!err9 && err9.code === 'IMPORT_JOURNAL_BAD' &&
    fs.existsSync(path.join(d9, 'import-journal.json.bad')) &&
    stageDirs(d9).length === 1, err9 ? err9.code : '未抛错');

  /* 10. prepared 阶段：配置还没开始 apply，恢复应放弃暂存、保留旧配置 */
  const d10 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-prepared-'));
  dirs.push(d10);
  durable.writeFileDurable(path.join(d10, 'settings.json'), JSON.stringify({ old: true }));
  const stage10 = path.join(d10, '.import-prepared');
  fs.mkdirSync(stage10, { recursive: true });
  durable.writeFileDurable(path.join(stage10, 'settings.json'), JSON.stringify({ next: true }));
  durable.writeFileDurable(path.join(d10, 'import-journal.json'), JSON.stringify({
    phase: 'prepared',
    stageDir: stage10,
    entries: [{ name: 'settings.json', stage: path.join(stage10, 'settings.json'), target: path.join(d10, 'settings.json') }],
  }));
  const tx10 = makeTx(d10, durable);
  const r10 = tx10.recover();
  check('prepared 阶段恢复放弃暂存', r10 === false &&
    JSON.parse(read(path.join(d10, 'settings.json'))).old === true &&
    !journalExists(d10) && stageDirs(d10).length === 0, 'recover=' + r10);

  /* 11. done 阶段：配置已提交，只剩清理；恢复只清 journal/暂存，不再改配置 */
  const d11 = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-import-tx-done-'));
  dirs.push(d11);
  durable.writeFileDurable(path.join(d11, 'settings.json'), JSON.stringify({ next: true }));
  const stage11 = path.join(d11, '.import-done');
  fs.mkdirSync(stage11, { recursive: true });
  durable.writeFileDurable(path.join(stage11, 'settings.json'), JSON.stringify({ stale: true }));
  durable.writeFileDurable(path.join(d11, 'import-journal.json'), JSON.stringify({
    phase: 'done',
    stageDir: stage11,
    entries: [{ name: 'settings.json', stage: path.join(stage11, 'settings.json'), target: path.join(d11, 'settings.json') }],
  }));
  const tx11 = makeTx(d11, durable);
  const r11 = tx11.recover();
  check('done 阶段恢复只清理不回写', r11 === true &&
    JSON.parse(read(path.join(d11, 'settings.json'))).next === true &&
    !journalExists(d11) && stageDirs(d11).length === 0, 'recover=' + r11);
} finally {
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* noop */ } }
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 导入事务回归失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 导入事务回归通过（' + results.length + ' 项）：正常提交 / leads 失败 / configs 补完 / leads 已提交 / leads 未提交 / leads 写后报错 / stage 失败清理 / 孤儿暂存清理 / 损坏 journal 拒绝 / prepared 放弃 / done 只清理');
