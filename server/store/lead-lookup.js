/* 热线索查找。由存储门面提供折叠后的列表与文件路径，避免反向依赖。 */
'use strict';

const fs = require('fs');
const path = require('path');

function collect(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const records = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (!row || typeof row.id !== 'string') continue;
    if (row._op === 'delete' || (!row._op && typeof row.submissionId === 'string')) records.push(row);
  }
  return records;
}

function createLeadLookup(leadsList, leadsFile, leadFileSig, archiveDir, listArchives) {
  /* 24 小时内同邮箱的最近一条；传入 match 时仅匹配安全重复并排除项目记录。 */
  function findRecentByEmail(emailLc, withinMs, match) {
    const list = leadsList();
    const now = Date.now();
    for (let i = list.length - 1; i >= 0; i--) {
      const l = list[i], t = Date.parse(l && l.receivedAt);
      if (Number.isFinite(t) && now - t >= withinMs) break;
      if (!l || typeof l.email !== 'string' || l.email.toLowerCase() !== emailLc) continue;
      if (!match) { if (!l.spam) return l; continue; }
      if (l.recordType !== 'project' && !l.project && !l.submissionId &&
          Boolean(l.spam) === Boolean(match.spam) && typeof l.source === 'string' && l.source &&
          l.source === match.source && (l.kind === 'partner' ? 'partner' : 'client') === match.kind &&
          l.lang === match.lang && (l.message || '') === match.message) return l;
    }
    return null;
  }

  let index = null;
  let archived = [];
  function invalidateArchives() { index = null; }

  function rebuild(signature) {
    const state = { signature, projects: new Map(), keys: new Map(), deleted: new Set() };
    const previous = new Map(archived.map(entry => [entry.name, entry]));
    archived = listArchives().map(entry => {
      const hit = previous.get(entry.name);
      if (hit && hit.bytes === entry.bytes && hit.mtimeMs === entry.mtimeMs) return hit;
      return { ...entry, rows: collect(path.join(archiveDir, entry.name)) };
    });
    for (const { rows } of archived) {
      for (const row of rows) apply(state, row);
    }
    for (const row of collect(leadsFile)) apply(state, row);
    index = state;
    return state;
  }

  function apply(state, row) {
    if (row._op === 'delete') {
      state.deleted.add(row.id);
      if (row.submissionId) state.keys.set(row.submissionId, row.id);
    } else if (row.submissionId) {
      state.keys.set(row.submissionId, row.id);
      state.projects.set(row.id, row);
    }
  }

  function current() {
    const signature = leadFileSig();
    return index && index.signature === signature ? index : rebuild(signature);
  }

  function findLeadBySubmissionId(submissionId) {
    if (typeof submissionId !== 'string' || !submissionId) return null;
    const state = current();
    const id = state.keys.get(submissionId);
    if (!id) return null;
    if (state.deleted.has(id)) return { state: 'deleted', id };
    return { state: 'active', lead: state.projects.get(id) };
  }

  function afterAppend(row, previousSignature) {
    if (!index || index.signature !== previousSignature) return;
    apply(index, row);
    index.signature = leadFileSig();
  }

  function compactTombstones() {
    const rows = collect(leadsFile);
    const keys = new Map(rows.filter(r => !r._op && r.submissionId).map(r => [r.id, r.submissionId]));
    return rows.filter(r => r._op === 'delete' && (r.submissionId || keys.has(r.id)))
      .map(r => ({ _op: 'delete', id: r.id, submissionId: r.submissionId || keys.get(r.id) }));
  }

  function deletedProjects() {
    const state = current();
    const rows = [];
    for (const [submissionId, id] of state.keys) {
      if (state.deleted.has(id)) rows.push({ _op: 'delete', id, submissionId });
    }
    return rows;
  }

  return { findRecentByEmail, findLeadBySubmissionId, invalidateArchives, afterAppend, compactTombstones, deletedProjects };
}

module.exports = { createLeadLookup };
