/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store.js
   数据存取：线索 JSONL（追加写 + 管理端改写）、规则/配置 JSON
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const writer = require('./legacy-writer');
const durableModule = require('./store/durable');
const archiveModule = require('./store/archive');
const snapshotModule = require('./store/snapshot');
const importTxModule = require('./import-tx');
const jsonUtil = require('./json-util');
const { foldText, leadLinesFromItems } = require('./store/lead-format');

const DATA_DIR = config.DATA_DIR;
const LEADS_FILE = path.join(DATA_DIR, 'leads.jsonl');
const RESTORE_JOURNAL = path.join(DATA_DIR, 'restore-journal.json');
const durable = durableModule.createDurable(config.LEADS_FSYNC);
const archive = archiveModule.createArchive(DATA_DIR);

/* 线索文件体积上限（默认 64MB ≈ 15 万条）。
   这是最后一个没有上限的增长点：分布式换 IP + 换邮箱可以合法地把文件写到把磁盘占满，
   而磁盘满会连带把备份、日志、配置全写不进去。达到上限时把老文件整体归档到
   data/archive/，新文件从空开始 —— 数据不丢，热路径有界。
   非法值由 config.js 启动失败，不再静默回落默认值。 */
const LEADS_MAX_BYTES = config.LEADS_MAX_BYTES;
const ARCHIVE_DIR = archive.ARCHIVE_DIR;
const { listArchives, archiveSummary, invalidateArchiveSummary, clearArchiveCache, archivedLeadCount } = archive;
const ARCHIVE_KEEP = 12;
const { fsyncFile, fsyncDir, appendDurable, writeFileDurable } = durable;
const FSYNC = durable.fsyncEnabled;
const snapshot = snapshotModule.createSnapshot({
  dataDir: DATA_DIR,
  fsyncEnabled: FSYNC,
  listArchives,
  leadCount,
});
const { snapshotData, maybeSnapshot, isSnapshotRunning, hasSnapshot } = snapshot;

function ensureDir() { fs.mkdirSync(DATA_DIR, { recursive: true }); }

let pruneWarned = false;

/* 归档清理：**没有异地副本就不删**。
   归档是这台机器上唯一一份历史线索，删掉就真的没有了。OFFSITE_DIR 配好
   （NAS / 移动硬盘 / 云盘同步目录，见 _tools/offsite-backup.mjs）之后才允许按份数淘汰。 */
function hasOffsiteDir() {
  if (!config.OFFSITE_DIR) return false;
  try { return fs.statSync(config.OFFSITE_DIR).isDirectory(); } catch (e) { return false; }
}

function pruneArchives(dir, keepN) {
  if (writer.restricted()) return;
  let offsiteReady = hasOffsiteDir();
  if (!offsiteReady) {
    if (!pruneWarned) {
      pruneWarned = true;
      console.warn('[store] OFFSITE_DIR 未配置或当前不可访问，归档只增不删（否则历史线索只剩这一份，删了就没了）');
    }
    return;
  }
  try {
    const files = fs.readdirSync(dir)
      .filter(function (f) { return /^leads-.*\.jsonl$/.test(f); })
      .sort();
    while (files.length > keepN) {
      const victim = path.join(dir, files.shift());
      console.warn('[store] 淘汰最旧归档（已有异地副本）：' + path.basename(victim));
      fs.unlinkSync(victim);
    }
  } catch (e) { /* 目录不存在等，忽略 */ }
}

/* 导出/迁移用：归档 + 当前文件，按时间顺序（归档文件名带 ISO 时间戳，天然有序） */
function readAllLeads({ includeProjectTombstones = false } = {}) {
  const out = [];
  listArchives().forEach(function (a) {
    try {
      const list = foldText(fs.readFileSync(path.join(ARCHIVE_DIR, a.name), 'utf8')).list;
      /* 不能 push.apply(out, list)：15 万条时参数个数超过 V8 调用栈上限，
         导出直接 RangeError（2026-12-01 15 万条恢复压测抓到）。 */
      for (let i = 0; i < list.length; i++) out.push(list[i]);
    } catch (e) { console.error('[store] 读取归档失败 ' + a.name + '：' + e.message); }
  });
  const hot = readLeads();
  for (let i = 0; i < hot.length; i++) out.push(hot[i]);
  if (includeProjectTombstones) for (const row of projectLookup.deletedProjects()) out.push(row);
  return out;
}

/* 当前线索条数 + 归档条数：后台「总数」不能只报热文件，否则 64MB 后看起来像数据没了 */
function totalLeadCount() {
  return leadCount() + archivedLeadCount();
}

/* 超限就整体归档。返回 true 表示发生了轮换（调用方日志里能看出来）。 */
function rotateIfNeeded() {
  let size = 0;
  try { size = fs.statSync(LEADS_FILE).size; } catch (e) { return false; }
  if (size < LEADS_MAX_BYTES) return false;
  try {
    fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    /* renameSync 会静默覆盖同名目标：同一秒内轮换两次（阈值被调小、或压力测试）
       就会把上一份归档整份吃掉。加 -2/-3 后缀保证一份都不丢。 */
    let dst = path.join(ARCHIVE_DIR, 'leads-' + stamp + '.jsonl');
    for (let n = 2; fs.existsSync(dst); n++) {
      dst = path.join(ARCHIVE_DIR, 'leads-' + stamp + '-' + n + '.jsonl');
    }
    fs.renameSync(LEADS_FILE, dst);
    invalidateLeads();
    projectLookup.invalidateArchives();
    invalidateArchiveSummary();
    pruneArchives(ARCHIVE_DIR, ARCHIVE_KEEP);
    console.warn('[store] leads.jsonl 已达 ' + (size / 1048576).toFixed(1) + 'MB 上限，归档到 ' +
      path.relative(DATA_DIR, dst) + '（当前保留策略：' +
      (hasOffsiteDir() ? '最多 ' + ARCHIVE_KEEP + ' 份' : '不删除，需配置可访问的 OFFSITE_DIR') + '）');
    return true;
  } catch (e) {
    console.error('[store] 归档失败，继续追加：', e.message);
    return false;
  }
}

/* ── 线索文件缓存 ──
   leads.jsonl 是一行一条的追加日志，解析成本随条数线性上升：实测 2 万条（8.5MB）
   解析一次 ≈ 95ms，而 /api/health 以前每次请求都整份读一遍 —— 一个不需要登录的
   接口，20 个并发就能让事件循环停 1.8 秒。
   这里用「文件签名（size + mtime）」做失效判断：命中缓存时只花一次 statSync
   （几十微秒），解析只在文件真的变过之后发生一次。
   注意：对外永远返回数组副本 —— 调用方有 .reverse() / .sort() 之类的原地操作，
   直接给缓存引用会被改乱。 */
let leadsCache = null;   // { sig, list }
let tornLines = 0;       // 最近一次解析里读不懂的行数（写到一半/人工编辑），暴露到 /api/health

function leadFileSig() {
  try {
    const s = fs.statSync(LEADS_FILE);
    return s.size + ':' + s.mtimeMs;
  } catch (e) {
    return 'none';
  }
}

function parseLeads() {
  let text;
  try { text = fs.readFileSync(LEADS_FILE, 'utf8'); } catch (e) { tornLines = 0; return []; }
  const r = foldText(text);
  tornLines = r.torn;
  return r.list;
}

/* ── 恢复导入（P0-3）──
   旧实现直接 fs.writeFileSync(leads.jsonl)：覆盖不是原子的、不 fsync，
   且把归档留在原处 —— 导出的可见记录写进热文件后，读路径又把旧归档拼一遍，
   同一条线索出现两次。这里把导入当成一次"换数据集"：
     1. 先把所有行写到同目录临时文件 + fsync；
     2. 写 restore-journal，rename 临时文件覆盖热文件（同一分区，原子）；
     3. 把旧 archive/ 整体移到 backup/pre-restore-<时间>/，不再进入读路径；
     4. 删 journal。
   崩溃恢复：init() 会读 journal —— 热文件哈希等于新内容就补做第 3 步，
   否则删临时文件、保留旧数据。 */
function sha256File(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
  catch (e) { return ''; }
}

function moveArchiveDir(backup) {
  if (!fs.existsSync(ARCHIVE_DIR)) return 0;
  let files = 0;
  try { files = fs.readdirSync(ARCHIVE_DIR).filter(function (f) { return /^leads-.*\.jsonl$/.test(f); }).length; }
  catch (e) { files = 0; }
  let dst = backup;
  for (let n = 2; fs.existsSync(dst); n++) dst = backup + '-' + n;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.renameSync(ARCHIVE_DIR, dst);
  projectLookup.invalidateArchives();
  fsyncDir(path.dirname(dst));
  clearArchiveCache();
  invalidateArchiveSummary();
  console.warn('[store] 导入前归档已移到 ' + path.relative(DATA_DIR, dst) +
    '（' + files + ' 份；仍可人工找回，不参与当前读路径）');
  return files;
}

function finishPendingRestore() {
  if (!fs.existsSync(RESTORE_JOURNAL)) return false;
  writer.exclusive();
  let j;
  try { j = JSON.parse(fs.readFileSync(RESTORE_JOURNAL, 'utf8')); }
  catch (e) {
    try { fs.renameSync(RESTORE_JOURNAL, RESTORE_JOURNAL + '.bad'); } catch (e2) { /* 忽略 */ }
    console.error('[store] restore-journal 无法解析，已改名为 .bad');
    return false;
  }
  try {
    const hotHash = sha256File(LEADS_FILE);
    if (j.phase === 'hot' || (j.phase === 'prepared' && j.hash && hotHash === j.hash)) {
      if (j.archiveBackup) moveArchiveDir(j.archiveBackup);
      try { fs.unlinkSync(RESTORE_JOURNAL); fsyncDir(DATA_DIR); } catch (e) { /* 忽略 */ }
      invalidateLeads();
      console.warn('[store] 已补完上次未完成的导入归档切换');
      return true;
    }
    /* 热文件还没被换掉：临时文件是垃圾，旧数据与旧归档都保持原样 */
    if (j.temp) { try { fs.rmSync(j.temp, { force: true }); } catch (e) { /* 忽略 */ } }
    try { fs.unlinkSync(RESTORE_JOURNAL); fsyncDir(DATA_DIR); } catch (e) { /* 忽略 */ }
    return false;
  } catch (e) {
    console.error('[store] 恢复 journal 失败：' + e.message);
    return false;
  }
}

function replaceAllLeadLines(lines) {
  writer.exclusive();
  if (!Array.isArray(lines)) throw new Error('lines 必须是数组');
  /* 快照是异步复制的：复制到一半被导入 rename 掉，会得到"半旧半新"的备份。
     导入是低频人工操作，直接让调用方稍后重试，比生成一份不可信的备份便宜。 */
  if (isSnapshotRunning()) throw new Error('快照进行中，请稍后重试');
  ensureDir();
  const text = lines.join('\n') + (lines.length ? '\n' : '');
  const folded = foldText(text);
  if (folded.torn) throw new Error('导入数据有 ' + folded.torn + ' 行无法解析');

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const tmp = path.join(DATA_DIR, '.leads-restore-' + process.pid + '-' + Date.now() + '.jsonl');
  const backup = path.join(DATA_DIR, 'backup', 'pre-restore-' + stamp);
  writeFileDurable(tmp, text);
  const hash = sha256File(tmp);
  const journal = {
    at: new Date().toISOString(),
    phase: 'prepared',
    temp: tmp,
    hash: hash,
    archiveBackup: backup,
  };
  writeFileDurable(RESTORE_JOURNAL, JSON.stringify(journal, null, 2));
  try {
    fs.renameSync(tmp, LEADS_FILE);
    fsyncDir(DATA_DIR);
    writeFileDurable(RESTORE_JOURNAL, JSON.stringify(Object.assign({}, journal, { phase: 'hot' }), null, 2));
    const archivesMoved = moveArchiveDir(backup);
    try { fs.unlinkSync(RESTORE_JOURNAL); fsyncDir(DATA_DIR); } catch (e) { /* 下次启动会补 */ }
    invalidateLeads();
    invalidateArchiveSummary();
    return { lines: lines.length, records: folded.list.length, archivesMoved: archivesMoved };
  } catch (e) {
    try { finishPendingRestore(); } catch (e2) { /* 保留 journal 给下次启动 */ }
    throw e;
  }
}

function replaceAllLeads(items) {
  return replaceAllLeadLines(leadLinesFromItems(items));
}

/* 内部用：共享数组，只读，不要交给调用方 */
function leadsList() {
  const sig = leadFileSig();
  if (leadsCache && leadsCache.sig === sig) return leadsCache.list;
  const list = parseLeads();
  leadsCache = { sig, list };
  return list;
}

/* 写操作之后主动作废：mtime 在部分文件系统上精度只有秒级，
   同一秒内追加两次可能签名不变，不能只依赖 stat。 */
function invalidateLeads() { leadsCache = null; }

/* 追加之后同步内存缓存：自己写的记录自己折进缓存，不必作废再全量重解析。
   2 万条时一次重解析 100ms、15 万条时 1s —— 高频写 + 高频读的站点会被这一下拖死。
   只有在缓存不存在（冷启动/刚被外部改动作废）时才退回「下次读时重解析」。 */
function syncCacheAfterWrite(apply) {
  if (!leadsCache) return;
  apply(leadsCache.list);
  leadsCache.sig = leadFileSig();
}

function appendLead(lead, lease) {
  writer.guardNew(lead, lease);
  ensureDir();
  rotateIfNeeded();
  const signature = leadFileSig();
  appendDurable(LEADS_FILE, JSON.stringify(lead) + '\n');
  projectLookup.afterAppend(lead, signature);
  syncCacheAfterWrite(function (list) { list.push(lead); });
  /* 首条线索落盘、且今天还没有快照时，立刻补一份 —— 不让"刚上线就丢数据"发生 */
  if (!hasSnapshot()) maybeSnapshot();
}

/* 合并补丁：同邮箱 24h 内重复提交时调用。
   只追加一行 {_op:'merge'}，不重写整库 —— 15 万条时整库重写要 3.9 秒，
   而这是公开端点，任何人都能触发。折叠在 parseLeads/foldText 里完成。 */
function appendMerge(id, patch, lease) {
  writer.guardChange(id, leadsList, lease, patch);
  if (!id || !patch || typeof patch !== 'object') return false;
  ensureDir();
  appendDurable(LEADS_FILE, JSON.stringify({ _op: 'merge', id: id, patch: patch, at: new Date().toISOString() }) + '\n');
  syncCacheAfterWrite(function (list) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].id === id) { Object.assign(list[i], patch); return; }
    }
  });
  /* 轮换放在追加之后：补丁必须和目标记录待在同一个文件里，轮换时一起进 archive，
     读的时候才折得上。先轮换会把目标移走、补丁孤零零留在新热文件里 —— 静默不生效。 */
  rotateIfNeeded();
  return true;
}

function readLeads() {
  return leadsList().slice();
}

/* O(1) 计数：/api/health 这类高频只读接口用 */
function leadCount() {
  return leadsList().length;
}

/* 最近一次解析里的残缺行数（0 才是正常）。健康检查/监控用。 */
function tornLineCount() { return tornLines; }

/* ── 启动修复：尾部残行隔离 ──
   kill -9 / 掉电时最后一行可能只写了一半。它既不算线索，又会让下一条追加
   （"半行 + 新行"）粘成一条坏行 —— 一次崩溃吃掉两条。
   策略：启动时只看文件尾 64KB；残字节**先按原始字节（base64）归档到 quarantine/ 并落盘**，
   再截断热文件。原始字节一个不丢，条数写进 stats.json，在 /api/health 暴露。
   中段坏行不在这里动（那是人工编辑/更严重的损坏），仍由 tornLines 报出来。 */
const QUARANTINE_DIR = path.join(DATA_DIR, 'quarantine');
let quarantineLines = 0;
let bootRepair = null;

function quarantineStatsFile() { return path.join(QUARANTINE_DIR, 'stats.json'); }

function readQuarantineStats() {
  try {
    const s = JSON.parse(fs.readFileSync(quarantineStatsFile(), 'utf8'));
    return { lines: s.lines || 0, bytes: s.bytes || 0, lastAt: s.lastAt || null, lastFile: s.lastFile || null };
  } catch (e) { return { lines: 0, bytes: 0, lastAt: null, lastFile: null }; }
}

function repairTornTail() {
  let size;
  try { size = fs.statSync(LEADS_FILE).size; } catch (e) { return null; }
  if (!size) return null;

  const TAIL = Math.min(size, 64 * 1024);
  const fd = fs.openSync(LEADS_FILE, 'r');
  let text;
  try {
    const buf = Buffer.alloc(TAIL);
    fs.readSync(fd, buf, 0, TAIL, size - TAIL);
    text = buf.toString('utf8');
  } finally { fs.closeSync(fd); }

  const nl = text.lastIndexOf('\n');
  if (nl === text.length - 1) return null;            // 末尾就是换行：没有残行
  const partialStart = size - TAIL + nl + 1;
  const len = size - partialStart;
  if (len <= 0) return null;

  const pfd = fs.openSync(LEADS_FILE, 'r');
  let rawBuf;
  try {
    rawBuf = Buffer.alloc(len);
    fs.readSync(pfd, rawBuf, 0, len, partialStart);
  } finally { fs.closeSync(pfd); }

  /* 完整 JSON 只是缺换行（外部工具写的）：补一个换行即可，不隔离 */
  let parsedOk = false;
  try { parsedOk = !!JSON.parse(rawBuf.toString('utf8')); } catch (e) { parsedOk = false; }
  if (parsedOk) {
    appendDurable(LEADS_FILE, '\n');
    console.warn('[store] leads.jsonl 末尾记录缺换行，已补（未隔离）');
    return { repaired: false, appendedNewline: true };
  }

  fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const qfile = path.join(QUARANTINE_DIR, 'leads-torn-' + stamp + '.jsonl');
  appendDurable(qfile, JSON.stringify({
    at: new Date().toISOString(),
    source: 'leads.jsonl',
    offset: partialStart,
    bytes: len,
    /* base64 保证原始字节一个不丢；utf8 预览仅供人看（可能是半个多字节字符） */
    raw_b64: rawBuf.toString('base64'),
    raw_preview: rawBuf.toString('utf8').slice(0, 200),
  }) + '\n');
  fs.truncateSync(LEADS_FILE, partialStart);
  fsyncFile(LEADS_FILE);

  const stats = readQuarantineStats();
  stats.lines += 1;
  stats.bytes += len;
  stats.lastAt = new Date().toISOString();
  stats.lastFile = path.basename(qfile);
  writeFileDurable(quarantineStatsFile(), JSON.stringify(stats, null, 2));

  console.warn('[store] 尾部 ' + len + ' 字节是半截记录（进程被杀/掉电），已隔离到 ' +
    path.relative(DATA_DIR, qfile) + '；原始字节未丢，热文件已截到最后一个完整换行');
  return { repaired: true, bytes: len, file: qfile };
}

/* 启动时调用一次（index.js 在 listen 之前）。无待恢复 journal 时可重复调用。 */
function init() {
  try { finishPendingRestore(); } catch (e) { console.error('[store] 恢复 journal 失败：' + e.message); }
  /* 恢复 journal 未清掉或已改名 .bad，说明 leads/归档状态无法判定，拒绝启动。 */
  const restoreBad = fs.existsSync(RESTORE_JOURNAL) ? 'STUCK' : fs.existsSync(RESTORE_JOURNAL + '.bad') ? 'BAD' : '';
  if (restoreBad) { const e = new Error('restore journal 无法确认（' + restoreBad + '）：' + RESTORE_JOURNAL); e.code = 'RESTORE_JOURNAL_' + restoreBad; throw e; }
  try {
    recoverImport();
  } catch (e) {
    console.error('[store] 导入 journal 恢复失败，拒绝带混合配置启动：' + e.message);
    throw e;
  }
  try { if (!writer.restricted()) bootRepair = repairTornTail(); } catch (e) { console.error('[store] 启动修复失败：' + e.message); }
  quarantineLines = readQuarantineStats().lines;
  invalidateLeads();
  return bootRepair;
}

function quarantineCount() { return quarantineLines; }
function fsyncMode() { return FSYNC ? 'on' : 'off'; }
function bootRepairInfo() { return bootRepair; }

/* 文件体积（只 stat，不读内容），给 /api/health 做容量观测 */
function leadsBytes() {
  try { return fs.statSync(LEADS_FILE).size; } catch (e) { return 0; }
}

const projectLookup = require('./store/lead-lookup').createLeadLookup(leadsList, LEADS_FILE, leadFileSig, ARCHIVE_DIR, listArchives);
const { findRecentByEmail, findLeadBySubmissionId } = projectLookup;

/* 线索改写：整读 → 修改 → 原子替换（tmp + rename） */
function rewriteLeads(list) {
  writer.exclusive();
  ensureDir();
  const rows = list.concat(projectLookup.compactTombstones());
  writeFileDurable(LEADS_FILE, rows.map(l => JSON.stringify(l)).join('\n') + (rows.length ? '\n' : ''));
  invalidateLeads();
}

function updateLead(id, patch) {
  const list = readLeads();
  let hit = null;
  const next = list.map(function (l) {
    if (l.id !== id) return l;
    hit = Object.assign({}, l, patch);
    return hit;
  });
  if (!hit) return null;
  rewriteLeads(next);
  return hit;
}

/* 删除：追加一行墓碑，读时整条隐藏。以前是 filter + rewriteLeads(整库)，
   15 万条时删一条要重写 21MB —— 后台低频，但没有理由为一次删除付整库的代价。
   轮换放在追加之后：墓碑必须和目标记录同文件，轮换后一起进归档才折得上。 */
function deleteLead(id) {
  writer.guardChange(id, leadsList);
  if (!id) return false;
  const hit = leadsList().some(function (l) { return l.id === id; });
  if (!hit) return false;
  ensureDir();
  appendDurable(LEADS_FILE, JSON.stringify({ _op: 'delete', id: id, at: new Date().toISOString() }) + '\n');
  syncCacheAfterWrite(function (list) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].id === id) { list.splice(i, 1); return; }
    }
  });
  rotateIfNeeded();
  return true;
}

/* 通用 JSON 配置：落盘格式/字节数统一由 json-util 定义。 */
function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')); }
  catch (e) { return fallback; }
}
function writeJson(name, obj) {
  ensureDir();
  const file = path.join(DATA_DIR, name);
  /* 口令哈希、规则、方案卡都走这里：半写一次等于把后台锁在门外，必须 fsync + 原子替换 */
  writeFileDurable(file, jsonUtil.jsonText(obj));
}

/* ── T3: 日志轮换 ──
   appendFileCapped(file, line, maxBytes)：追加前检查体积，超限则把当前文件
   改名为 .old（单代归档，简单可预期），从空文件继续。给 errors/admin-log
   这类只增不减的诊断日志用。 */
function appendFileCapped(file, line, maxBytes) {
  try {
    let size = 0;
    try { size = fs.statSync(file).size; } catch (e) { /* 不存在 */ }
    if (size > maxBytes) {
      try { fs.renameSync(file, file + '.old'); } catch (e) { /* 并发时忽略 */ }
    }
  } catch (e) { /* 轮换失败不影响写入 */ }
  fs.appendFileSync(file, line);
}
/* ── T3: 备份目录保留期（keepN 份，超出删最旧） ── */
function pruneBackups(dir, keepN) {
  if (writer.restricted()) return;
  try {
    const files = fs.readdirSync(dir)
      .filter(function (f) { return /^leads-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f); })
      .sort();
    while (files.length > keepN) {
      fs.unlinkSync(path.join(dir, files.shift()));
    }
  } catch (e) { /* 目录不存在等，忽略 */ }
}

/* 导入事务：configs/leads 共用一套 journal；init() 会补完上次未完成的导入。 */
const importTx = importTxModule.createImportTx({
  dataDir: DATA_DIR,
  leadsFile: LEADS_FILE,
  writeFileDurable: writeFileDurable,
  fsyncDir: fsyncDir,
  replaceAllLeadLines: replaceAllLeadLines,
  finishPendingRestore: finishPendingRestore,
});

function commitImport(payload) { writer.exclusive(); return importTx.commit(payload); }
function recoverImport() { if (fs.existsSync(path.join(DATA_DIR, 'import-journal.json'))) writer.exclusive(); return importTx.recover(); }

module.exports = {
  appendLead, appendMerge, readLeads, readAllLeads, leadCount, totalLeadCount, archivedLeadCount,
  listArchives, archiveSummary, leadsBytes, findRecentByEmail, findLeadBySubmissionId, invalidateLeads, tornLineCount,
  updateLead, deleteLead, readJson, writeJson, DATA_DIR, appendFileCapped, pruneBackups,
  snapshotData, maybeSnapshot, init, quarantineCount, fsyncMode, bootRepairInfo,
  foldText, leadLinesFromItems, replaceAllLeads, replaceAllLeadLines, finishPendingRestore,
  isSnapshotRunning, writeFileDurable, fsyncDir, commitImport, recoverImport,
};
