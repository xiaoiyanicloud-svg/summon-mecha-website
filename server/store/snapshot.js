/* ═════════════════════════════════════════════════════════
   SUMMON MECHA — server/store/snapshot.js
   整库快照：复制 DATA_DIR 关键文件到 backup/snap-<时间>/，保留最近 28 份。
   工厂接收 dataDir / fsync / 归档清单 / 条数回调，避免与 store.js 循环依赖。
   ═════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');

function createSnapshot(options) {
  const dataDir = options.dataDir;
  const continuity = require('../legacy-continuity');
  const FSYNC = !!options.fsyncEnabled;
  const listArchives = options.listArchives;
  const leadCount = options.leadCount;

  /* 只备份 leads.jsonl 是不够的：规则、方案卡、扩展配置都在同一目录，
     恢复时缺一份就等于回到半旧状态。这里把 DATA_DIR 下的关键数据文件拷进
     backup/snap-<时间>/，保留最近 28 份。
     注意：admin.json 是口令哈希，不放进数据快照——恢复数据不应回滚认证；
     旧快照可能仍含 admin.json，恢复时不要覆盖当前 DATA_DIR/admin.json。
     这是"同盘备份"，防误删和逻辑损坏，不防磁盘/整机故障 ——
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
  function hasSnapshot() { return lastSnapshotAt > 0; }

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

  /* 快照目录的 fsync 不能走 durable.js 的同步版本：64MB 复制完之后
     这里再 fdatasyncSync/fsyncSync，事件循环会被单独卡 100–300ms。
     用 FileHandle 的异步版本，把同样两件事放到线程池。 */
  async function fsyncDirAsync(dir) {
    if (!FSYNC || process.platform === 'win32') return;
    let fh = null;
    try {
      fh = await fsp.open(dir, 'r');
      await fh.sync();
    } catch (e) { /* 平台/权限不支持，与旧实现一致：不阻塞快照 */ }
    finally { if (fh) { try { await fh.close(); } catch (e) { /* noop */ } } }
  }

  /* tmp → fdatasync → rename → 目录 fsync 的异步版本。
     只用于快照里的 manifest/snapshot.json；正文复制仍然走 pipeline + fsyncPath。 */
  async function writeFileDurableAsync(file, data) {
    const tmp = file + '.tmp';
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    const fh = await fsp.open(tmp, 'w');
    try {
      let off = 0;
      while (off < buf.length) {
        const r = await fh.write(buf, off, buf.length - off);
        if (!r || !r.bytesWritten) throw new Error('short write');
        off += r.bytesWritten;
      }
      if (FSYNC) await fh.datasync();
    } finally {
      await fh.close();
    }
    await fsp.rename(tmp, file);
    await fsyncDirAsync(path.dirname(file));
  }

  async function exists(p) {
    try { await fsp.access(p); return true; } catch (e) { return false; }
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
      const before = continuity.begin(dataDir);
      const dir = path.join(dataDir, 'backup');
      await fsp.mkdir(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      const base = path.join(dir, 'snap-' + stamp);
      if (await exists(base)) return { dir: base, files: 0, skipped: true };

      partial = base + '.' + process.pid + '.' + SNAPSHOT_TOKEN + '.partial';
      /* 上次崩溃留下的半份：直接丢掉，绝不能让它被当成完整快照同步出去。
         pid 区分跨进程，SNAPSHOT_TOKEN 区分同进程的两个 store 实例（测试会这样加载），
         同分钟启动也必须各写各的，不能共用一个 .partial 目录。 */
      try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
      await fsp.mkdir(partial, { recursive: true });
      const files = ['leads.jsonl', 'settings.json', 'rules.json', 'solutions.json', 'products.json',
        'products.base.json', 'products.overrides.json', 'advisor-knowledge.json'];
      const copiedNames = [];
      let copied = 0;
      for (const f of files) {
        const src = path.join(dataDir, f);
        try {
          if (!(await exists(src))) continue;
          const to = path.join(partial, f);
          /* 不能用 fsp.copyFile：Windows 的 CopyFileW 打开源文件时不允许并发写，
             复制窗口里来一条线索，append 的 openSync 会直接 EBUSY —— 公开表单 500。
             改成流拷贝（普通 CreateFile 共享读写），复制期间追加照常。 */
          await pipeline(fs.createReadStream(src), fs.createWriteStream(to));
          /* 副本也要落盘：快照的全部意义是"机器没了它还在"，只在页缓存里的副本不算数。 */
          await fsyncPath(to);
          copied++;
          copiedNames.push(f);
        } catch (e) { if (before) throw e; console.error('[backup] 复制失败 ' + f + '：' + e.message); }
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
          await writeFileDurableAsync(path.join(partial, 'archive-manifest.json'), JSON.stringify({
            at: new Date().toISOString(),
            archives: archives,
            note: '归档正文不随快照复制；异地副本见 OFFSITE_DIR/archive/',
          }, null, 2));
          copied++;
          copiedNames.push('archive-manifest.json');
        }
      } catch (e) { if (before) throw e; console.error('[backup] 写归档清单失败：' + e.message); }

      /* 一个文件都没拷到（首次启动、数据目录还空）就不要留空快照。 */
      if (copied === 0) {
        try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
        return { dir: base, files: 0, skipped: true };
      }

      /* 完成标记最后写；没有它的 snap-*.partial 永远不会被改成正式名字。 */
      let leadsBytes = 0;
      try { leadsBytes = (await fsp.stat(path.join(partial, 'leads.jsonl'))).size; } catch (e) { /* 没线索文件则记 0 */ }
      await writeFileDurableAsync(path.join(partial, 'snapshot.json'), JSON.stringify({
        schema: 1,
        complete: true,
        ...await continuity.seal(before, partial, copiedNames),
        at: new Date().toISOString(),
        files: copiedNames.concat(['snapshot.json']),
        leadsBytes: leadsBytes,
      }, null, 2));
      copied++;

      /* 同一分区 rename 是原子的：offsite 只会看到完整目录，不会复制到一半。
         若同分钟已有另一个进程先完成，直接让位，不覆盖也不报错。 */
      if (await exists(base)) {
        try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
        partial = '';
        return { dir: base, files: 0, skipped: true };
      }
      try {
        await fsp.rename(partial, base);
      } catch (e) {
        if (await exists(base)) {
          try { await fsp.rm(partial, { recursive: true, force: true }); } catch (e2) { /* 忽略 */ }
          partial = '';
          return { dir: base, files: 0, skipped: true };
        }
        throw e;
      }
      partial = '';
      await fsyncDirAsync(dir);

      // 已移交的快照必须另行批准保留和清退，不按老份数自动删除。
      if (!before) {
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
      }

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

  return { snapshotData, maybeSnapshot, isSnapshotRunning, hasSnapshot };
}

module.exports = { createSnapshot };
