'use strict';

// 只折叠已封存的合成快照，不打开官网数据目录或初始化在线存储。
const { createHash } = require('node:crypto');
const { projectFingerprint, SUBMISSION_ID_RE, validateProjectPayload } = require('./advisor/project');
const { STAGES, CLOSE_REASONS } = require('./project-followup');
const digest = value => createHash('sha256').update(value).digest('hex');
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const stamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const validId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(id);
const statuses = ['new', 'contacted', 'won', 'closed'];
const immutable = new Set(['id', 'receivedAt', '_op', 'project', 'recordType', 'submissionId', 'projectFingerprint']);
const own = value => value && typeof value === 'object' && !Array.isArray(value);
function safe(value) {
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, nested]) => !['__proto__', 'constructor', 'prototype'].includes(key) && safe(nested));
}
function identity(kind, id) { return digest('website.contact\0' + kind + '\0' + id); }
function check(ok) { if (!ok) throw new Error('INVALID_SYNTHETIC_SNAPSHOT'); }

function timeline(row) {
  const history = [];
  for (const [type, field, allowed] of [['status', 'history', statuses], ['stage', 'projectStageHistory', STAGES]]) {
    const entries = row[field] ?? [];
    check(Array.isArray(entries) && entries.length < 1000);
    let last;
    for (const entry of entries) {
      check(own(entry) && stamp(entry.at) && entry.at >= row.receivedAt && allowed.includes(entry.from) && allowed.includes(entry.to)
        && (!last || (last.to === entry.from && last.at <= entry.at)) && CLOSE_REASONS.includes(entry.closeReason || ''));
      history.push({ type, at: entry.at, from: entry.from, to: entry.to, reason: entry.closeReason || null });
      last = entry;
    }
    if (last) check(last.to === (type === 'stage' ? row.projectStage : row.status));
  }
  return history.sort((a, b) => a.at.localeCompare(b.at));
}

function contents(row, owner, kind) {
  check(stamp(row.receivedAt) && statuses.includes(row.status) && ['zh', 'en', 'ja'].includes(row.lang)
    && [row.firstFollowUpAt, row.firstQuotedAt, row.lastAt, row.lastMergedAt].every(x => !x || (stamp(x) && x >= row.receivedAt))
    && ['name', 'email'].every(k => typeof row[k] === 'string' && row[k].length > 0)
    && typeof row.spam === 'boolean' && (!row.dupCount || Number.isSafeInteger(row.dupCount) && row.dupCount >= 0)
    && typeof owner.consent_rev === 'string' && /^[\w.-]{1,80}$/.test(owner.consent_rev));
  if (kind === 'project') {
    const checkProject = validateProjectPayload({ kind: 'client', project: row.project, submissionId: row.submissionId });
    check(checkProject.isProject && !checkProject.error && projectFingerprint(row) === row.projectFingerprint
      && STAGES.includes(row.projectStage || '') && CLOSE_REASONS.includes(row.closeReason || ''));
  }
  return { contact: { name: row.name, email: row.email, company: row.company || '', phone: row.phone || '' },
    message: row.message || '', status: row.status, stage: kind === 'project' ? row.projectStage || 'needs_info' : null,
    note: row.note || '', reason: row.closeReason || null, history: timeline(row),
    locale: row.lang, source: row.source || 'contact', received_at: row.receivedAt, first_followed_at: row.firstFollowUpAt || null,
    first_quoted_at: row.firstQuotedAt || null, last_merged_at: row.lastAt || row.lastMergedAt || null, dup_count: row.dupCount || 0,
    consent_rev: owner.consent_rev, area_ref: owner.area_ref || null, flow: owner.flow || null, spam: row.spam,
    project: row.project || null, project_fingerprint: row.projectFingerprint || null, partner_role: row.partnerRole || null };
}

function project(input) {
  check(own(input) && input.synthetic === true && input.source === 'website.contact' && ['CN', 'INTL'].includes(input.region)
    && /^[a-z][a-z0-9-]{1,31}$/.test(input.market) && ['client', 'partner', 'project'].includes(input.kind)
    && Number.isSafeInteger(input.start_mark) && input.start_mark >= 0 && Number.isSafeInteger(input.end_mark)
    && input.end_mark > input.start_mark && Number.isSafeInteger(input.writer_epoch) && input.writer_epoch > 0
    && uuid(input.batch_ref) && uuid(input.approval_ref) && own(input.owners)
    && Array.isArray(input.files) && input.files.length > 0 && input.files.at(-1).name === 'leads.jsonl');
  const index = new Map(), submissions = new Map(), ambiguous = new Set(), files = new Set();
  const reasons = Object.create(null);
  let malformed = 0, folded = 0, seq = 0, elsewhere = 0, unclaimedDeletes = 0;
  const retained = [];
  let previousArchive;
  for (const file of input.files) {
    check(!files.has(file.name) && typeof file.jsonl === 'string' && digest(file.jsonl) === file.sha256);
    if (file.name !== 'leads.jsonl') {
      const m = /^archive\/leads-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d)(?:-(\d+))?\.jsonl$/.exec(file.name);
      check(m && (!previousArchive || previousArchive[1] < m[1]
        || (previousArchive[1] === m[1] && Number(previousArchive[2] || 1) < Number(m[2] || 1))));
      previousArchive = m;
    }
    files.add(file.name);
    for (const line of file.jsonl.split(/\r?\n/)) {
      if (!line.trim()) continue;
      seq++;
      let row;
      try { row = JSON.parse(line); check(own(row) && safe(row) && validId(row.id)); }
      catch { malformed++; continue; }
      const b = index.get(row.id) || { changes: [], rev: 0, deleted: false };
      index.set(row.id, b);
      b.rev = seq;
      if (row.submissionId != null) {
        if (typeof row.submissionId !== 'string' || !SUBMISSION_ID_RE.test(row.submissionId) || (b.submission && b.submission !== row.submissionId)) b.bad = true;
        if (typeof row.submissionId !== 'string') continue;
        b.submission = row.submissionId;
        const prior = submissions.get(b.submission);
        if (prior && prior !== row.id) ambiguous.add(b.submission);
        submissions.set(b.submission, row.id);
      }
      if (row._op === 'delete' || row.erased === true) b.deleted = true;
      else if (row._op === 'merge') {
        if (!own(row.patch) || Object.keys(row.patch).some(k => immutable.has(k))) b.bad = true;
        else {
          b.changes.push(row.patch);
          if (row.patch.erased === true) b.deleted = true;
          folded++;
        }
      } else if (row._op != null) b.bad = true;
      else if (b.original) {
        if (JSON.stringify(row) !== JSON.stringify(b.original)) b.bad = true;
        else folded++;
      } else b.original = row;
    }
  }
  const records = [];
  let quarantine = 0;
  for (const [id, b] of index) {
    const owner = Object.hasOwn(input.owners, id) && input.owners[id];
    const scoped = own(owner) && uuid(owner.proof_ref) && ['CN', 'INTL'].includes(owner.region)
      && /^[a-z][a-z0-9-]{1,31}$/.test(owner.market) && ['client', 'partner', 'project'].includes(owner.kind);
    if (scoped && (owner.region !== input.region || owner.market !== input.market || owner.kind !== input.kind)) {
      elsewhere++; continue;
    }
    const key = identity('lead', id);
    const hold = reason => {
      retained.push({ source_ref_hash: key, reason, deleted: b.deleted });
      reasons[reason] = (reasons[reason] || 0) + 1;
      if (b.deleted) unclaimedDeletes++; else quarantine++;
    };
    if (!scoped) { hold('UNCONFIRMED'); continue; }
    if (b.bad || ambiguous.has(b.submission)) { hold('AMBIGUOUS'); continue; }
    const row = Object.assign({}, b.original, ...b.changes);
    const kind = b.submission || row.project || row.recordType === 'project' ? 'project' : row.kind;
    if ((!b.deleted && !b.original) || (kind && kind !== owner.kind) || (owner.kind === 'project' && !b.submission)) {
      hold('IDENTITY_MISMATCH'); continue;
    }
    try {
      const data = b.deleted ? null : contents(row, owner, owner.kind);
      const raw = JSON.stringify(data);
      records.push({ ref_hash: key, submission_hash: b.submission ? identity('submission', b.submission) : null,
        source_rev: String(b.rev), ownership_ref: owner.proof_ref, deleted: b.deleted, digest: digest(raw), content: raw });
    } catch { hold('INVALID_CONTENT'); }
  }
  const tombstones = records.filter(r => r.deleted).length;
  const manifest = { schema: 1, synthetic: true, source: input.source, region: input.region, market: input.market, kind: input.kind,
    batch_ref: input.batch_ref, approval_ref: input.approval_ref, start_mark: String(input.start_mark), end_mark: String(input.end_mark),
    writer_epoch: input.writer_epoch, source_manifest: digest(JSON.stringify(input.files.map(f => [f.name, f.sha256]))),
    source_count: records.length - tombstones + quarantine, quarantined_count: quarantine, tombstones,
    unclassified_deletes: unclaimedDeletes, malformed, folded, elsewhere, reasons, records };
  return { manifest, retained };
}

module.exports = { project, identity, digest };
