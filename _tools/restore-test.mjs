#!/usr/bin/env node
/* restore-test.mjs — 备份恢复演练
   ─────────────────────────────────────────────────────────────
   "有备份"和"能恢复"是两件事。这个脚本只做后者：把快照逐条读一遍，
   验证 JSONL 每一行都能解析、字段齐全、id 不重复、时间序列合理。

   用法：
     node _tools/restore-test.mjs                 # 校验 server/data 的最新快照
     node _tools/restore-test.mjs <目录>           # 校验指定快照目录
     node _tools/restore-test.mjs <leads.jsonl>   # 校验单个线索文件

   通过 exit 0；发现坏行/空文件/重复 id exit 1。
   建议每月跑一次，并把它当成"恢复演练"的最低标准。
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'server', 'data');

function latestSnapshot() {
  const dir = path.join(DATA_DIR, 'backup');
  if (!fs.existsSync(dir)) return null;
  const snaps = fs.readdirSync(dir).filter((f) => /^snap-/.test(f)).sort();
  if (!snaps.length) return null;
  return path.join(dir, snaps[snaps.length - 1]);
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
  throw new Error('没找到任何快照或 leads.jsonl（DATA_DIR=' + DATA_DIR + '）');
}

/* 校验一个 leads.jsonl：逐行解析 + 字段 + 重复 id */
function verifyLeads(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim());
  const problems = [];
  const ids = new Set();
  let dups = 0;
  let minT = Infinity, maxT = -Infinity;
  let noEmail = 0;

  lines.forEach((line, i) => {
    let rec;
    try { rec = JSON.parse(line); }
    catch (e) { problems.push('第 ' + (i + 1) + ' 行不是合法 JSON：' + e.message.slice(0, 60)); return; }
    if (!rec || typeof rec !== 'object') { problems.push('第 ' + (i + 1) + ' 行不是对象'); return; }
    if (!rec.id) problems.push('第 ' + (i + 1) + ' 行缺 id');
    else if (ids.has(rec.id)) dups++;
    else ids.add(rec.id);
    if (!rec.receivedAt) problems.push('第 ' + (i + 1) + ' 行缺 receivedAt');
    else {
      const t = Date.parse(rec.receivedAt);
      if (Number.isNaN(t)) problems.push('第 ' + (i + 1) + ' 行 receivedAt 不可解析');
      else { if (t < minT) minT = t; if (t > maxT) maxT = t; }
    }
    if (!rec.email) noEmail++;
  });

  if (dups) problems.push('重复 id ' + dups + ' 条');
  return { lines: lines.length, problems, ids: ids.size, noEmail, minT, maxT, bytes: Buffer.byteLength(raw) };
}

function verifyJson(file, requiredAny) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ok = requiredAny.some((k) => j && j[k] !== undefined);
    return ok ? null : '结构不符合预期（缺少 ' + requiredAny.join(' / ') + '）';
  } catch (e) { return '不是合法 JSON：' + e.message.slice(0, 60); }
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

if (!fs.existsSync(leadsFile)) {
  failures.push('缺少 leads.jsonl');
} else {
  const r = verifyLeads(leadsFile);
  console.log('线索：' + r.lines + ' 条，' + r.ids + ' 个唯一 id，' + (r.bytes / 1024).toFixed(1) + 'KB');
  if (r.lines === 0) failures.push('线索文件为空（0 条）');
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
    ['settings.json', ['ai', 'site']],
    ['rules.json', ['rules']],
    ['solutions.json', ['solutions']],
    ['admin.json', ['salt', 'hash', 'passwordHash']],
  ];
  for (const [name, keys] of checks) {
    const f = path.join(target, name);
    if (!fs.existsSync(f)) { console.log('可选文件缺失：' + name); continue; }
    const err = verifyJson(f, keys);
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
