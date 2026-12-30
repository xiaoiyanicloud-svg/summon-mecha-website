'use strict';

// 离线维护登记。单实例锁只保护本机，跨进程撤权和排空必须另有审批证据。
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const config = require('./config');
const base = config.DATA_DIR;
const root = path.join(base, '.legacy-controls');
const head = path.join(base, '.legacy-controlled');
const digest = raw => createHash('sha256').update(raw).digest('hex');
const hex = v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const edges = { website: ['paused'], paused: ['regional', 'website'], regional: ['held'], held: ['regional', 'website'] };
const fileName = n => String(n).padStart(8, '0') + '.json';
let seen = null;
let active = null;
function bind(lock) {
  requireSafe(!active && require('./instance').owns(lock));
  active = { lock, digest: current().digest };
}

function requireSafe(ok) {
  if (!ok) {
    const e = new Error('legacy control unavailable');
    e.code = 'LEGACY_WRITER_PAUSED';
    throw e;
  }
}

function exists(file) {
  try { fs.lstatSync(file); return true; }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}

function bytes(file, max = 1048576) {
  const stat = fs.lstatSync(file);
  requireSafe(stat.isFile() && stat.nlink === 1 && stat.size <= max && fs.realpathSync(file) === file);
  return fs.readFileSync(file);
}

function isolation() {
  requireSafe(!exists(path.join(base, '.legacy-recovery')));
  const rel = path.relative(fs.realpathSync(os.tmpdir()), base);
  requireSafe(config.NODE_ENV === 'test' && rel && !path.isAbsolute(rel) && !rel.startsWith('..')
    && fs.realpathSync(base) === base && !config.OFFSITE_DIR);
  const pin = JSON.parse(bytes(path.join(base, '.synthetic-website.json'), 2048));
  requireSafe(pin.synthetic === true && pin.data_dir === base && uuid(pin.instance_ref));
  return pin.instance_ref;
}

function writer(state, input, commandDigest) {
  const r = input.partition;
  requireSafe(r && typeof r.market === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(r.market) && r.market !== 'markets'
    && ['CN', 'INTL'].includes(r.region) && ['client', 'project', 'partner'].includes(r.kind)
    && input.all_processes_fenced === true && input.requests_drained === true && input.mismatches === 0
    && uuid(r.batch_ref) && hex(r.manifest_digest) && typeof r.watermark === 'string' && /^[1-9]\d{0,15}$/.test(r.watermark));
  const key = r.market + '.' + r.kind;
  const prev = state.writers.get(key);
  requireSafe((!prev || prev.region === r.region) && r.writer_epoch === (prev?.writer_epoch || 1) + 1
    && edges[prev?.writer || 'website'].includes(r.writer) && (!prev || BigInt(r.watermark) >= BigInt(prev.watermark)));
  // 旧表单没有市场信息。只允许一个明确登记的旧入口，其余市场须凭各自 ID 清单移交。
  requireSafe(typeof r.old_entry === 'boolean' && (!prev || prev.old_entry === r.old_entry));
  for (const other of state.writers.values()) {
    requireSafe(other.market !== r.market || other.region === r.region);
    requireSafe(!r.old_entry || !other.old_entry || other.kind !== r.kind || other.market === r.market);
  }
  if (r.writer === 'regional' || r.writer === 'website') {
    const receipt = r.receipt;
    requireSafe(receipt && uuid(receipt.ref) && hex(receipt.approval_digest) && receipt.writer_epoch === r.writer_epoch
      && receipt.writer === r.writer && receipt.batch_ref === r.batch_ref && receipt.source_digest === prev.command_digest
      && hex(receipt.delta_digest) && Number.isSafeInteger(receipt.delta_count) && receipt.delta_count >= 0
      && receipt.gateway_digest === (r.gateway_digest || null) && digest(JSON.stringify(receipt)) === r.receipt_digest);
    if (prev.writer === 'held' && r.writer === 'website') {
      requireSafe(hex(r.reverse_receipt) && uuid(r.reverse_evidence_ref)
        && r.reverse_receipt === digest(JSON.stringify([key, prev.writer_epoch, r.watermark, receipt.delta_count,
          receipt.delta_digest, r.reverse_evidence_ref])));
    }
  }
  if (r.writer === 'regional') {
    requireSafe(hex(r.gateway_digest) && hex(r.receipt_digest) && r.source_digest === prev.command_digest
      && (prev.writer !== 'paused' || (prev.batch_ref !== r.batch_ref && BigInt(r.watermark) > BigInt(prev.watermark))));
  } else if (r.writer === 'website') {
    requireSafe(hex(r.receipt_digest) && (prev.writer !== 'held' || hex(r.reverse_receipt)));
  }
  requireSafe(Array.isArray(r.lead_hashes) && new Set(r.lead_hashes).size === r.lead_hashes.length);
  for (const id of r.lead_hashes) {
    requireSafe(hex(id) && (!state.owners.has(id) || state.owners.get(id) === key));
    state.owners.set(id, key);
  }
  state.writers.set(key, { ...r, command_digest: commandDigest });
}

function apply(state, raw, fresh) {
  const item = JSON.parse(raw);
  requireSafe(item && item.synthetic === true && item.instance_ref === state.instance
    && item.revision === state.version + 1 && item.previous === state.digest
    && [item.approval_ref, item.operator_ref, item.reviewer_ref, item.evidence_ref].every(uuid)
    && !state.approvals.has(item.approval_ref) && item.operator_ref !== item.reviewer_ref
    && typeof item.expires_at === 'string' && Number.isFinite(Date.parse(item.expires_at))
    && (!fresh || Date.parse(item.expires_at) > Date.now()));
  const next = digest(raw);
  if (item.operation === 'retire') {
    require('./legacy-retirement').register(state, item, fresh);
  } else {
    requireSafe(item.operation === 'writer' && (!state.items.has('leads') || ['held', 'regional'].includes(item.partition?.writer)));
    writer(state, item, next);
  }
  state.approvals.add(item.approval_ref);
  state.version++;
  state.digest = next;
}

function current() {
  const state = { writers: new Map(), owners: new Map(), approvals: new Set(), items: new Map(), version: 0, digest: digest('') };
  if (active) requireSafe(require('./instance').owns(active.lock));
  const marked = exists(head);
  if (!marked && !exists(root)) { requireSafe(!seen); return state; }
  state.instance = isolation();
  requireSafe(marked && bytes(head, 64).toString() === state.instance
    && fs.lstatSync(root).isDirectory() && fs.realpathSync(root) === root);
  const files = fs.readdirSync(root).sort();
  requireSafe(files.length > 0 && files.length <= 1024);
  for (const name of files) {
    requireSafe(name === fileName(state.version + 1));
    apply(state, bytes(path.join(root, name)), false);
    if (seen && state.version === seen.version) requireSafe(seen.digest === state.digest);
  }
  requireSafe(!seen || state.version >= seen.version);
  if (active) requireSafe(active.digest === state.digest);
  seen = { version: state.version, digest: state.digest };
  return state;
}

function append(file, data) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

// 调用者必须在官网停服、全量排空并取得独占维护锁之后操作。
function register(file, expected, lock) {
  const instance = isolation();
  requireSafe(lock?.path === path.join(base, '.instance.lock') && typeof lock.token === 'string'
    && JSON.parse(bytes(lock.path, 2048)).token === lock.token);
  for (const name of ['import-journal.json', 'restore-journal.json', 'import-journal.json.bad', 'restore-journal.json.bad']) {
    requireSafe(!exists(path.join(base, name)));
  }
  const raw = bytes(file);
  requireSafe(hex(expected) && digest(raw) === expected);
  const state = current();
  state.instance = instance;
  requireSafe(state.version < 1024);
  apply(state, raw, true);
  if (state.version === 1) {
    append(head, state.instance);
    fs.mkdirSync(root, { mode: 0o700 });
  }
  append(path.join(root, fileName(state.version)), raw);
  const after = current();
  requireSafe(after.digest === expected && after.version === state.version);
  return { revision: state.version, digest: state.digest };
}

module.exports = { bind, current, register, isolation, hex, uuid, digest, requireSafe, exists, bytes };
