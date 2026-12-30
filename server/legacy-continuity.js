'use strict';

// 只接触官网本地资源。恢复副本始终离线，不携带账号、会话、移交许可或网关密钥。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('./config');
const control = require('./legacy-control');
const { exists, requireSafe, hex } = control;
const base = config.DATA_DIR;
const allowed = ['leads.jsonl', 'settings.json', 'rules.json', 'solutions.json', 'products.json',
  'products.base.json', 'products.overrides.json', 'advisor-knowledge.json'];
const archiveName = /^leads-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d(?:-\d+)?\.jsonl$/;
let holder;
let started;

function protectedSource() {
  return ['.legacy-controlled', '.legacy-controls', '.legacy-recovery'].some(name => exists(path.join(base, name)));
}

function preflight() {
  requireSafe(!exists(path.join(base, '.legacy-recovery')));
  if (!protectedSource()) return false;
  const state = control.current();
  requireSafe(state.version > 0);
  for (const name of ['.legacy-controls', '.legacy-controlled']) requireSafe(exists(path.join(base, name)));
  for (const name of ['import-journal.json', 'restore-journal.json', 'restore-journal.json.bad', 'import-journal.json.bad']) {
    requireSafe(!exists(path.join(base, name)));
  }
  const file = path.join(base, 'leads.jsonl');
  if (exists(file)) {
    const st = regular(file);
    if (st.size) {
      const last = Buffer.alloc(1);
      const fd = fs.openSync(file, 'r');
      try { requireSafe(fs.readSync(fd, last, 0, 1, st.size - 1) === 1 && last[0] === 10); }
      finally { fs.closeSync(fd); }
    }
  }
  return true;
}

function attach(handle) {
  started = preflight();
  if (started) {
    holder = handle;
    control.bind(handle);
    assertCurrent();
  }
  return started;
}

function assertCurrent() {
  if (started) {
    requireSafe(require('./instance').owns(holder));
  }
}

function regular(file) {
  const st = fs.lstatSync(file);
  requireSafe(st.isFile() && st.nlink === 1 && fs.realpathSync(file) === file);
  return st;
}

function sources() {
  const names = allowed.filter(name => exists(path.join(base, name)));
  const dir = path.join(base, 'archive');
  if (exists(dir)) {
    requireSafe(fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir);
    for (const entry of fs.readdirSync(dir).sort()) {
      if (entry.endsWith('.jsonl')) {
        requireSafe(archiveName.test(entry));
        names.push('archive/' + entry);
      }
    }
  }
  return names.map(name => {
    const st = regular(path.join(base, name));
    return [name, st.size, st.ino, st.mtimeMs, st.ctimeMs];
  });
}

async function fingerprint(file) {
  const before = regular(file);
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  for await (const chunk of fs.createReadStream(file)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  const after = regular(file);
  requireSafe(bytes === before.size && bytes === after.size && before.ino === after.ino
    && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs);
  return { bytes, sha256: hash.digest('hex') };
}

function begin(dir) {
  if (dir !== base || !protectedSource()) return null;
  assertCurrent();
  const state = control.current();
  requireSafe(state.version > 0);
  return { version: state.version, digest: state.digest, instance: state.instance, sources: sources() };
}

async function seal(before, partial, copied) {
  if (!before) return {};
  const entries = [];
  for (const [name] of before.sources) {
    const archived = name.startsWith('archive/');
    requireSafe(archived || copied.includes(name));
    const content = await fingerprint(path.join(base, name));
    if (!archived) {
      const copy = await fingerprint(path.join(partial, name));
      requireSafe(copy.bytes === content.bytes && copy.sha256 === content.sha256);
    }
    entries.push({ name, ...content });
  }
  if (before.sources.some(([name]) => name.startsWith('archive/'))) {
    requireSafe(copied.includes('archive-manifest.json'));
    entries.push({ name: 'archive-manifest.json', ...await fingerprint(path.join(partial, 'archive-manifest.json')) });
  }
  requireSafe(JSON.stringify(before) === JSON.stringify(begin(base)));
  return { handover: { synthetic: true, revision: before.version, digest: before.digest, instance_ref: before.instance, entries } };
}

async function stage(file, approval) {
  const state = control.current();
  requireSafe(preflight() && hex(approval) && path.basename(file) === 'snapshot.json'
    && path.dirname(path.dirname(file)) === path.join(base, 'backup')
    && /^snap-\d{4}-\d\d-\d\dT\d\d-\d\d$/.test(path.basename(path.dirname(file))));
  const raw = control.bytes(file, 4194304);
  requireSafe(control.digest(raw) === approval);
  const snapshot = JSON.parse(raw);
  const pin = snapshot.handover;
  requireSafe(snapshot.schema === 1 && snapshot.complete === true && pin?.synthetic === true
    && pin.instance_ref === state.instance && pin.revision === state.version && pin.digest === state.digest
    && Array.isArray(pin.entries) && pin.entries.length > 0 && Array.isArray(snapshot.files));
  const list = new Map();
  const local = new Set(['snapshot.json']);
  for (const entry of pin.entries) {
    const name = entry.name;
    const archived = typeof name === 'string' && name.startsWith('archive/') && archiveName.test(name.slice(8));
    requireSafe((archived || allowed.includes(name) || name === 'archive-manifest.json') && !list.has(name)
      && hex(entry.sha256) && Number.isSafeInteger(entry.bytes) && entry.bytes >= 0);
    const input = path.join(archived ? base : path.dirname(file), name);
    const src = await fingerprint(input);
    requireSafe(src.sha256 === entry.sha256 && src.bytes === entry.bytes);
    list.set(name, { entry, input });
    if (!archived) local.add(name);
  }
  requireSafe(snapshot.files.length === local.size && snapshot.files.every(name => local.delete(name)) && !local.size);
  if (list.has('archive-manifest.json')) {
    const payload = JSON.parse(control.bytes(list.get('archive-manifest.json').input, 4194304));
    const remaining = new Set([...list.keys()].filter(name => name.startsWith('archive/')));
    requireSafe(Array.isArray(payload.archives) && payload.archives.every(row => remaining.delete('archive/' + row.name)
      && list.get('archive/' + row.name).entry.bytes === row.bytes) && !remaining.size);
  } else {
    requireSafe(![...list.keys()].some(name => name.startsWith('archive/')));
  }

  const out = fs.mkdtempSync(path.join(fs.realpathSync(require('node:os').tmpdir()), 'summon-static-recovery-'));
  fs.writeFileSync(path.join(out, '.legacy-recovery'), JSON.stringify({ approval, offline: true }), { flag: 'wx', mode: 0o600 });
  fs.mkdirSync(path.join(out, 'archive'), { mode: 0o700 });
  for (const [name, { entry, input }] of list) {
    const target = path.join(out, name);
    await fs.promises.copyFile(input, target, fs.constants.COPYFILE_EXCL);
    const copy = await fingerprint(target);
    requireSafe(copy.sha256 === entry.sha256 && copy.bytes === entry.bytes);
  }
  requireSafe(control.current().digest === state.digest);
  const result = { directory: path.basename(out), files: list.size, source_revision: state.version, offline: true, approval };
  fs.writeFileSync(path.join(out, 'recovery-receipt.json'), JSON.stringify(result), { flag: 'wx', mode: 0o600 });
  return result;
}

module.exports = { protectedSource, preflight, attach, assertCurrent, begin, seal, stage };
