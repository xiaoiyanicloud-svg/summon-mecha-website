#!/usr/bin/env node
/* offsite-backup.mjs — 把本地快照同步到"机器之外"，并验证副本真的可用
   ─────────────────────────────────────────────────────────────
   为什么不能只靠 server 的每日快照：快照和源数据在同一块盘上，防误删、防逻辑损坏，
   但磁盘坏、整机丢、误格式化时会一起没。

   用法：
     OFFSITE_DIR=/mnt/nas/summonmecha node _tools/offsite-backup.mjs
     node _tools/offsite-backup.mjs --verify-only      # 只校验目标端已有副本
     node _tools/offsite-backup.mjs --all              # 同步全部快照（默认只补最近 3 份）
     node _tools/offsite-backup.mjs --self-test        # 造临时数据跑通全流程，不需要任何外部存储

   OFFSITE_DIR 可以是：挂载的 NAS / 移动硬盘 / 云盘同步目录（OneDrive、iCloud、坚果云）/
   rclone mount 出来的路径。真正跨云的对象存储建议用 rclone sync，见 README 10.5。

   每次同步后写 manifest.json（每个文件的 sha256 + 字节数），--verify-only 会重算哈希，
   所以"复制成功"和"副本完好"是两件事，这里只认后者。
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = process.env.DATA_DIR || path.join(ROOT, 'server', 'data');
const SRC_SNAPS = path.join(SRC_DIR, 'backup');
const OFFSITE = process.env.OFFSITE_DIR || '';
const KEEP = parseInt(process.env.OFFSITE_KEEP || '28', 10);

const argv = process.argv.slice(2);
const VERIFY_ONLY = argv.includes('--verify-only');
const ALL = argv.includes('--all');
const SELF_TEST = argv.includes('--self-test');

const log = (...a) => console.log(...a);
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function snapshotComplete(dir) {
  const marker = path.join(dir, 'snapshot.json');
  if (!fs.existsSync(marker)) return true;   // 旧快照没有完成标记，按历史格式接受
  try {
    const j = JSON.parse(fs.readFileSync(marker, 'utf8'));
    return !!j && j.complete === true;
  } catch (e) { return false; }
}

function listSnaps(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /^snap-/.test(f) && !f.endsWith('.partial') && fs.statSync(path.join(dir, f)).isDirectory())
    .filter((f) => snapshotComplete(path.join(dir, f)))
    .sort();
}

function readManifest(target) {
  const f = path.join(target, 'manifest.json');
  if (!fs.existsSync(f)) return { updatedAt: null, snapshots: {} };
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { return { updatedAt: null, snapshots: {} }; }
}

function writeManifest(target, manifest) {
  const f = path.join(target, 'manifest.json');
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmp, f);
}

/* 复制一个快照目录，并返回文件指纹表 */
function copySnap(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  const files = {};
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name);
    if (!fs.statSync(from).isFile()) continue;
    const to = path.join(dst, name);
    fs.copyFileSync(from, to);
    files[name] = { size: fs.statSync(to).size, sha256: sha256(to) };
  }
  return files;
}

/* 校验副本：哈希、字节数、线索行数 */
function verifySnap(dst, expected) {  const problems = [];
  if (!fs.existsSync(dst)) return ['目标快照目录不存在'];
  if (!snapshotComplete(dst)) problems.push('snapshot.json 未标记 complete（半份快照）');
  for (const [name, meta] of Object.entries(expected || {})) {
    const f = path.join(dst, name);
    if (!fs.existsSync(f)) { problems.push(name + '：缺失'); continue; }
    const size = fs.statSync(f).size;
    if (size !== meta.size) problems.push(name + '：字节数不符 ' + size + ' ≠ ' + meta.size);
    else if (sha256(f) !== meta.sha256) problems.push(name + '：哈希不符');
  }
  const leads = path.join(dst, 'leads.jsonl');
  if (fs.existsSync(leads)) {
    const n = fs.readFileSync(leads, 'utf8').split('\n').filter((l) => l.trim()).length;
    if (n === 0) problems.push('leads.jsonl 为空');
    let bad = 0;
    fs.readFileSync(leads, 'utf8').split('\n').filter((l) => l.trim()).forEach((l) => {
      try { JSON.parse(l); } catch (e) { bad++; }
    });
    if (bad) problems.push('leads.jsonl 有 ' + bad + ' 行无法解析');
  }
  return problems;
}

/* ── 归档同步 ──
   服务端超过 64MB 会把 leads.jsonl 整体改名进 data/archive/，那之后热文件从
   N 行掉到 1 行。以前这里只同步 backup/snap-*（快照里只有 5 个根文件），
   归档既不进快照、也不出机器 —— 等于"历史线索只存在于这台机器的这块盘上"。
   现在把 archive/*.jsonl 全量镜像到 OFFSITE/archive/，归档不可变，按 name+size+hash 判重。 */
function listArchiveFiles(archiveDir) {
  if (!fs.existsSync(archiveDir)) return [];
  return fs.readdirSync(archiveDir).filter((f) => /^leads-.*\.jsonl$/.test(f)).sort();
}

function copyArchives(archiveDir, target) {
  const names = listArchiveFiles(archiveDir);
  if (!names.length) return { copied: 0, skipped: 0, files: {} };
  const dstDir = path.join(target, 'archive');
  fs.mkdirSync(dstDir, { recursive: true });
  const files = {};
  let copied = 0, skipped = 0;
  for (const name of names) {
    const from = path.join(archiveDir, name);
    const to = path.join(dstDir, name);
    const size = fs.statSync(from).size;
    const sum = sha256(from);
    files[name] = { size, sha256: sum };
    /* 目标端已有同尺寸同哈希就直接跳过：归档动辄几十 MB，没必要每次重拷 */
    if (fs.existsSync(to) && fs.statSync(to).size === size && sha256(to) === sum) { skipped++; continue; }
    fs.copyFileSync(from, to);
    copied++;
  }
  return { copied, skipped, files };
}

function verifyArchives(target, expected) {
  const problems = [];
  for (const [name, meta] of Object.entries(expected || {})) {
    const f = path.join(target, 'archive', name);
    if (!fs.existsSync(f)) { problems.push('archive/' + name + '：缺失'); continue; }
    const size = fs.statSync(f).size;
    if (size !== meta.size) problems.push('archive/' + name + '：字节数不符 ' + size + ' ≠ ' + meta.size);
    else if (sha256(f) !== meta.sha256) problems.push('archive/' + name + '：哈希不符');
  }
  return problems;
}

function sync({ srcDir, target, all, quiet }) {
  const snaps = listSnaps(srcDir);
  /* 归档和快照是兄弟目录：data/backup/snap-* 与 data/archive/*.jsonl */
  const archiveDir = path.join(path.dirname(srcDir), 'archive');
  const archiveNames = listArchiveFiles(archiveDir);
  if (!snaps.length && !archiveNames.length) {
    if (!quiet) log('源端还没有任何快照或归档（' + srcDir + '），先在服务端产生数据再来同步。');
    return { copied: 0, verified: 0, failures: [], snaps: 0 };
  }
  fs.mkdirSync(target, { recursive: true });
  const manifest = readManifest(target);
  const wanted = all ? snaps : snaps.slice(-3);

  const failures = [];
  let copied = 0;
  let verified = 0;

  for (const name of wanted) {
    const src = path.join(srcDir, name);
    const dst = path.join(target, name);
    const files = copySnap(src, dst);
    const problems = verifySnap(dst, files);
    if (problems.length) {
      failures.push(name + '：' + problems.join('；'));
    } else {
      copied++;
      verified++;
      manifest.snapshots[name] = { files, verifiedAt: new Date().toISOString() };
      if (!quiet) log('  ✓ ' + name + '  ' + Object.keys(files).length + ' 个文件，校验通过');
    }
  }

  /* 归档：只增不删，全量镜像 + 哈希校验 */
  let archCopied = 0;
  if (archiveNames.length) {
    const r = copyArchives(archiveDir, target);
    archCopied = r.copied;
    const problems = verifyArchives(target, r.files);
    if (problems.length) failures.push('archive：' + problems.join('；'));
    else {
      manifest.archives = Object.assign({}, r.files);
      if (!quiet) log('  ✓ 归档 ' + archiveNames.length + ' 份（新拷 ' + r.copied + '，已存在 ' + r.skipped + '），哈希校验通过');
    }
  }

  /* 目标端保留份数 */
  const offsiteSnaps = listSnaps(target);
  const drop = offsiteSnaps.length - KEEP;
  if (drop > 0) {
    offsiteSnaps.slice(0, drop).forEach((n) => {
      fs.rmSync(path.join(target, n), { recursive: true, force: true });
      delete manifest.snapshots[n];
      if (!quiet) log('  · 清理旧快照 ' + n);
    });
  }

  manifest.updatedAt = new Date().toISOString();
  manifest.snapshots = Object.fromEntries(Object.entries(manifest.snapshots).filter(([k]) => offsiteSnaps.includes(k) || wanted.includes(k)));
  writeManifest(target, manifest);
  return { copied, verified, failures, snaps: snaps.length, archives: archiveNames.length, archCopied };
}

function verifyAll({ target }) {
  const manifest = readManifest(target);
  const names = Object.keys(manifest.snapshots);
  const failures = [];
  let verified = 0;
  for (const name of names.sort()) {
    const problems = verifySnap(path.join(target, name), manifest.snapshots[name].files);
    if (problems.length) failures.push(name + '：' + problems.join('；'));
    else { verified++; log('  ✓ ' + name + ' 完好'); }
  }
  /* 归档也一起校验：只验快照等于没验历史线索 */
  const archNames = Object.keys(manifest.archives || {});
  if (archNames.length) {
    const problems = verifyArchives(target, manifest.archives);
    if (problems.length) failures.push('archive：' + problems.join('；'));
    else log('  ✓ 归档 ' + archNames.length + ' 份完好');
  }
  if (!names.length && !archNames.length) {
    log('目标端没有 manifest 记录（' + target + '），先跑一次同步。');
    return { failures: ['没有可校验的记录'], verified: 0 };
  }
  return { failures, verified };
}

/* ── 自测：不碰真实数据，也不依赖任何外部存储 ── */
function selfTest() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-offsite-'));
  const dataDir = path.join(base, 'data');
  const snap = path.join(dataDir, 'backup', 'snap-2026-01-01T00-00');
  const target = path.join(base, 'remote');
  fs.mkdirSync(snap, { recursive: true });

  const leads = [1, 2, 3].map((i) => JSON.stringify({ id: 'LD-self-' + i, receivedAt: new Date().toISOString(), email: 'a' + i + '@x.cn' })).join('\n') + '\n';
  fs.writeFileSync(path.join(snap, 'leads.jsonl'), leads);
  fs.writeFileSync(path.join(snap, 'settings.json'), JSON.stringify({ ai: {} }));
  fs.writeFileSync(path.join(snap, 'snapshot.json'), JSON.stringify({ schema: 1, complete: true, files: ['leads.jsonl', 'settings.json'] }));

  /* 半份快照：名字也以 snap- 开头，但没有完成标记；同步必须当它不存在 */
  const partial = path.join(dataDir, 'backup', 'snap-2026-01-01T00-01.partial');
  fs.mkdirSync(partial, { recursive: true });
  fs.writeFileSync(path.join(partial, 'leads.jsonl'), '{"id":"HALF"}\n');

  /* 归档一份，验证它也会被镜像并纳入校验 */
  const archDir = path.join(dataDir, 'archive');
  fs.mkdirSync(archDir, { recursive: true });
  fs.writeFileSync(path.join(archDir, 'leads-2026-01-01T00-00-00.jsonl'),
    JSON.stringify({ id: 'LD-arch-1', receivedAt: '2026-01-01T00:00:00.000Z' }) + '\n');

  log('SELF-TEST → ' + base);
  const r1 = sync({ srcDir: path.join(dataDir, 'backup'), target, all: true, quiet: true });
  if (r1.copied !== 1 || r1.failures.length) { log('❌ 同步阶段失败：' + JSON.stringify(r1)); return false; }
  log('  ✓ 同步 1 份快照并通过哈希校验');
  if (!fs.existsSync(path.join(target, 'archive', 'leads-2026-01-01T00-00-00.jsonl'))) {
    log('❌ 归档没有被镜像到异地'); return false;
  }
  log('  ✓ 归档文件已镜像到异地');

  const r2 = verifyAll({ target });
  if (r2.failures.length || r2.verified !== 1) { log('❌ 校验阶段失败：' + JSON.stringify(r2)); return false; }
  log('  ✓ 复算哈希校验通过');

  /* 故意破坏副本，确认校验能抓到 */
  fs.appendFileSync(path.join(target, 'snap-2026-01-01T00-00', 'leads.jsonl'), '{"id":"tampered"}\n');
  const r3 = verifyAll({ target });
  if (!r3.failures.length) { log('❌ 篡改后仍然通过校验 —— 校验逻辑无效'); return false; }
  log('  ✓ 篡改能被检出：' + r3.failures[0].slice(0, 40));

  /* 归档被篡改同样要被抓到（归档是历史线索的唯一副本，最容易"看起来在、其实坏了"） */
  fs.appendFileSync(path.join(target, 'archive', 'leads-2026-01-01T00-00-00.jsonl'), '{"id":"tampered"}\n');
  const r4 = verifyAll({ target });
  if (!r4.failures.some((f) => f.startsWith('archive'))) { log('❌ 归档篡改没有被检出'); return false; }
  log('  ✓ 归档篡改能被检出');

  fs.rmSync(base, { recursive: true, force: true });
  return true;
}

/* ── 主流程 ── */
if (SELF_TEST) {
  const ok = selfTest();
  log('—'.repeat(44));
  log(ok ? '✅ 自测通过' : '❌ 自测失败');
  process.exit(ok ? 0 : 1);
}

if (!OFFSITE) {
  console.error('未设置 OFFSITE_DIR。示例：');
  console.error('  OFFSITE_DIR=/mnt/nas/summonmecha node _tools/offsite-backup.mjs');
  console.error('  OFFSITE_DIR="D:\\\\Backup\\\\summonmecha" node _tools/offsite-backup.mjs');
  console.error('  node _tools/offsite-backup.mjs --self-test     # 先验证工具本身');
  process.exit(2);
}

log('OFFSITE-BACKUP → ' + OFFSITE);
log('源：' + SRC_SNAPS);

const result = VERIFY_ONLY
  ? verifyAll({ target: OFFSITE })
  : sync({ srcDir: SRC_SNAPS, target: OFFSITE, all: ALL, quiet: false });

log('—'.repeat(44));
if (result.failures.length) {
  console.error('❌ ' + result.failures.length + ' 处失败：');
  result.failures.forEach((f) => console.error('   · ' + f));
  process.exit(1);
}
log(VERIFY_ONLY
  ? '✅ 已校验 ' + result.verified + ' 份异地副本，全部完好'
  : '✅ 同步 ' + result.copied + ' 份快照 + ' + (result.archCopied || 0) + ' 份新归档，校验全部通过（源端共 ' + result.snaps + ' 份快照 / ' + (result.archives || 0) + ' 份归档）');
process.exit(0);
