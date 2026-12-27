/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store/lead-format.js
   线索 JSONL 的纯文本语义：折叠 merge/delete、序列化导入记录。
   不碰文件系统、不读 config，任何副作用都留在 store.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const { SUBMISSION_ID_RE, validateProjectPayload, projectFingerprint } = require('../advisor/project');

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
  const lines = items.map(leadLineFromItem);
  const isProject = (row) => row.recordType === 'project' || row.project !== undefined || row.submissionId !== undefined;
  if (!items.some(isProject)) return lines;
  const keys = new Map();
  const ids = new Map();
  for (const row of items) {
    if (row._op === 'merge') {
      if (['id', '_op', 'project', 'recordType', 'submissionId', 'projectFingerprint', '__proto__', 'constructor', 'prototype']
        .some(field => Object.prototype.hasOwnProperty.call(row.patch, field))) throw new Error('合并记录不能修改项目身份');
      continue;
    }
    if (!isProject(row)) continue;
    const key = row.submissionId;
    if (typeof key !== 'string' || !SUBMISSION_ID_RE.test(key)) throw new Error('项目提交键无效');
    if ((keys.has(key) && keys.get(key) !== row.id) || (ids.has(row.id) && ids.get(row.id) !== key)) {
      throw new Error('项目提交键与项目编号冲突');
    }
    keys.set(key, row.id);
    ids.set(row.id, key);
  }
  const { list } = foldText(lines.join('\n'));
  const seen = new Set();
  for (const row of list) {
    if (!isProject(row)) continue;
    const check = validateProjectPayload({ submissionId: row.submissionId, project: row.project, kind: row.kind });
    if (row.recordType !== 'project' || !check.isProject || check.error ||
        row.projectFingerprint !== projectFingerprint({ ...row, project: check.project })) {
      throw new Error('项目记录无效');
    }
    if (seen.has(row.submissionId)) throw new Error('项目提交键重复');
    seen.add(row.submissionId);
  }
  return lines;
}

module.exports = { foldText, leadLineFromItem, leadLinesFromItems };
