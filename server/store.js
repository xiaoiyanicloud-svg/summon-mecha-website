/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store.js
   数据存取：线索 JSONL（追加写 + 管理端改写）、规则/配置 JSON
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.jsonl');

/* 线索文件体积上限（默认 64MB ≈ 15 万条）。
   这是最后一个没有上限的增长点：分布式换 IP + 换邮箱可以合法地把文件写到把磁盘占满，
   而磁盘满会连带把备份、日志、配置全写不进去。达到上限时把老文件整体归档到
   data/archive/，新文件从空开始 —— 数据不丢，热路径有界。 */
const LEADS_MAX_BYTES = (function () {
  const n = parseInt(process.env.LEADS_MAX_BYTES || '', 10);
  return Number.isFinite(n) && n > 0 ? n : 64 * 1024 * 1024;
})();
const ARCHIVE_DIR = path.join(DATA_DIR, 'archive');
const ARCHIVE_KEEP = 12;

function ensureDir() { fs.mkdirSync(DATA_DIR, { recursive: true }); }

function pruneArchives(dir, keepN) {
  try {
    const files = fs.readdirSync(dir)
      .filter(function (f) { return /^leads-.*\.jsonl$/.test(f); })
      .sort();
    while (files.length > keepN) fs.unlinkSync(path.join(dir, files.shift()));
  } catch (e) { /* 目录不存在等，忽略 */ }
}

/* 超限就整体归档。返回 true 表示发生了轮换（调用方日志里能看出来）。 */
function rotateIfNeeded() {
  let size = 0;
  try { size = fs.statSync(LEADS_FILE).size; } catch (e) { return false; }
  if (size < LEADS_MAX_BYTES) return false;
  try {
    fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dst = path.join(ARCHIVE_DIR, 'leads-' + stamp + '.jsonl');
    fs.renameSync(LEADS_FILE, dst);
    invalidateLeads();
    pruneArchives(ARCHIVE_DIR, ARCHIVE_KEEP);
    console.warn('[store] leads.jsonl 已达 ' + (size / 1048576).toFixed(1) + 'MB 上限，归档到 ' +
      path.relative(DATA_DIR, dst) + '（保留最近 ' + ARCHIVE_KEEP + ' 份）');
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

function leadFileSig() {
  try {
    const s = fs.statSync(LEADS_FILE);
    return s.size + ':' + s.mtimeMs;
  } catch (e) {
    return 'none';
  }
}

function parseLeads() {
  try {
    return fs.readFileSync(LEADS_FILE, 'utf8').split('\n')
      .filter(function (l) { return l.trim(); })
      .map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } })
      .filter(Boolean);
  } catch (e) { return []; }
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

function appendLead(lead) {
  ensureDir();
  rotateIfNeeded();
  fs.appendFileSync(LEADS_FILE, JSON.stringify(lead) + '\n', 'utf8');
  invalidateLeads();
  /* 首条线索落盘、且今天还没有快照时，立刻补一份 —— 不让"刚上线就丢数据"发生 */
  if (!lastSnapshotAt) maybeSnapshot();
}

function readLeads() {
  return leadsList().slice();
}

/* O(1) 计数：/api/health 这类高频只读接口用 */
function leadCount() {
  return leadsList().length;
}

/* 文件体积（只 stat，不读内容），给 /api/health 做容量观测 */
function leadsBytes() {
  try { return fs.statSync(LEADS_FILE).size; } catch (e) { return 0; }
}

/* 24 小时内同邮箱的最近一条（反重复提交用）。
   文件是按时间追加的，从尾部往前扫，遇到超出窗口的记录直接停。 */
function findRecentByEmail(emailLc, withinMs) {
  const list = leadsList();
  const now = Date.now();
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    const t = Date.parse(l && l.receivedAt) || 0;
    if (now - t >= withinMs) break;
    if (!l || l.spam || typeof l.email !== 'string') continue;
    if (l.email.toLowerCase() === emailLc) return l;
  }
  return null;
}

/* 线索改写：整读 → 修改 → 原子替换（tmp + rename） */
function rewriteLeads(list) {
  ensureDir();
  const tmp = LEADS_FILE + '.tmp';
  fs.writeFileSync(tmp, list.map(function (l) { return JSON.stringify(l); }).join('\n') + (list.length ? '\n' : ''), 'utf8');
  fs.renameSync(tmp, LEADS_FILE);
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

function deleteLead(id) {
  const list = readLeads();
  const next = list.filter(function (l) { return l.id !== id; });
  if (next.length === list.length) return false;
  rewriteLeads(next);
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
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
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

function snapshotData() {
  const dir = path.join(DATA_DIR, 'backup');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
  const dst = path.join(dir, 'snap-' + stamp);
  if (fs.existsSync(dst)) return { dir: dst, files: 0, skipped: true };

  fs.mkdirSync(dst, { recursive: true });
  const files = ['leads.jsonl', 'settings.json', 'rules.json', 'solutions.json', 'admin.json'];
  let copied = 0;
  files.forEach(function (f) {
    const src = path.join(DATA_DIR, f);
    try {
      if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(dst, f)); copied++; }
    } catch (e) { console.error('[backup] 复制失败 ' + f + '：' + e.message); }
  });

  try {
    const snaps = fs.readdirSync(dir).filter(function (f) { return /^snap-/.test(f); }).sort();
    while (snaps.length > SNAPSHOT_KEEP) {
      const victim = path.join(dir, snaps.shift());
      fs.rmSync(victim, { recursive: true, force: true });
    }
  } catch (e) { /* 清理失败不影响本次快照 */ }

  /* 一个文件都没拷到（首次启动、数据目录还空）就不要留空快照：
     否则"最新快照"会是一个空目录，恢复演练和人工排查都会被它误导。 */
  if (copied === 0) {
    try { fs.rmSync(dst, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
    return { dir: dst, files: 0, skipped: true };
  }

  lastSnapshotAt = Date.now();
  try { leadsAtSnapshot = leadCount(); } catch (e) { leadsAtSnapshot = -1; }
  return { dir: dst, files: copied, skipped: false };
}

/* 写入路径调用：距上次超过 6 小时、且确实有新线索时补一份。
   判空只用内存里的时间戳与条数，不做 IO。 */
function maybeSnapshot() {
  if (lastSnapshotAt) {
    if (Date.now() - lastSnapshotAt < SNAPSHOT_GAP) return;
    if (leadsAtSnapshot >= 0 && leadCount() <= leadsAtSnapshot) return;
  }
  try { snapshotData(); }
  catch (e) { console.error('[backup]', e.message); }
}

module.exports = {
  appendLead, readLeads, leadCount, leadsBytes, findRecentByEmail, invalidateLeads,
  updateLead, deleteLead, readJson, writeJson, DATA_DIR, appendFileCapped, pruneBackups,
  snapshotData, maybeSnapshot,
};
