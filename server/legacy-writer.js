'use strict';

const path = require('node:path');
const config = require('./config');
const control = require('./legacy-control');
const { requireSafe, digest, hex } = control;
const refused = () => ({ status: 409, body: { error: 'intake paused', code: 'WRITER_PAUSED' } });

function route(state, kind) {
  return [...state.writers.values()].find(r => r.kind === kind && r.old_entry);
}

function inquiry(kind) {
  const state = control.current();
  const entry = route(state, kind);
  return { revision: state.digest, kind, open: !entry || entry.writer === 'website',
    epoch: entry?.writer_epoch || null, partition: entry ? entry.market + '.' + kind : null };
}

function owner(state, id) {
  const key = state.owners.get(digest('website.contact\0lead\0' + id));
  return key ? state.writers.get(key) : null;
}

function guardNew(lead, lease) {
  const state = control.current();
  requireSafe(!state.items.has('leads'));
  if (!state.writers.size && !lease) return;
  const kind = lead.recordType === 'project' || lead.project ? 'project' : lead.kind;
  const entry = route(state, kind);
  requireSafe(lease?.kind === kind && lease.open === true && lease.revision === state.digest && !owner(state, lead.id)
    && (!entry || (entry.writer === 'website' && entry.writer_epoch === lease.epoch)));
}

function mayChange(state, id, lease, row) {
  if (state.items.has('leads')) return false;
  if (lease && (state.digest !== lease.revision || !lease.open)) return false;
  if (!state.writers.size) return true;
  const entry = owner(state, id);
  if (entry) return entry.writer === 'website' && (!lease || lease.partition === entry.market + '.' + entry.kind);
  if (!row) return false;
  const kind = row.recordType === 'project' || row.project ? 'project' : row.kind;
  const source = route(state, kind);
  return !!kind && (!source || source.writer === 'website') && (!lease || lease.kind === kind);
}

function guardChange(id, list, lease, patch) {
  const state = control.current();
  if (state.writers.size && patch) {
    requireSafe(!['id', '_op', 'recordType', 'kind', 'submissionId', 'project', 'projectFingerprint', 'erased']
      .some(k => Object.hasOwn(patch, k)));
  }
  requireSafe(mayChange(state, id, lease, state.writers.size ? list().find(x => x.id === id) : null));
}

function writable(lease, row) {
  return lease.open && (!row || mayChange(control.current(), row.id, lease, row));
}

function restricted() {
  return control.current().writers.size > 0;
}

function exclusive() {
  const state = control.current();
  requireSafe(!state.writers.size && !state.items.size);
}

// 只由网关附加，不接受客户端提供的版本或密钥。暂停时也允许原端核对既有幂等回执。
function headers(target, code, req, body) {
  if (req.method !== 'POST' || req.url.split('?')[0] !== '/pc-api/v1/' + code + '/inquiries') return {};
  const state = control.current();
  if (!state.writers.size) return {};
  const data = JSON.parse(body.toString('utf8'));
  const key = code + '.' + data.kind;
  const entry = state.writers.get(key);
  if (!entry) return {};
  const version = { 'X-PC-Writer-Epoch': String(entry.writer_epoch) };
  if (entry.writer !== 'regional') return version;
  const secrets = JSON.parse(control.bytes(path.join(config.DATA_DIR, '.legacy-gateway.json'), 65536));
  const grant = secrets[key];
  requireSafe(grant && grant.region === entry.region && grant.host === target.host
    && grant.origin === target.url.origin && target.url.hostname === '127.0.0.1'
    && grant.writer_epoch === entry.writer_epoch && hex(grant.key) && digest(grant.key) === entry.gateway_digest);
  return { ...version, 'X-PC-Writer-Grant': grant.key };
}

function permissions() {
  const state = control.current();
  return row => mayChange(state, row.id, null, row);
}

module.exports = { permissions, inquiry, writable, refused, guardNew, guardChange, exclusive, restricted, headers };
