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

function listSnaps(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^snap-/.test(f) && fs.statSync(path.join(dir, f)).isDirectory()).sort();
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
function verifySnap(dst, expected) {
  const problems = [];
  if (!fs.existsSync(dst)) return ['目标快照目录不存在'];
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

function sync({ srcDir, target, all, quiet }) {
  const snaps = listSnaps(srcDir);
  if (!snaps.length) {
    if (!quiet) log('源端还没有任何快照（' + srcDir + '），先在服务端产生数据再来同步。');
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
  return { copied, verified, failures, snaps: snaps.length };
}

function verifyAll({ target }) {
  const manifest = readManifest(target);
  const names = Object.keys(manifest.snapshots);
  if (!names.length) {
    log('目标端没有 manifest 记录（' + target + '），先跑一次同步。');
    return { failures: ['没有可校验的记录'], verified: 0 };
  }
  const failures = [];
  let verified = 0;
  for (const name of names.sort()) {
    const problems = verifySnap(path.join(target, name), manifest.snapshots[name].files);
    if (problems.length) failures.push(name + '：' + problems.join('；'));
    else { verified++; log('  ✓ ' + name + ' 完好'); }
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

  log('SELF-TEST → ' + base);
  const r1 = sync({ srcDir: path.join(dataDir, 'backup'), target, all: true, quiet: true });
  if (r1.copied !== 1 || r1.failures.length) { log('❌ 同步阶段失败：' + JSON.stringify(r1)); return false; }
  log('  ✓ 同步 1 份快照并通过哈希校验');

  const r2 = verifyAll({ target });
  if (r2.failures.length || r2.verified !== 1) { log('❌ 校验阶段失败：' + JSON.stringify(r2)); return false; }
  log('  ✓ 复算哈希校验通过');

  /* 故意破坏副本，确认校验能抓到 */
  fs.appendFileSync(path.join(target, 'snap-2026-01-01T00-00', 'leads.jsonl'), '{"id":"tampered"}\n');
  const r3 = verifyAll({ target });
  if (!r3.failures.length) { log('❌ 篡改后仍然通过校验 —— 校验逻辑无效'); return false; }
  log('  ✓ 篡改能被检出：' + r3.failures[0].slice(0, 40));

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
  : '✅ 同步 ' + result.copied + ' 份，校验全部通过（源端共 ' + result.snaps + ' 份）');
process.exit(0);
