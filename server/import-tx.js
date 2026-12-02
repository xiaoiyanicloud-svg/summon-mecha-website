/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/import-tx.js
   导入事务：配置写盘 + leads 替换的恢复日志。

   顺序：先把配置写到 DATA_DIR/.import-<pid>-<时间>/，写 import-journal.json，
   再替换 leads；leads 成功后才把配置 staged 文件逐个原子替换进 DATA_DIR。
   这样 leads 失败时配置完全没动；leads 成功后进程崩溃，下次启动按 journal
   把剩余配置补完（roll-forward）。

   边界：不是数据库级多文件原子提交。配置 apply 中途失败时，服务可能短暂
   看到新旧混合的配置；journal 会保留，重启后补完。leads 自身仍由
   store.replaceAllLeadLines 的 restore-journal 保证单文件原子替换。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jsonUtil = require('./json-util');

function createImportTx(opts) {
  const dataDir = opts.dataDir;
  const writeFileDurable = opts.writeFileDurable;
  const fsyncDir = opts.fsyncDir;
  /* 与 store.writeJson 共用同一个 pretty 序列化器：导入 stage 的字节数
     必须和最终落盘一致，不能一个 pretty、一个 compact。 */
  const serializeJson = jsonUtil.jsonText;
  const replaceAllLeadLines = opts.replaceAllLeadLines;
  const finishPendingRestore = opts.finishPendingRestore;
  const leadsFile = opts.leadsFile || path.join(dataDir, 'leads.jsonl');
  const journalFile = path.join(dataDir, 'import-journal.json');
  let running = false;

  function hashText(text) {
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  }

  function hashFile(file) {
    try { return hashText(fs.readFileSync(file, 'utf8')); }
    catch (e) { return ''; }
  }

  function readJournal() {
    if (!fs.existsSync(journalFile)) return null;
    try {
      return JSON.parse(fs.readFileSync(journalFile, 'utf8'));
    } catch (e) {
      const bad = journalFile + '.bad';
      try { fs.renameSync(journalFile, bad); } catch (e2) { /* 保留原文件 */ }
      const err = new Error('导入 journal 无法解析（已改名为 ' + path.basename(bad) + '）：' + e.message);
      err.code = 'IMPORT_JOURNAL_BAD';
      throw err;
    }
  }

  function assertNoJournal() {
    if (!fs.existsSync(journalFile)) return;
    const err = new Error('导入 journal 未能清除，拒绝继续：' + journalFile);
    err.code = 'IMPORT_JOURNAL_STUCK';
    throw err;
  }

  /* 只清理没有 journal 引用的 .import-* 目录。
     - 有 journal 时目录可能是恢复材料，不能动；
     - 出现 .bad 说明 journal 曾损坏，保留目录供人工判断；
     - 单实例锁保证启动/提交时没有另一个进程正在 stage。 */
  function cleanupOrphans() {
    if (fs.existsSync(journalFile) || fs.existsSync(journalFile + '.bad')) return 0;
    let names = [];
    try { names = fs.readdirSync(dataDir); } catch (e) { return 0; }
    let removed = 0;
    for (const name of names) {
      if (!name.startsWith('.import-')) continue;
      try {
        fs.rmSync(path.join(dataDir, name), { recursive: true, force: true });
        removed += 1;
      } catch (e) { /* 权限/占用，下次再试 */ }
    }
    if (removed) { try { fsyncDir(dataDir); } catch (e) { /* 平台不支持 */ } }
    return removed;
  }

  function writeJournal(j) {
    writeFileDurable(journalFile, JSON.stringify(j, null, 2));
  }

  function cleanup(j) {
    if (j && j.stageDir) {
      try { fs.rmSync(j.stageDir, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
    }
    try { fs.unlinkSync(journalFile); } catch (e) { /* 已不存在 */ }
    try { fsyncDir(dataDir); } catch (e) { /* 平台不支持 */ }
  }

  function abort(j) {
    cleanup(j);
    return false;
  }

  function stage(configs) {
    if (!configs || !configs.length) return null;
    const dir = path.join(dataDir, '.import-' + process.pid + '-' + Date.now());
    fs.mkdirSync(dir, { recursive: true });
    try {
      const entries = configs.map(function (c) {
        const target = path.join(dataDir, c.name);
        const stageFile = path.join(dir, c.name);
        writeFileDurable(stageFile, serializeJson(c.value));
        return { name: c.name, stage: stageFile, target: target };
      });
      return { dir: dir, entries: entries };
    } catch (e) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e2) { /* 下次启动清理 */ }
      throw e;
    }
  }

  function applyConfigs(j) {
    for (const e of (j.entries || [])) {
      if (fs.existsSync(e.stage)) {
        const text = fs.readFileSync(e.stage, 'utf8');
        writeFileDurable(e.target, text);
        fs.unlinkSync(e.stage);
      } else if (!fs.existsSync(e.target)) {
        throw new Error('导入暂存文件丢失：' + e.name);
      }
    }
    if (j.stageDir) {
      try { fs.rmSync(j.stageDir, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
    }
  }

  function recoverLocked() {
    const j = readJournal();
    if (!j) return false;
    if (j.phase === 'done') { cleanup(j); return true; }
    if (j.phase === 'prepared') { return abort(j); }
    if (j.phase === 'leads') {
      /* 进程在 replaceAllLeadLines 返回前挂了：已有 restore-journal 负责
         把热文件/归档补完；这里只判断 leads 是否已经是新内容。 */
      let hot = !!j.leadsHash && hashFile(leadsFile) === j.leadsHash;
      if (!hot && typeof finishPendingRestore === 'function') {
        try { finishPendingRestore(); } catch (e) { /* 保留 journal，下次再试 */ }
        hot = !!j.leadsHash && hashFile(leadsFile) === j.leadsHash;
      }
      if (!hot) return abort(j);
      j.phase = 'configs';
      writeJournal(j);
    }
    if (j.phase === 'configs') {
      applyConfigs(j);
      j.phase = 'done';
      writeJournal(j);
      cleanup(j);
      return true;
    }
    return abort(j);
  }

  function commit(payload) {
    if (running) {
      const e = new Error('IMPORT_BUSY');
      e.code = 'IMPORT_BUSY';
      throw e;
    }
    running = true;
    try {
      /* 上次没补完的事务先补完；失败就不接新导入，避免叠在坏状态上。 */
      recoverLocked();
      assertNoJournal();
      cleanupOrphans();
      const staged = stage(payload.configs || []);
      const j = {
        at: new Date().toISOString(),
        phase: 'prepared',
        stageDir: staged ? staged.dir : null,
        entries: staged ? staged.entries : [],
      };
      const hasLeads = payload.leadLines !== null && payload.leadLines !== undefined;
      if (hasLeads) {
        const text = payload.leadLines.join('\n') + (payload.leadLines.length ? '\n' : '');
        j.phase = 'leads';
        j.leadsHash = hashText(text);
        writeJournal(j);
        try {
          j.leads = replaceAllLeadLines(payload.leadLines);
        } catch (e) {
          /* replaceAllLeadLines 可能在 rename 成功之后才抛错（例如归档目录
             移动或 fsync 失败）。此时 leads 已经是新内容，不能再按“leads
             失败”放弃配置，否则会留下“新 leads + 旧配置”的半导入。
             以热文件哈希为准：真的没换掉才 abort；已经换掉就继续补配置。 */
          const committed = !!j.leadsHash && hashFile(leadsFile) === j.leadsHash;
          if (!committed) {
            abort(j);
            throw e;
          }
          console.error('[import] leads 已落盘但替换返回错误，继续提交配置：' + e.message);
          j.leads = {
            lines: payload.leadLines.length,
            records: payload.leadLines.length,
            archivesMoved: 0,
            warning: e.message,
          };
        }
      } else {
        writeJournal(j);
      }
      if (j.entries.length) {
        j.phase = 'configs';
        writeJournal(j);
        applyConfigs(j);
      }
      j.phase = 'done';
      writeJournal(j);
      cleanup(j);
      return { configs: j.entries.length, leads: j.leads || null };
    } finally {
      running = false;
    }
  }

  function recover() {
    if (running) {
      const e = new Error('IMPORT_BUSY');
      e.code = 'IMPORT_BUSY';
      throw e;
    }
    running = true;
    try {
      const result = recoverLocked();
      assertNoJournal();
      cleanupOrphans();
      return result;
    }
    finally { running = false; }
  }

  return { commit: commit, recover: recover, journalFile: journalFile };
}

module.exports = { createImportTx };
