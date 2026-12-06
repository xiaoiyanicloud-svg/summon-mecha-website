/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/catalog-sync.js
   主库目录 → 官网 products.base.json 的同步引擎。

   被 _tools/sync-catalog.mjs（CLI）与后台 /api/admin/products/sync 共用。

   原则：
   - 只写 products.base.json，永不触碰 products.overrides.json
   - 失败不落盘：拉取失败 / 校验失败 / 空源时 base 完全不动
   - dry-run 只算 diff，不产生任何文件变化
   - 单实例锁：同一 DATA_DIR 同一时间只允许一次同步
   - 保留最近 N 份历史 base，可回滚
   - 不记录 token；状态文件只记来源、版本、diff、错误
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const { createDurable } = require('./store/durable');
const source = require('./product-source');
const overlay = require('./products-overlay');
const schema = require('./product-schema');

const HISTORY_KEEP = 3;
const LOCK_STALE_MS = 10 * 60 * 1000;

function nowIso() { return new Date().toISOString(); }

function file(dataDir, name) { return path.join(dataDir, name); }

function readJsonSafe(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { return undefined; }
}

/* ── 单实例锁 ──
   两层：进程内互斥（同一 Node 里两个并发请求）+ 文件锁（CLI 与服务端、或多进程）。
   lock 文件记录 pid + 时间。持有者进程已死或超时则视为残留，可回收。 */
let inProcessBusy = false;

function acquireLock(dataDir) {
  if (inProcessBusy) {
    const err = new Error('本进程已有同步进行中');
    err.code = 'SYNC_BUSY';
    throw err;
  }
  const lock = file(dataDir, 'products.sync.lock');
  const prev = readJsonSafe(lock);
  if (prev && prev.pid) {
    let alive = true;
    try { process.kill(prev.pid, 0); } catch (e) { alive = false; }
    const stale = !prev.at || (Date.now() - Date.parse(prev.at) > LOCK_STALE_MS);
    if (alive && !stale) {
      const err = new Error('已有同步进行中（pid ' + prev.pid + '，' + prev.at + '）');
      err.code = 'SYNC_BUSY';
      throw err;
    }
  }
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: nowIso() }));
  inProcessBusy = true;
  return lock;
}

function releaseLock(lock) {
  inProcessBusy = false;
  try { fs.unlinkSync(lock); } catch (e) { /* noop */ }
}

/* ── 历史版本 ── */
function rotateHistory(dataDir, baseFile) {
  const dir = file(dataDir, 'products.base.history');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = nowIso().replace(/[:.]/g, '-');
  const copy = path.join(dir, 'base-' + stamp + '.json');
  fs.copyFileSync(baseFile, copy);
  const list = fs.readdirSync(dir).filter(function (f) { return /^base-.*\.json$/.test(f); }).sort();
  while (list.length > HISTORY_KEEP) {
    try { fs.unlinkSync(path.join(dir, list.shift())); } catch (e) { break; }
  }
  return copy;
}

/* 列出可回滚的历史版本（新→旧），只读。 */
function listHistory(dataDir) {
  const dir = file(dataDir, 'products.base.history');
  let names = [];
  try { names = fs.readdirSync(dir).filter(function (f) { return /^base-.*\.json$/.test(f); }).sort().reverse(); }
  catch (e) { return []; }
  return names.map(function (n) {
    const full = path.join(dir, n);
    const st = fs.statSync(full);
    const v = readJsonSafe(full);
    return { name: n, bytes: st.size, mtime: st.mtimeMs, version: v && v.version ? String(v.version) : '', count: v && Array.isArray(v.products) ? v.products.length : 0 };
  });
}

/* 回滚到某份历史：当前 base 先进历史，再把目标复制为 base；overrides 不动。 */
function rollback(dataDir, name) {
  if (!/^base-[\dTZ-]+\.json$/.test(name)) {
    const err = new Error('历史文件名非法'); err.code = 'SYNC_BAD_NAME'; throw err;
  }
  const dir = file(dataDir, 'products.base.history');
  const src = path.join(dir, name);
  if (!fs.existsSync(src)) { const err = new Error('历史版本不存在'); err.code = 'SYNC_NOT_FOUND'; throw err; }
  const parsed = readJsonSafe(src);
  const bad = schema.validateProducts(parsed);
  if (bad) { const err = new Error('历史版本校验失败：' + bad); err.code = 'SYNC_INVALID_HISTORY'; throw err; }
  const lock = acquireLock(dataDir);
  try {
    const baseFile = file(dataDir, 'products.base.json');
    if (fs.existsSync(baseFile)) rotateHistory(dataDir, baseFile);
    const durable = createDurable(true);
    durable.writeFileDurable(baseFile, JSON.stringify(parsed, null, 2));
  } finally { releaseLock(lock); }
  return { version: parsed.version || '', count: (parsed.products || []).length, from: name };
}

/* ── 状态文件 ── */
function readStatus(dataDir) {
  return readJsonSafe(file(dataDir, 'products-sync-status.json')) || {
    lastAttempt: null, lastSuccess: null, lastResult: null, version: '', count: 0,
    quarantined: 0, quarantineRate: 0, orphans: 0, diff: null, error: null, mode: 'off',
  };
}

function writeStatus(dataDir, patch) {
  const durable = createDurable(true);
  durable.writeFileDurable(file(dataDir, 'products-sync-status.json'),
    JSON.stringify(Object.assign(readStatus(dataDir), patch), null, 2));
}

/* ── 核心 ──
   options: { source: 'fixture'|'http', fixtureFile, url, token, dryRun, timeoutMs, dataDir }
   返回统一结果对象；不抛错（锁冲突除外，由调用方决定 409）。 */
async function runSync(options) {
  const opts = options || {};
  const dataDir = opts.dataDir;
  if (!dataDir) throw new Error('dataDir 必填');
  const dryRun = !!opts.dryRun;
  const startedAt = nowIso();

  let lock;
  try { lock = acquireLock(dataDir); }
  catch (e) {
    writeStatus(dataDir, { lastAttempt: startedAt, lastResult: 'busy', error: e.message, mode: dryRun ? 'dry-run' : 'apply' });
    throw e;
  }

  try {
    writeStatus(dataDir, { lastAttempt: startedAt, lastResult: 'running', error: null, mode: dryRun ? 'dry-run' : 'apply' });

    let raw;
    try {
      if (opts.source === 'fixture') {
        raw = source.loadFixture(opts.fixtureFile);
      } else if (opts.source === 'http') {
        if (!opts.url) throw new Error('未配置目录接口地址');
        raw = await source.fetchCatalog(opts.url, { token: opts.token, timeoutMs: opts.timeoutMs });
      } else {
        throw new Error('未知 source：' + opts.source);
      }
    } catch (e) {
      const msg = '拉取失败：' + e.message;
      writeStatus(dataDir, { lastResult: 'failed', error: msg });
      return { ok: false, code: 'FETCH_FAILED', error: msg, dryRun: dryRun };
    }

    const norm = source.normalizeCatalog(raw);
    if (!norm.catalog) {
      writeStatus(dataDir, { lastResult: 'failed', error: norm.issues[0].message });
      return { ok: false, code: 'BAD_PAYLOAD', error: norm.issues[0].message, dryRun: dryRun };
    }
    if (!norm.catalog.products.length) {
      const msg = '源为空：同步没有“清空线上商品库”的语义，拒绝写入';
      writeStatus(dataDir, { lastResult: 'failed', error: msg });
      return { ok: false, code: 'EMPTY_SOURCE', error: msg, dryRun: dryRun };
    }

    const next = {
      version: norm.catalog.version || startedAt,
      updatedAt: norm.catalog.updatedAt || startedAt,
      source: norm.catalog.source,
      products: norm.catalog.products,
    };
    const err = schema.validateProducts(next);
    if (err) {
      const msg = '规范化后仍不合法：' + err;
      writeStatus(dataDir, { lastResult: 'failed', error: msg });
      return { ok: false, code: 'INVALID_CATALOG', error: msg, dryRun: dryRun };
    }

    /* 隔离占比：main 缺三语时该机型会整条消失，光有"隔离 2 条"看不出严重程度。
       分母是本次源的全部条目（合法 + 隔离），一位小数百分比。 */
    const attempted = next.products.length + norm.issues.length;
    const quarantineRate = attempted
      ? Math.round((norm.issues.length / attempted) * 1000) / 10
      : 0;
    const quarantineSkus = norm.issues.slice(0, 20).map(function (i) {
      return i.sourceSkuId || ('#' + (i.index + 1));
    });

    const baseFile = file(dataDir, 'products.base.json');
    const prev = readJsonSafe(baseFile) || { products: [] };
    const diff = overlay.diffCatalogs(prev, next);
    const overrides = readJsonSafe(file(dataDir, 'products.overrides.json')) || overlay.emptyOverrides();
    const merged = overlay.merge(next, overrides);
    const nextKeys = new Set(next.products.map(function (p) { return overlay.keyOf(p); }));
    const deletedHit = (norm.deletedIds || []).filter(function (k) { return nextKeys.has(k); });
    const result = {
      ok: true,
      dryRun: dryRun,
      source: opts.source,
      version: String(next.version),
      count: next.products.length,
      quarantined: norm.issues.length,
      quarantineRate: quarantineRate,
      quarantineSkus: quarantineSkus,
      issues: norm.issues.slice(0, 20),
      orphans: merged.orphans,
      overrideIssues: merged.issues.slice(0, 20),
      diff: { added: diff.added.length, updated: diff.updated.length, removed: diff.removed.length, addedIds: diff.added.slice(0, 20), removedIds: diff.removed.slice(0, 20) },
      deletedIdsDeclared: norm.deletedIds.length,
      deletedIdsStillPresent: deletedHit,
    };

    if (result.quarantined) {
      /* 只写 SKU 与计数：不带主库原文、不带 token，前缀便于 grep/告警抓取 */
      console.warn('[catalog] 隔离 ' + result.quarantined + '/' + attempted + ' 条商品（' + quarantineRate +
        '%）：' + quarantineSkus.slice(0, 5).join(', ') + (quarantineSkus.length > 5 ? ' …' : ''));
    }

    if (dryRun) {
      writeStatus(dataDir, { lastResult: 'dry-run', version: result.version, count: result.count,
        quarantined: result.quarantined, quarantineRate: quarantineRate, orphans: result.orphans.length,
        diff: result.diff, error: null });
      result.written = false;
      return result;
    }

    const durable = createDurable(true);
    if (fs.existsSync(baseFile)) result.history = rotateHistory(dataDir, baseFile);
    durable.writeFileDurable(baseFile, JSON.stringify(next, null, 2));
    writeStatus(dataDir, { lastSuccess: nowIso(), lastResult: 'applied', version: result.version, count: result.count,
      quarantined: result.quarantined, quarantineRate: quarantineRate, orphans: result.orphans.length,
      diff: result.diff, error: null });
    result.written = true;
    return result;
  } finally {
    releaseLock(lock);
  }
}

module.exports = {
  runSync, readStatus, listHistory, rollback,
  HISTORY_KEEP, LOCK_STALE_MS,
};
