#!/usr/bin/env node
/* import-tx-regress.mjs — 导入事务的崩溃/失败边界
   ─────────────────────────────────────────────────────────────
   不启动服务，直接测 server/import-tx.js：
     - configs + leads 正常提交；
     - leads 失败时配置完全不动；
     - 进程在 configs 阶段崩溃 → recover 补完；
     - 进程在 leads 阶段崩溃（热文件已是新内容）→ recover 补配置；
     - leads 未提交 → recover 放弃配置暂存，保留旧配置；
     - leads 已写盘但替换函数报错 → 以热文件哈希判定已提交，继续补配置。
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
} finally {
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* noop */ } }
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 导入事务回归失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 导入事务回归通过（' + results.length + ' 项）：正常提交 / leads 失败 / configs 补完 / leads 已提交 / leads 未提交 / leads 写后报错');
