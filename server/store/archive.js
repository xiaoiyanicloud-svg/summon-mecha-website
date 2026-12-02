/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store/archive.js
   轮换产生的归档文件只读视图：清单、条数缓存、全量条数。
   rotate/restore 移动归档后由调用方 invalidate/clear；本模块不改文件。
   工厂按 dataDir 创建：同进程多个 store 实例（测试）不共享缓存与目录。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const { foldText } = require('./lead-format');

function createArchive(dataDir) {
  const ARCHIVE_DIR = path.join(dataDir, 'archive');
  const archiveLineCache = new Map();   // name -> { sig, lines }

  /* /api/health 每次都要报"几份归档、多少字节"。readdir + 逐份 stat 在并发下是
     实打实的系统调用开销（20 并发时能把 p95 顶高 30ms+），这里缓存 1 秒 ——
     归档只会在轮换时变化，1 秒的滞后没有任何业务含义。 */
  let archiveSummaryCache = { at: 0, files: 0, bytes: 0 };

  function listArchives() {
    try {
      return fs.readdirSync(ARCHIVE_DIR)
        .filter(function (f) { return /^leads-.*\.jsonl$/.test(f); })
        .sort()
        .map(function (name) {
          const st = fs.statSync(path.join(ARCHIVE_DIR, name));
          return { name: name, bytes: st.size, mtimeMs: st.mtimeMs };
        });
    } catch (e) { return []; }
  }

  function archiveSummary() {
    const now = Date.now();
    if (now - archiveSummaryCache.at < 1000) return archiveSummaryCache;
    let files = 0, bytes = 0;
    try {
      fs.readdirSync(ARCHIVE_DIR).forEach(function (f) {
        if (!/^leads-.*\.jsonl$/.test(f)) return;
        try { bytes += fs.statSync(path.join(ARCHIVE_DIR, f)).size; files++; } catch (e) { /* 刚被删 */ }
      });
    } catch (e) { /* 还没有归档 */ }
    archiveSummaryCache = { at: now, files: files, bytes: bytes };
    return archiveSummaryCache;
  }

  function invalidateArchiveSummary() { archiveSummaryCache = { at: 0, files: 0, bytes: 0 }; }

  function clearArchiveCache() { archiveLineCache.clear(); }

  function archiveLineCount(a) {
    const sig = a.bytes + ':' + a.mtimeMs;
    const hit = archiveLineCache.get(a.name);
    if (hit && hit.sig === sig) return hit.lines;
    let lines = 0;
    try {
      const text = fs.readFileSync(path.join(ARCHIVE_DIR, a.name), 'utf8');
      const r = foldText(text);
      lines = r.list.length;
    } catch (e) { lines = 0; }
    archiveLineCache.set(a.name, { sig: sig, lines: lines });
    return lines;
  }

  function archivedLeadCount() {
    return listArchives().reduce(function (n, a) { return n + archiveLineCount(a); }, 0);
  }

  return {
    ARCHIVE_DIR,
    listArchives,
    archiveSummary,
    invalidateArchiveSummary,
    clearArchiveCache,
    archivedLeadCount,
  };
}

module.exports = { createArchive };
