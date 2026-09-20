/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store.js
   数据存取：线索 JSONL（追加写 + 管理端改写）、规则/配置 JSON
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.jsonl');

function ensureDir() { fs.mkdirSync(DATA_DIR, { recursive: true }); }

function appendLead(lead) {
  ensureDir();
  fs.appendFileSync(LEADS_FILE, JSON.stringify(lead) + '\n', 'utf8');
}

function readLeads() {
  try {
    return fs.readFileSync(LEADS_FILE, 'utf8').split('\n')
      .filter(function (l) { return l.trim(); })
      .map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } })
      .filter(Boolean);
  } catch (e) { return []; }
}

/* 线索改写：整读 → 修改 → 原子替换（tmp + rename） */
function rewriteLeads(list) {
  ensureDir();
  const tmp = LEADS_FILE + '.tmp';
  fs.writeFileSync(tmp, list.map(function (l) { return JSON.stringify(l); }).join('\n') + (list.length ? '\n' : ''), 'utf8');
  fs.renameSync(tmp, LEADS_FILE);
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

module.exports = { appendLead, readLeads, updateLead, deleteLead, readJson, writeJson, DATA_DIR, appendFileCapped, pruneBackups };
