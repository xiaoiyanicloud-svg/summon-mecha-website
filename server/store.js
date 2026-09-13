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

module.exports = { appendLead, readLeads, updateLead, deleteLead, readJson, writeJson, DATA_DIR };
