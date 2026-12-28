'use strict';

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const config = require('./config');
const { clientIp } = require('./net');
const { send, readJsonBody } = require('./http');
const limits = require('./limits');
const { FLOW_ORDER } = require('./advisor/questions');

const DIR = path.join(config.DATA_DIR, 'advisor-metrics');
const DAY_MS = 86400000;
const KEEP_DAYS = 30;
const MAX_PER_DAY = 12000;
const FILE_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DIGEST_RE = /^[0-9a-f]{32}$/;
const PROJECT_RE = /^LD-[a-z0-9]{6,16}-[0-9a-f]{6}$/;
const CARD_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const EVENTS = new Set(['impression', 'start', 'draft', 'confirm']);
const ENTRIES = new Set(['free', 'card', 'directory', 'catalog']);
const BOT_RE = /headless|crawler|spider|lighthouse|bot\b/i;
const rows = new Map();
let refreshed = '';

function dateKey(time = Date.now()) { return new Date(time).toISOString().slice(0, 10); }

function hashSession(session) {
  return createHash('sha256').update('advisor-metrics:' + session).digest('hex').slice(0, 32);
}

function validFields(row) {
  return ENTRIES.has(row.entry) && (row.market === 'US' || row.market === 'global') &&
    Object.hasOwn(FLOW_ORDER, row.flow) &&
    (row.event === 'impression' ? row.entry === 'card' && typeof row.card === 'string' && CARD_RE.test(row.card) : row.card === undefined);
}

function dedupKey(row) {
  if (row.event === 'submitted') return 'submitted:' + row.project;
  return row.session + ':' + row.event + (row.card ? ':' + row.market + ':' + row.card : '');
}

function readDay(file, day) {
  const size = fs.statSync(file).size;
  if (size > MAX_PER_DAY * 320) throw new Error('metrics file too large');
  const contents = fs.readFileSync(file, 'utf8');
  const end = contents.lastIndexOf('\n') + 1;
  // A partial write must not join the next event or be counted.
  if (end !== contents.length) fs.truncateSync(file, Buffer.byteLength(contents.slice(0, end)));
  return contents.slice(0, end).split('\n').flatMap(line => {
    if (!line) return [];
    try {
      const r = JSON.parse(line);
      if (!r || !DIGEST_RE.test(r.session)) return [];
      if (r.event === 'submitted' && PROJECT_RE.test(r.project)) {
        return [{ event: 'submitted', session: r.session, project: r.project, day }];
      }
      if (!EVENTS.has(r.event) || !validFields(r)) return [];
      const { event, session, flow, market, entry, card } = r;
      return [{ event, session, flow, market, entry, card, day }];
    } catch { return []; }
  });
}

function refresh(now = Date.now()) {
  const today = dateKey(now);
  if (refreshed === today) return;
  const oldest = dateKey(now - (KEEP_DAYS - 1) * DAY_MS);
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const fresh = new Map();
  for (const entry of fs.readdirSync(DIR, { withFileTypes: true })) {
    const match = entry.isFile() && FILE_RE.exec(entry.name);
    if (!match) continue;
    const day = match[1];
    const file = path.join(DIR, entry.name);
    if (day < oldest) { fs.unlinkSync(file); continue; }
    if (day <= today) fresh.set(day, new Map(readDay(file, day).map(row => [dedupKey(row), row])));
  }
  rows.clear();
  for (const [day, bucket] of fresh) rows.set(day, bucket);
  refreshed = today;
}

function append(row) {
  const today = dateKey();
  refresh();
  const key = dedupKey(row);
  for (const bucket of rows.values()) if (bucket.has(key)) return true;
  if (!rows.has(today)) rows.set(today, new Map());
  const bucket = rows.get(today);
  if (bucket.size >= MAX_PER_DAY) return false;
  try {
    fs.appendFileSync(path.join(DIR, today + '.jsonl'), JSON.stringify(row) + '\n', { mode: 0o600 });
  } catch (error) {
    refreshed = '';
    throw error;
  }
  bucket.set(key, { ...row, day: today });
  return true;
}

function mayCollect(req) {
  return config.ADVISOR_METRICS_ENABLED && req.headers.dnt !== '1' && req.headers['sec-gpc'] !== '1' &&
    !BOT_RE.test(req.headers['user-agent'] || '');
}

function sameOrigin(req) {
  if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return false;
  if (!req.headers.origin) return !req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin';
  const secure = req.socket.encrypted || (config.TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');
  return req.headers.origin === (secure ? 'https://' : 'http://') + req.headers.host;
}

function normalize(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !['v', 'event', 'session', 'flow', 'market', 'entry', 'card'].includes(key)) ||
      body.v !== 1 || !EVENTS.has(body.event) || typeof body.session !== 'string' || !UUID_RE.test(body.session) ||
      typeof body.flow !== 'string' || (body.card !== undefined && typeof body.card !== 'string') || !validFields(body)) return null;
  const { event, flow, market, entry, card } = body;
  if (event === 'impression' && !require('./content').getSolutions().some(item =>
    item && (item.id || item.art || 'legacy') === card &&
    (!item.market || item.market === 'all' || item.market === market) &&
    (!item.flow || item.flow === flow))) return null;
  return { event, session: hashSession(body.session), flow, market, entry, card };
}

function handle(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' }, { Allow: 'POST' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'cross-origin blocked' });
  if (!mayCollect(req)) return send(res, 204, '');
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON required' });
  if (limits.pair('advisor-metrics', clientIp(req), 90, 60000, 2000)) return send(res, 429, { error: 'too many requests' });
  return readJsonBody(req, 768, { onLimit: () => send(res, 413, { error: 'payload too large' }, { Connection: 'close' }) })
    .then(parsed => {
      if (parsed.error === 'PAYLOAD_TOO_LARGE') return;
      const row = parsed.ok && normalize(parsed.value);
      if (!row) return send(res, 400, { error: 'invalid event' });
      return append(row) ? send(res, 204, '') : send(res, 429, { error: 'daily event capacity reached' });
    })
    .catch(() => send(res, 503, { error: 'event collection unavailable' }));
}

function linkProject(req, session, id) {
  if (!mayCollect(req) || !sameOrigin(req) || typeof session !== 'string' ||
      !UUID_RE.test(session) || typeof id !== 'string' || !PROJECT_RE.test(id)) return;
  try {
    refresh();
    const digest = hashSession(session);
    if ([...rows.values()].some(bucket => bucket.has(digest + ':start'))) {
      append({ event: 'submitted', session: digest, project: id });
    }
  } catch { /* Successful project persistence does not depend on analytics. */ }
}

function entries() {
  refresh();
  return [...rows.values()].flatMap(bucket => [...bucket.values()]);
}

// Retention also runs while collection is disabled or there are no requests.
function maintain() {
  if (!config.ADVISOR_METRICS_ENABLED && !fs.existsSync(DIR)) return;
  try { refresh(); } catch { /* Collection failure stays isolated from business data. */ }
}

function startMaintenance() {
  maintain();
  setInterval(maintain, 3600000).unref();
}

module.exports = { handle, linkProject, entries, startMaintenance, KEEP_DAYS };
