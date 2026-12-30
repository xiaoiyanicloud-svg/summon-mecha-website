'use strict';

const { timingSafeEqual } = require('node:crypto');
const path = require('node:path');
const config = require('./config');
const ops = require('./legacy-operations');
const control = require('./legacy-control');
const { uuid, hex, digest, requireSafe } = control;

const destinations = {
  leads: 'U04', leadExport: 'U04', privacy: 'U04', reporting: 'U07', conversion: 'U07',
  products: 'U03', model: 'U04', knowledge: 'U04', rules: 'U04', notify: 'U04',
  snapshotExport: 'U07', snapshotImport: 'U07',
};

function stamp(v) {
  return typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)
    && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v.replace('Z', '.000Z');
}

function register(state, cmd, fresh) {
  const item = cmd.item;
  requireSafe(item && ops.groups.includes(item.group) && item.destination === destinations[item.group]
    && item.scope === 'complete_source' && cmd.mismatches === 0 && cmd.requests_drained === true
    && cmd.all_processes_fenced === true && item.replacement_accepted === true && item.recovery_rehearsed === true
    && [item.archive_ref, item.reconciliation_ref, item.recovery_ref, item.recovery_owner, item.subject_ref,
      item.backup_ref, item.audit_ref].every(uuid)
    && hex(item.archive_digest) && hex(item.grant_digest) && stamp(item.retention_until)
    && stamp(item.grant_until) && item.grant_until <= item.retention_until
    && (!fresh || Date.parse(item.grant_until) > Date.now()));
  const previous = state.items.get(item.group);
  requireSafe(['read_only', 'archived'].includes(item.mode) && (item.mode !== 'archived' || previous)
    && (!previous || item.retention_until >= previous.retention_until));
  if (item.mode === 'read_only') {
    requireSafe(item.compatibility_read === true && stamp(item.read_until) && item.read_until <= item.retention_until
      && (!fresh || Date.parse(item.read_until) > Date.now()));
  }
  const routes = ops.routes.filter(r => r.group === item.group);
  requireSafe(Array.isArray(item.signoffs) && routes.length === item.signoffs.length
    && routes.every(r => item.signoffs.some(s => s && s.method === r.method && s.pathname === r.pathname
      && uuid(s.acceptance_ref) && uuid(s.owner_ref) && s.differences === 0)));
  if (item.group === 'leads') {
    requireSafe(state.writers.size && [...state.writers.values()].every(p => ['regional', 'held'].includes(p.writer))
      && ['client', 'partner', 'project'].every(kind => [...state.writers.values()].some(p => p.old_entry && p.kind === kind)));
  }
  if (fresh) archive(item);
  state.items.set(item.group, item);
}

function status(state, group, now = Date.now()) {
  const item = state.items.get(group);
  if (item) return item.mode === 'read_only' && Date.parse(item.read_until) > now ? 'read_only' : 'archived';
  return 'active';
}

function allowed(state, op) {
  if (op.retained) return true;
  if (['snapshotImport', 'snapshotExport'].includes(op.group) && (state.writers.size || state.items.size)) return false;
  if (state.writers.size && (op.group === 'leadExport' || op.group === 'privacy')) return false;
  if (state.items.has('leads') && ['leadExport', 'privacy'].includes(op.group)) return false;
  const mode = status(state, op.group);
  return mode === 'active' || (mode === 'read_only' && op.intent === 'read');
}

function policy(state) {
  const blocked = ops.routes.filter(op => !allowed(state, op)).map(op => op.method + ' ' + op.pathname);
  const groups = [...state.items.keys()].map(group => ({ group, destination: destinations[group], mode: status(state, group) }));
  return { blocked, groups, controlled: !!state.writers.size };
}

// 原件保存在受限来源。这里只允许查看审批清单中的记录散列和状态，禁止任意路径与自由文本。
function archive(item) {
  const file = path.join(config.DATA_DIR, '.legacy-archives', item.archive_ref + '.json');
  const raw = control.bytes(file, 4194304);
  requireSafe(digest(raw) === item.archive_digest);
  const data = JSON.parse(raw);
  requireSafe(data.synthetic === true && data.group === item.group && data.archive_ref === item.archive_ref
    && Array.isArray(data.rows) && data.rows.length <= 20000);
  return data.rows.map(row => {
    requireSafe(row && hex(row.record_hash) && stamp(row.at) && Number.isSafeInteger(row.version) && row.version > 0
      && ['retained', 'deleted', 'quarantined', 'transferred', 'revoked'].includes(row.state));
    return { record_hash: row.record_hash, at: row.at, version: row.version, state: row.state };
  });
}

async function inspect(req, res, ip, session) {
  const { send, readBody, logAct } = require('./admin-shared');
  const auth = require('./auth');
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST' || !req.headers.origin || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')
      || new URL(req.url, 'http://local').search || require('./limits').pair('legacy-archive', ip, 20, 60000, 120)) {
    return send(res, 403, { error: '档案查阅未获授权' });
  }
  const body = await readBody(req, res, 2048);
  if (body === null) return true;
  const state = control.current();
  const item = state.items.get(body.group);
  const page = body.page ?? 0;
  const key = req.headers['x-sm-archive-grant'];
  try {
    requireSafe(auth.verifyToken(session) && item && hex(key) && item.subject_ref === body.subject_ref
      && Date.parse(item.grant_until) > Date.now() && Date.parse(item.retention_until) > Date.now()
      && timingSafeEqual(Buffer.from(digest(key), 'hex'), Buffer.from(item.grant_digest, 'hex'))
      && Number.isSafeInteger(page) && page >= 0 && page < 800);
    const rows = archive(item);
    const offset = page * 25;
    const subset = rows.slice(offset, offset + 25);
    logAct(ip, 'legacy.archive.read', [item.group, item.archive_ref, item.subject_ref, page].join('/'));
    return send(res, 200, { group: item.group, archive_ref: item.archive_ref, rows: subset,
      page, more: offset + subset.length < rows.length, retention_until: item.retention_until });
  } catch {
    logAct(ip, 'legacy.archive.denied', item?.group || 'unknown');
    return send(res, 403, { error: '档案查阅未获授权' });
  }
}

async function intercept(req, res, pathname, ip, token) {
  const { send, logAct } = require('./admin-shared');
  if (pathname === '/api/admin/legacy/archive') {
    try {
      if (!control.current().items.size) return send(res, 404, { error: 'not found' });
      return await inspect(req, res, ip, token);
    } catch { return send(res, 503, { error: '档案查阅暂不可用' }); }
  }
  const op = ops.operation(req.method, pathname);
  if (op?.retained) return false;
  try {
    const state = control.current();
    if (!state.version) return false;
    if (op && allowed(state, op)) return false;
    logAct(ip, 'legacy.operation.denied', op ? op.group + '/' + op.intent : 'unknown');
    return send(res, 403, { code: 'LEGACY_RESTRICTED', error: '该操作已移交或暂时只读，请在获准的区域后台办理' });
  } catch {
    return send(res, 503, { error: '移交状态无法确认，经营操作已暂停' });
  }
}

function view() {
  try {
    const state = control.current();
    return state.version ? encodeURIComponent(JSON.stringify(policy(state))) : '';
  } catch {
    const blocked = ops.routes.filter(op => !op.retained).map(op => op.method + ' ' + op.pathname);
    return encodeURIComponent(JSON.stringify({ blocked, groups: [], error: true }));
  }
}

module.exports = { register, status, allowed, policy, archive, intercept, view };
