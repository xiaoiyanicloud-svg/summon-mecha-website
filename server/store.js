/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store.js
   数据存取：线索 JSONL（追加写 + 管理端改写）、规则/配置 JSON
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const fsp = fs.promises;
const { pipeline } = require('stream/promises');
const config = require('./config');

const DATA_DIR = config.DATA_DIR;
const LEADS_FILE = path.join(DATA_DIR, 'leads.jsonl');
const RESTORE_JOURNAL = path.join(DATA_DIR, 'restore-journal.json');

/* 线索文件体积上限（默认 64MB ≈ 15 万条）。
   这是最后一个没有上限的增长点：分布式换 IP + 换邮箱可以合法地把文件写到把磁盘占满，
   而磁盘满会连带把备份、日志、配置全写不进去。达到上限时把老文件整体归档到
   data/archive/，新文件从空开始 —— 数据不丢，热路径有界。
   非法值由 config.js 启动失败，不再静默回落默认值。 */
const LEADS_MAX_BYTES = config.LEADS_MAX_BYTES;
const ARCHIVE_DIR = path.join(DATA_DIR, 'archive');
const ARCHIVE_KEEP = 12;

function ensureDir() { fs.mkdirSync(DATA_DIR, { recursive: true }); }

/* ── 写耐久（fsync）──
   appendFileSync 只把字节交给内核页缓存，函数返回不等于落盘：进程被 kill 不丢，
   整机掉电 / 内核崩溃会丢最后若干行 —— 而丢的正好是刚收到、还没进快照的那条线索。
   这里把「写 → fdatasync → 关」走全；rename 之后同步目录项。
   LEADS_FSYNC=0 只给一次性/CI 环境用：等于把 RPO 交还给运气，/api/health 会显示 off。 */
const FSYNC = config.LEADS_FSYNC;

function fsyncFile(file) {
  const fd = fs.openSync(file, 'r+');
  try { fs.fdatasyncSync(fd); } finally { fs.closeSync(fd); }
}

/* Windows 不支持对目录 fsync（open 'r' 直接 EPERM），这类平台只能靠文件系统日志；
   失败一律吞掉，绝不因为"目录同步不了"影响主流程。 */
function fsyncDir(dir) {
  if (process.platform === 'win32') return;
  let fd;
  try { fd = fs.openSync(dir, 'r'); fs.fsyncSync(fd); }
  catch (e) { /* 平台/权限不支持 */ }
  finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (e) { /* noop */ } } }
}

/* 追加一行并落盘。write 可能短写，必须循环到写完。 */
function appendDurable(file, line) {
  const buf = Buffer.from(line, 'utf8');
  const fd = fs.openSync(file, 'a');
  try {
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
    if (FSYNC) fs.fdatasyncSync(fd);
  } finally { fs.closeSync(fd); }
}

/* tmp + fsync + rename + 目录 fsync：原子替换，且"替换"本身也是耐久的 */
function writeFileDurable(file, data) {
  const tmp = file + '.tmp';
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const fd = fs.openSync(tmp, 'w');
  try {
    let off = 0;
    while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
    if (FSYNC) fs.fdatasyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  fsyncDir(path.dirname(file));
}

let pruneWarned = false;

/* 归档清理：**没有异地副本就不删**。
   归档是这台机器上唯一一份历史线索，删掉就真的没有了。OFFSITE_DIR 配好
   （NAS / 移动硬盘 / 云盘同步目录，见 _tools/offsite-backup.mjs）之后才允许按份数淘汰。 */
function hasOffsiteDir() {
  if (!config.OFFSITE_DIR) return false;
  try { return fs.statSync(config.OFFSITE_DIR).isDirectory(); } catch (e) { return false; }
}

function pruneArchives(dir, keepN) {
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

/* ── 归档（rotate 出来的历史文件）──
   轮换本身没问题，问题在轮换之后：归档文件只被写、从没被读过，
   后台/导出/去重全看不见它，等于「把历史扫进地毯下面」。
   这里补上只读视图：清单、条数（按文件签名缓存，归档不可变所以只算一次）、
   以及导出用的全量解析。热路径（/api/health、列表）不碰这些函数。 */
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

const archiveLineCache = new Map();   // name -> { sig, lines }

/* /api/health 每次都要报"几份归档、多少字节"。readdir + 逐份 stat 在并发下是
   实打实的系统调用开销（20 并发时能把 p95 顶高 30ms+），这里缓存 1 秒 ——
   归档只会在轮换时变化，1 秒的滞后没有任何业务含义。 */
let archiveSummaryCache = { at: 0, files: 0, bytes: 0 };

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

/* 导出/迁移用：归档 + 当前文件，按时间顺序（归档文件名带 ISO 时间戳，天然有序） */
function readAllLeads() {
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

/* 把一份 JSONL 文本折成对象数组。
   _op:'merge' 是「合并补丁」：只追加一行，读的时候折叠到目标条目上。
   _op:'delete' 是「墓碑」：后台删除不再整库重写，只追加一行，读时整条隐藏。
     两条都必须在记录全部读完后再应用，否则墓碑/补丁写在记录前面（跨轮换）就折不上。 */
function foldText(text) {
  const records = [];
  const merges = [];
  const deleted = new Set();
  let torn = 0;
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].trim();
    if (!s) continue;
    let o;
    try { o = JSON.parse(s); } catch (e) { torn++; continue; }
    if (!o || typeof o !== 'object') { torn++; continue; }
    if (o._op === 'merge') { merges.push(o); continue; }
    if (o._op === 'delete') { if (typeof o.id === 'string') deleted.add(o.id); continue; }
    records.push(o);
  }
  const list = [];
  const byId = new Map();
  for (let i = 0; i < records.length; i++) {
    const o = records[i];
    if (typeof o.id === 'string') {
      if (deleted.has(o.id)) continue;
      byId.set(o.id, list.length);
    }
    list.push(o);
  }
  for (let i = 0; i < merges.length; i++) {
    const m = merges[i];
    const at = byId.get(m.id);
    if (at !== undefined && m.patch && typeof m.patch === 'object') Object.assign(list[at], m.patch);
  }
  return { list, torn };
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

function leadLineFromItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new Error('线索记录必须是对象');
  }
  if (item._op === 'merge') {
    if (typeof item.id !== 'string' || !item.id) throw new Error('merge 缺 id');
    if (!item.patch || typeof item.patch !== 'object' || Array.isArray(item.patch)) {
      throw new Error('merge 缺 patch 对象');
    }
    return JSON.stringify(item);
  }
  if (item._op === 'delete') {
    if (typeof item.id !== 'string' || !item.id) throw new Error('delete 缺 id');
    return JSON.stringify(item);
  }
  if (item._op) throw new Error('未知 _op: ' + item._op);
  if (typeof item.id !== 'string' || !item.id) throw new Error('线索缺 id');
  if (!item.email) throw new Error('线索缺 email');
  return JSON.stringify(item);
}

function leadLinesFromItems(items) {
  if (!Array.isArray(items)) throw new Error('leads 必须是数组');
  return items.map(leadLineFromItem);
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
  fsyncDir(path.dirname(dst));
  archiveLineCache.clear();
  invalidateArchiveSummary();
  console.warn('[store] 导入前归档已移到 ' + path.relative(DATA_DIR, dst) +
    '（' + files + ' 份；仍可人工找回，不参与当前读路径）');
  return files;
}

function finishPendingRestore() {
  if (!fs.existsSync(RESTORE_JOURNAL)) return false;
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
  if (!Array.isArray(lines)) throw new Error('lines 必须是数组');
  /* 快照是异步复制的：复制到一半被导入 rename 掉，会得到"半旧半新"的备份。
     导入是低频人工操作，直接让调用方稍后重试，比生成一份不可信的备份便宜。 */
  if (snapshotRunning) throw new Error('快照进行中，请稍后重试');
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

function appendLead(lead) {
  ensureDir();
  rotateIfNeeded();
  appendDurable(LEADS_FILE, JSON.stringify(lead) + '\n');
  syncCacheAfterWrite(function (list) { list.push(lead); });
  /* 首条线索落盘、且今天还没有快照时，立刻补一份 —— 不让"刚上线就丢数据"发生 */
  if (!lastSnapshotAt) maybeSnapshot();
}

/* 合并补丁：同邮箱 24h 内重复提交时调用。
   只追加一行 {_op:'merge'}，不重写整库 —— 15 万条时整库重写要 3.9 秒，
   而这是公开端点，任何人都能触发。折叠在 parseLeads/foldText 里完成。 */
function appendMerge(id, patch) {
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

/* 启动时调用一次（index.js 在 listen 之前）。可重复调用，幂等。 */
function init() {
  try { finishPendingRestore(); } catch (e) { console.error('[store] 恢复 journal 失败：' + e.message); }
  try { bootRepair = repairTornTail(); } catch (e) { console.error('[store] 启动修复失败：' + e.message); }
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

/* 24 小时内同邮箱的最近一条（反重复提交用）。
   文件是按时间追加的，从尾部往前扫；只有「日期可解析且确实超出窗口」才停。
   原实现是 `Date.parse(...) || 0` 后直接 break —— 末尾只要有一条缺 receivedAt 的老记录，
   整个去重就永远失效，重复提交重新变成整库重写。 */
function findRecentByEmail(emailLc, withinMs) {
  const list = leadsList();
  const now = Date.now();
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    const t = Date.parse(l && l.receivedAt);
    if (Number.isFinite(t) && now - t >= withinMs) break;
    if (!l || l.spam || typeof l.email !== 'string') continue;
    if (l.email.toLowerCase() === emailLc) return l;
  }
  return null;
}

/* 线索改写：整读 → 修改 → 原子替换（tmp + rename） */
function rewriteLeads(list) {
  ensureDir();
  writeFileDurable(LEADS_FILE, list.map(function (l) { return JSON.stringify(l); }).join('\n') + (list.length ? '\n' : ''));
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

/* 通用 JSON 配置（rules.json / settings.json） */
function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')); }
  catch (e) { return fallback; }
}

function writeJson(name, obj) {
  ensureDir();
  const file = path.join(DATA_DIR, name);
  /* 口令哈希、规则、方案卡都走这里：半写一次等于把后台锁在门外，必须 fsync + 原子替换 */
  writeFileDurable(file, JSON.stringify(obj, null, 2));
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
  try {
    const files = fs.readdirSync(dir)
      .filter(function (f) { return /^leads-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f); })
      .sort();
    while (files.length > keepN) {
      fs.unlinkSync(path.join(dir, files.shift()));
    }
  } catch (e) { /* 目录不存在等，忽略 */ }
}

/* ── 整库快照 ──
   只备份 leads.jsonl 是不够的：口令哈希、规则、方案卡、扩展配置都在同一目录，
   恢复时缺一份就等于回到半旧状态。这里把 DATA_DIR 下的关键文件整体拷进
   backup/snap-<时间>/，保留最近 14 份。
   注意：这是"同盘备份"，防误删和逻辑损坏，不防磁盘/整机故障 ——
   真正的异地备份见 README「备份出机器」。 */
const SNAPSHOT_KEEP = 28;

/* 上次成功快照的时间与当时的线索条数。0 表示"还没有任何快照"——首次写入时必须补一份，
   否则会出现"服务启动时没数据 → 跳过快照 → 第一条线索进来后再等 24 小时"的空窗。 */
let lastSnapshotAt = 0;
let leadsAtSnapshot = -1;
const SNAPSHOT_GAP = 6 * 3600 * 1000;   // 最短间隔 6 小时
let snapshotRunning = false;             // 同一时刻只允许一份快照在写
const SNAPSHOT_TOKEN = crypto.randomBytes(4).toString('hex');
function isSnapshotRunning() { return snapshotRunning; }

/* 异步版快照前的收尾：复制过程中可能有 append 落进来，副本最后一行可能是半截。
   就地截到最后一个换行符 —— 快照宁可少一条，也不能留一条 JSON 断尾，
   否则恢复后第一次 parse 就会把它和新记录粘在一起。
   只读文件尾 64KB，不做全文扫描。 */
async function trimPartialTail(file) {
  let fh = null;
  try {
    fh = await fsp.open(file, 'r+');
    const st = await fh.stat();
    if (!st.size) return 0;
    const len = Math.min(65536, st.size);
    const buf = Buffer.alloc(len);
    await fh.read(buf, 0, len, st.size - len);
    if (buf[len - 1] === 0x0a) return 0;          // 正好以换行结尾
    const idx = buf.lastIndexOf(0x0a);
    if (idx < 0) return 0;                        // 整段没有换行：不动，交给人工判断
    const keep = st.size - len + idx + 1;
    await fh.truncate(keep);
    await fh.sync();
    return st.size - keep;
  } catch (e) {
    return 0;
  } finally {
    if (fh) { try { await fh.close(); } catch (e) { /* noop */ } }
  }
}

async function fsyncPath(file) {
  if (!FSYNC) return;
  let fh = null;
  try {
    fh = await fsp.open(file, 'r+');
    /* fdatasync：只保证数据落盘，不刷 inode 元数据；与 append 路径同一语义 */
    await new Promise(function (resolve, reject) {
      fs.fdatasync(fh.fd, function (e) { if (e) reject(e); else resolve(); });
    });
  } finally {
    if (fh) { try { await fh.close(); } catch (e) { /* noop */ } }
  }
}

/* ── 快照（异步） ──
   v1 是 fs.copyFileSync + fsyncFile，23MB × 5 份要 ~600ms，64MB 上限时约 2 秒。
   这 2 秒发生在**服务进程的事件循环里**：24 小时一次、以及进程内首条线索时一次，
   期间所有请求排队。备份不该以整站停顿为代价，所以改成 fs.promises：
   复制与 fsync 都在线程池里，主循环只处理回调。
   代价与约束：
   · 复制期间新追加的记录可能只被复制到一半 —— 由 trimPartialTail 截到行边界；
   · 同一时刻只跑一份（snapshotRunning），重叠调用返回 skipped:'busy'；
   · lastSnapshotAt 在完成后才更新，失败会在下一次 append 时重试。 */
async function snapshotData() {
  if (snapshotRunning) return { dir: '', files: 0, skipped: true, reason: 'busy' };
  snapshotRunning = true;
  let partial = '';
  try {
    const dir = path.join(DATA_DIR, 'backup');
    await fsp.mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    const base = path.join(dir, 'snap-' + stamp);
    if (fs.existsSync(base)) return { dir: base, files: 0, skipped: true };

    partial = base + '.' + process.pid + '.' + SNAPSHOT_TOKEN + '.partial';
    /* 上次崩溃留下的半份：直接丢掉，绝不能让它被当成完整快照同步出去。
       pid 区分跨进程，SNAPSHOT_TOKEN 区分同进程的两个 store 实例（测试会这样加载），
       同分钟启动也必须各写各的，不能共用一个 .partial 目录。 */
    try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
    await fsp.mkdir(partial, { recursive: true });
    const files = ['leads.jsonl', 'settings.json', 'rules.json', 'solutions.json', 'admin.json', 'products.json'];
    const copiedNames = [];
    let copied = 0;
    for (const f of files) {
      const src = path.join(DATA_DIR, f);
      try {
        if (!fs.existsSync(src)) continue;
        const to = path.join(partial, f);
        /* 不能用 fsp.copyFile：Windows 的 CopyFileW 打开源文件时不允许并发写，
           复制窗口里来一条线索，append 的 openSync 会直接 EBUSY —— 公开表单 500。
           改成流拷贝（普通 CreateFile 共享读写），复制期间追加照常。 */
        await pipeline(fs.createReadStream(src), fs.createWriteStream(to));
        /* 副本也要落盘：快照的全部意义是"机器没了它还在"，只在页缓存里的副本不算数。 */
        await fsyncPath(to);
        copied++;
        copiedNames.push(f);
      } catch (e) { console.error('[backup] 复制失败 ' + f + '：' + e.message); }
    }

    /* 复制窗口内的半行：截掉，别让恢复端读到断尾 */
    try {
      const cut = await trimPartialTail(path.join(partial, 'leads.jsonl'));
      if (cut) console.warn('[backup] 快照尾部半行已截断 ' + cut + ' 字节（复制期间有新写入）');
    } catch (e) { /* 文件不存在等，忽略 */ }

    /* 归档清单：归档文件本身不拷进每份快照（12 × 64MB × 28 份会把盘吃光），
       但必须记下「当时存在哪些归档、多大」，恢复时才知道缺了什么。 */
    try {
      const archives = listArchives();
      if (archives.length) {
        writeFileDurable(path.join(partial, 'archive-manifest.json'), JSON.stringify({
          at: new Date().toISOString(),
          archives: archives,
          note: '归档正文不随快照复制；异地副本见 OFFSITE_DIR/archive/',
        }, null, 2));
        copied++;
        copiedNames.push('archive-manifest.json');
      }
    } catch (e) { console.error('[backup] 写归档清单失败：' + e.message); }

    /* 一个文件都没拷到（首次启动、数据目录还空）就不要留空快照。 */
    if (copied === 0) {
      try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
      return { dir: base, files: 0, skipped: true };
    }

    /* 完成标记最后写；没有它的 snap-*.partial 永远不会被改成正式名字。 */
    writeFileDurable(path.join(partial, 'snapshot.json'), JSON.stringify({
      schema: 1,
      complete: true,
      at: new Date().toISOString(),
      files: copiedNames.concat(['snapshot.json']),
      leadsBytes: (function () { try { return fs.statSync(path.join(partial, 'leads.jsonl')).size; } catch (e) { return 0; } })(),
    }, null, 2));
    copied++;

    /* 同一分区 rename 是原子的：offsite 只会看到完整目录，不会复制到一半。
       若同分钟已有另一个进程先完成，直接让位，不覆盖也不报错。 */
    if (fs.existsSync(base)) {
      try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
      partial = '';
      return { dir: base, files: 0, skipped: true };
    }
    try {
      await fsp.rename(partial, base);
    } catch (e) {
      if (fs.existsSync(base)) {
        try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e2) { /* 忽略 */ }
        partial = '';
        return { dir: base, files: 0, skipped: true };
      }
      throw e;
    }
    partial = '';
    fsyncDir(dir);

    try {
      const snaps = (await fsp.readdir(dir)).filter(function (f) {
        return /^snap-/.test(f) && !f.endsWith('.partial');
      }).sort();
      let over = snaps.length - SNAPSHOT_KEEP;
      for (const name of snaps) {
        if (over-- <= 0) break;
        await fsp.rm(path.join(dir, name), { recursive: true, force: true });
      }
    } catch (e) { /* 清理失败不影响本次快照 */ }

    lastSnapshotAt = Date.now();
    try { leadsAtSnapshot = leadCount(); } catch (e) { leadsAtSnapshot = -1; }
    return { dir: base, files: copied, skipped: false };
  } finally {
    snapshotRunning = false;
    if (partial) { try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 已改名或忽略 */ } }
  }
}

/* 写入路径调用：距上次超过 6 小时、且确实有新线索时补一份。
   判空只用内存里的时间戳与条数，不做 IO；真正复制异步跑，不挡当前请求。 */
function maybeSnapshot() {
  if (lastSnapshotAt) {
    if (Date.now() - lastSnapshotAt < SNAPSHOT_GAP) return Promise.resolve({ skipped: true });
    if (leadsAtSnapshot >= 0 && leadCount() <= leadsAtSnapshot) return Promise.resolve({ skipped: true });
  }
  return snapshotData().catch(function (e) {
    console.error('[backup]', e.message);
    return { skipped: true };
  });
}

module.exports = {
  appendLead, appendMerge, readLeads, readAllLeads, leadCount, totalLeadCount, archivedLeadCount,
  listArchives, archiveSummary, leadsBytes, findRecentByEmail, invalidateLeads, tornLineCount,
  updateLead, deleteLead, readJson, writeJson, DATA_DIR, appendFileCapped, pruneBackups,
  snapshotData, maybeSnapshot, init, quarantineCount, fsyncMode, bootRepairInfo,
  foldText, leadLinesFromItems, replaceAllLeads, replaceAllLeadLines, finishPendingRestore,
  isSnapshotRunning,
};
