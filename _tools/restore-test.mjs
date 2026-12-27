#!/usr/bin/env node
/* restore-test.mjs — 备份恢复演练
   ─────────────────────────────────────────────────────────────
   "有备份"和"能恢复"是两件事。这个脚本只做后者：把快照/JSONL 按**当前存储语义**
   读一遍 —— 记录、`_op:'merge'` 合并补丁、`_op:'delete'` 墓碑都算合法；
   折叠后校验记录字段、id 唯一、时间可解析。旧版把补丁和墓碑当成"缺 receivedAt"，
   正常备份会被判坏。

   用法：
     node _tools/restore-test.mjs                 # 校验 server/data 的最新完整快照
     node _tools/restore-test.mjs <目录>           # 校验指定快照目录
     node _tools/restore-test.mjs <leads.jsonl>   # 校验单个线索文件
     node _tools/restore-test.mjs --self-test     # 临时 fixture：2 记录 + merge + delete

   通过 exit 0；发现坏行/空文件/重复 id/半份快照 exit 1。
   建议每月跑一次，并把它当成"恢复演练"的最低标准。
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'server', 'data');
const require = createRequire(import.meta.url);
const store = require('../server/store');
const products = require('../server/products');

function snapshotComplete(dir) {
  const marker = path.join(dir, 'snapshot.json');
  if (!fs.existsSync(marker)) return true;   // 旧快照没有完成标记，按历史格式接受
  try {
    const j = JSON.parse(fs.readFileSync(marker, 'utf8'));
    return !!j && j.complete === true;
  } catch (e) { return false; }
}

function latestSnapshot() {
  const dir = path.join(DATA_DIR, 'backup');
  if (!fs.existsSync(dir)) return null;
  const snaps = fs.readdirSync(dir)
    .filter((f) => /^snap-/.test(f) && !f.endsWith('.partial') && fs.statSync(path.join(dir, f)).isDirectory())
    .sort();
  for (let i = snaps.length - 1; i >= 0; i--) {
    const full = path.join(dir, snaps[i]);
    if (snapshotComplete(full)) return full;
  }
  return null;
}

function resolveTarget(argv) {
  const arg = argv[2];
  if (arg) {
    const p = path.resolve(arg);
    if (!fs.existsSync(p)) throw new Error('路径不存在：' + p);
    return p;
  }
  const snap = latestSnapshot();
  if (snap) return snap;
  const leads = path.join(DATA_DIR, 'leads.jsonl');
  if (fs.existsSync(leads)) return leads;
  throw new Error('没找到任何完整快照或 leads.jsonl（DATA_DIR=' + DATA_DIR + '）');
}

/* 校验一个 leads.jsonl：按 foldText 语义折叠 merge/delete，再查折叠后的记录。 */
function verifyLeads(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim());
  const problems = [];
  const ids = new Set();
  let dups = 0;
  let noEmail = 0;
  let merges = 0;
  let deletes = 0;
  let minT = Infinity, maxT = -Infinity;

  lines.forEach((line, i) => {
    let rec;
    try { rec = JSON.parse(line); }
    catch (e) { problems.push('第 ' + (i + 1) + ' 行不是合法 JSON：' + e.message.slice(0, 60)); return; }
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
      problems.push('第 ' + (i + 1) + ' 行不是对象');
      return;
    }
    if (rec._op === 'merge') {
      merges++;
      if (typeof rec.id !== 'string' || !rec.id) problems.push('第 ' + (i + 1) + ' 行 merge 缺 id');
      if (!rec.patch || typeof rec.patch !== 'object' || Array.isArray(rec.patch)) {
        problems.push('第 ' + (i + 1) + ' 行 merge 缺 patch 对象');
      }
    } else if (rec._op === 'delete') {
      deletes++;
      if (typeof rec.id !== 'string' || !rec.id) problems.push('第 ' + (i + 1) + ' 行 delete 缺 id');
    } else if (rec._op) {
      problems.push('第 ' + (i + 1) + ' 行未知 _op：' + String(rec._op).slice(0, 30));
    }
  });

  const folded = store.foldText(raw);
  if (folded.torn) {
    problems.push('折叠时发现 ' + folded.torn + ' 行无法解析');
  }
  folded.list.forEach((rec, i) => {
    if (!rec || typeof rec !== 'object') { problems.push('折叠后第 ' + (i + 1) + ' 条不是对象'); return; }
    if (!rec.id) problems.push('折叠后第 ' + (i + 1) + ' 条缺 id');
    else if (ids.has(rec.id)) dups++;
    else ids.add(rec.id);
    if (!rec.receivedAt) problems.push('折叠后第 ' + (i + 1) + ' 条缺 receivedAt');
    else {
      const t = Date.parse(rec.receivedAt);
      if (Number.isNaN(t)) problems.push('折叠后第 ' + (i + 1) + ' 条 receivedAt 不可解析');
      else { if (t < minT) minT = t; if (t > maxT) maxT = t; }
    }
    if (!rec.email) noEmail++;
  });

  if (dups) problems.push('重复 id ' + dups + ' 条');
  return {
    lines: lines.length, records: folded.list.length, merges, deletes,
    problems, ids: ids.size, noEmail, minT, maxT, bytes: Buffer.byteLength(raw),
  };
}

function verifyJson(file, requiredAny) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ok = requiredAny.some((k) => j && j[k] !== undefined);
    return ok ? null : '结构不符合预期（缺少 ' + requiredAny.join(' / ') + '）';
  } catch (e) { return '不是合法 JSON：' + e.message.slice(0, 60); }
}

function verifyObject(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return j && typeof j === 'object' && !Array.isArray(j) ? null : '必须是 JSON 对象';
  } catch (e) { return '不是合法 JSON：' + e.message.slice(0, 60); }
}

function verifyArrayOrNull(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return j === null || Array.isArray(j) ? null : '必须是数组或 null';
  } catch (e) { return '不是合法 JSON：' + e.message.slice(0, 60); }
}

function verifyProducts(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const bad = products.validateProducts(j);
    if (bad) return bad;
    return j === null ? '必须是 { products: [...] }' : null;
  } catch (e) { return '不是合法 JSON：' + e.message.slice(0, 60); }
}

/* ── 自测：正常快照含 merge/delete 时必须通过 ── */
function selfTest() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-restore-test-'));
  const snap = path.join(base, 'snap-self');
  fs.mkdirSync(snap, { recursive: true });
  fs.writeFileSync(path.join(snap, 'leads.jsonl'), [
    JSON.stringify({ id: 'LD-1', receivedAt: '2026-01-01T00:00:00.000Z', email: 'a@x.cn', status: 'new' }),
    JSON.stringify({ id: 'LD-2', receivedAt: '2026-01-02T00:00:00.000Z', email: 'b@x.cn', status: 'new' }),
    JSON.stringify({ _op: 'merge', id: 'LD-1', patch: { status: 'won' } }),
    JSON.stringify({ _op: 'delete', id: 'LD-2' }),
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(snap, 'settings.json'), JSON.stringify({ ai: {} }));
  fs.writeFileSync(path.join(snap, 'rules.json'), JSON.stringify([]));
  fs.writeFileSync(path.join(snap, 'solutions.json'), JSON.stringify([]));
  fs.writeFileSync(path.join(snap, 'products.json'), JSON.stringify({ products: [] }));
  fs.writeFileSync(path.join(snap, 'products-bad.json'), JSON.stringify({ products: [null] }));
  fs.writeFileSync(path.join(snap, 'snapshot.json'), JSON.stringify({ schema: 1, complete: true, files: ['leads.jsonl'] }));

  const r = verifyLeads(path.join(snap, 'leads.jsonl'));
  const badProducts = verifyProducts(path.join(snap, 'products-bad.json'));
  const ok = snapshotComplete(snap) && r.problems.length === 0 && r.records === 1 && r.merges === 1 && r.deletes === 1 && badProducts !== null;
  fs.rmSync(base, { recursive: true, force: true });
  if (!ok) {
    console.log('❌ 自测失败：' + JSON.stringify({ records: r.records, merges: r.merges, deletes: r.deletes, problems: r.problems, badProducts: badProducts }));
    return false;
  }
  console.log('✅ 恢复自测通过：2 条记录 + merge + delete 折叠为 1 条，不再把补丁/墓碑判成坏行；坏商品条目被拒');
  return true;
}

if (process.argv.includes('--self-test')) {
  process.exit(selfTest() ? 0 : 1);
}

/* ── 主流程 ── */
let target;
try { target = resolveTarget(process.argv); }
catch (e) { console.error('❌ ' + e.message); process.exit(1); }

const stat = fs.statSync(target);
const isDir = stat.isDirectory();
console.log('RESTORE-TEST → ' + target);
console.log('类型：' + (isDir ? '快照目录' : '单文件') + '，' + (stat.size / 1024).toFixed(1) + 'KB');

const failures = [];
const leadsFile = isDir ? path.join(target, 'leads.jsonl') : target;

if (isDir) {
  const marker = path.join(target, 'snapshot.json');
  if (fs.existsSync(marker)) {
    if (snapshotComplete(target)) console.log('完成标记：snapshot.json complete=true');
    else failures.push('snapshot.json 存在但 complete 不是 true（可能是半份快照）');
  } else {
    console.log('完成标记：缺失（旧快照格式，按历史快照接受）');
  }
}

if (!fs.existsSync(leadsFile)) {
  failures.push('缺少 leads.jsonl');
} else {
  const r = verifyLeads(leadsFile);
  console.log('线索：原始 ' + r.lines + ' 行 → 折叠后 ' + r.records + ' 条（merge ' + r.merges + ' / delete ' + r.deletes + '），' + r.ids + ' 个唯一 id，' + (r.bytes / 1024).toFixed(1) + 'KB');
  if (r.lines === 0) failures.push('线索文件为空（0 行）');
  if (r.minT !== Infinity) {
    console.log('时间范围：' + new Date(r.minT).toISOString() + ' → ' + new Date(r.maxT).toISOString());
  }
  if (r.noEmail) console.log('提示：' + r.noEmail + ' 条缺少 email（历史脏数据，不视为失败）');
  if (r.problems.length) {
    r.problems.slice(0, 10).forEach((p) => failures.push(p));
    if (r.problems.length > 10) failures.push('…… 另有 ' + (r.problems.length - 10) + ' 处问题');
  }
}

if (isDir) {
  const checks = [
    ['settings.json', verifyObject],
    ['rules.json', verifyArrayOrNull],
    ['solutions.json', verifyArrayOrNull],
    ['products.json', verifyProducts],
    ['advisor-knowledge.json', (file) => {
      try { return require('../server/advisor/knowledge').backupError(JSON.parse(fs.readFileSync(file, 'utf8'))); }
      catch (error) { return error.message; }
    }],
    ['admin.json', (f) => verifyJson(f, ['salt', 'hash', 'passwordHash'])],
  ];
  for (const [name, verify] of checks) {
    const f = path.join(target, name);
    if (!fs.existsSync(f)) { console.log('可选文件缺失：' + name); continue; }
    const err = verify(f);
    if (err) failures.push(name + '：' + err);
    else console.log('配置可读：' + name);
  }
}

console.log('—'.repeat(44));
if (failures.length) {
  console.log('❌ ' + failures.length + ' 处问题：');
  failures.forEach((f) => console.log('   · ' + f));
  process.exit(1);
}
console.log('✅ 备份可完整解析，可用于恢复');
process.exit(0);
