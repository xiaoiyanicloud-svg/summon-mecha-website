#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   _tools/sync-catalog.mjs — 主库目录 → products.base.json（覆盖层模式）
   ─────────────────────────────────────────────────────────────
   用法：
     node _tools/sync-catalog.mjs                         # fixture，dry-run（默认最安全）
     node _tools/sync-catalog.mjs --apply                 # fixture，真正写 base
     node _tools/sync-catalog.mjs --fixture=<file> --apply
     node _tools/sync-catalog.mjs --source=http --apply   # 读 MAIN_CATALOG_URL / MAIN_CATALOG_TOKEN
     node _tools/sync-catalog.mjs --json                  # 机器可读输出
     node _tools/sync-catalog.mjs --status | --history | --rollback=<file>
     node _tools/sync-catalog.mjs --self-test             # 不联网：锁/dry-run/历史/回滚/失败不落盘

   边界：只写 products.base.json，永不触碰 products.overrides.json。
         服务端需 PRODUCTS_OVERLAY=1 才会使用 base；不开开关时本工具只是准备数据。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve((process.env.DATA_DIR || '').trim() || path.join(ROOT, 'server', 'data'));

const argv = process.argv.slice(2);
function flag(name) {
  const p = argv.find((a) => a === '--' + name || a.startsWith('--' + name + '='));
  if (!p) return undefined;
  const i = p.indexOf('=');
  return i > 0 ? p.slice(i + 1) : true;
}
const asJson = !!flag('json');

function emit(obj) {
  if (asJson) console.log(JSON.stringify(obj, null, 2));
  else {
    if (obj.ok) {
      console.log((obj.dryRun ? '✅ dry-run' : '✅ 已写入') + '：' + obj.count + ' 条商品 · 版本 ' + obj.version
        + ' · 新增 ' + obj.diff.added + ' / 更新 ' + obj.diff.updated + ' / 移除 ' + obj.diff.removed
        + ' · 隔离 ' + obj.quarantined + ' · 孤儿覆盖 ' + obj.orphans.length
        + (obj.written ? ' · 历史 ' + path.basename(obj.history || '') : ''));
    } else {
      console.error('✗ 同步失败：' + (obj.error || obj.code));
    }
  }
}

async function main() {
  const sync = require(path.join(ROOT, 'server', 'catalog-sync.js'));

  if (flag('self-test')) return selfTest(sync);
  if (flag('status')) {
    const st = sync.readStatus(DATA_DIR);
    console.log(JSON.stringify(st, null, 2));
    return;
  }
  if (flag('history')) {
    console.log(JSON.stringify(sync.listHistory(DATA_DIR), null, 2));
    return;
  }
  if (flag('rollback')) {
    const name = String(flag('rollback'));
    const r = sync.rollback(DATA_DIR, name);
    emit({ ok: true, dryRun: false, written: true, count: r.count, version: r.version,
      diff: { added: 0, updated: 0, removed: 0 }, quarantined: 0, orphans: [], note: '回滚自 ' + r.from });
    return;
  }

  const src = flag('source') || 'fixture';
  const fixtureFile = path.resolve(flag('fixture') || path.join(ROOT, '_tools', 'fixtures', 'main-catalog.valid.json'));
  const apply = !!flag('apply');
  const url = flag('url') || process.env.MAIN_CATALOG_URL || '';
  const token = process.env.MAIN_CATALOG_TOKEN || '';

  try {
    const r = await sync.runSync({
      source: src, fixtureFile, url: src === 'http' ? url : '', token,
      dryRun: !apply, dataDir: DATA_DIR, timeoutMs: 8000,
    });
    emit(r);
    if (!r.ok) process.exit(1);
  } catch (e) {
    if (e.code === 'SYNC_BUSY') { console.error('✗ ' + e.message); process.exit(2); }
    console.error('✗ 同步异常：' + e.message);
    process.exit(1);
  }
}

function assert(name, ok, detail) {
  if (!ok) throw new Error(name + (detail ? '：' + detail : ''));
  console.log('  ✓ ' + name);
}

async function selfTest(sync) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-sync-cat-'));
  const fixtureFile = path.join(ROOT, '_tools', 'fixtures', 'main-catalog.valid.json');
  const fixture2 = path.join(ROOT, '_tools', 'fixtures', 'main-catalog.partial.json');
  const baseFile = path.join(dir, 'products.base.json');
  const ovFile = path.join(dir, 'products.overrides.json');
  try {
    fs.writeFileSync(ovFile, JSON.stringify({ version: 'ov-1', items: { 'sku-reception': { qty: '×9' } }, siteOnly: [] }));

    const dry = await sync.runSync({ source: 'fixture', fixtureFile, dryRun: true, dataDir: dir });
    assert('dry-run 返回 ok 且不写盘', dry.ok && dry.written === false && !fs.existsSync(baseFile));
    assert('dry-run 状态记为 dry-run', sync.readStatus(dir).lastResult === 'dry-run');
    assert('dry-run 不触碰 overrides', JSON.parse(fs.readFileSync(ovFile, 'utf8')).items['sku-reception'].qty === '×9');

    const applied = await sync.runSync({ source: 'fixture', fixtureFile, dryRun: false, dataDir: dir });
    assert('apply 写入 base 2 条', applied.ok && applied.written && JSON.parse(fs.readFileSync(baseFile, 'utf8')).products.length === 2);
    assert('apply 后 overrides 原样', JSON.parse(fs.readFileSync(ovFile, 'utf8')).items['sku-reception'].qty === '×9');
    assert('apply 记录 lastSuccess', !!sync.readStatus(dir).lastSuccess);
    assert('首次 apply 无历史（没有旧 base）', !applied.history);

    const again = await sync.runSync({ source: 'fixture', fixtureFile, dryRun: false, dataDir: dir });
    assert('再次 apply 产生 1 份历史且 diff 为 0', again.history && sync.listHistory(dir).length === 1
      && again.diff.added === 0 && again.diff.updated === 0 && again.diff.removed === 0);

    const before = fs.readFileSync(baseFile, 'utf8');
    const partial = await sync.runSync({ source: 'fixture', fixtureFile: fixture2, dryRun: false, dataDir: dir });
    assert('partial fixture：合法 1 条写入、2 条隔离', partial.ok && partial.count === 1 && partial.quarantined === 2);
    const bad = await sync.runSync({ source: 'fixture', fixtureFile: path.join(dir, 'nope.json'), dryRun: false, dataDir: dir });
    assert('拉取失败不落盘', !bad.ok && bad.code === 'FETCH_FAILED' && fs.existsSync(baseFile));
    const empty = await sync.runSync({ source: 'fixture', fixtureFile: path.join(ROOT, '_tools', 'fixtures', 'main-catalog.empty.json'), dryRun: false, dataDir: dir });
    assert('空源拒绝写入', !empty.ok && empty.code === 'EMPTY_SOURCE' && JSON.parse(fs.readFileSync(baseFile, 'utf8')).products.length === 1);

    const hist = sync.listHistory(dir);
    assert('历史最多保留 3 份', hist.length <= sync.HISTORY_KEEP, 'n=' + hist.length);
    const rb = sync.rollback(dir, hist[0].name);
    assert('回滚后 base 与历史一致', rb.count === 2 && JSON.parse(fs.readFileSync(baseFile, 'utf8')).products.length === 2);
    assert('回滚不触碰 overrides', JSON.parse(fs.readFileSync(ovFile, 'utf8')).items['sku-reception'].qty === '×9');

    /* 外部活进程持有的锁（用父进程 pid，保证存活）→ 必须拒绝 */
    fs.writeFileSync(path.join(dir, 'products.sync.lock'), JSON.stringify({ pid: process.ppid, at: new Date().toISOString() }));
    let busy = null;
    try { await sync.runSync({ source: 'fixture', fixtureFile, dryRun: true, dataDir: dir }); }
    catch (e) { busy = e; }
    assert('外部活进程持锁 → SYNC_BUSY', busy && busy.code === 'SYNC_BUSY');
    /* 死进程残留锁 → 自动回收 */
    fs.writeFileSync(path.join(dir, 'products.sync.lock'), JSON.stringify({ pid: 99999999, at: new Date().toISOString() }));
    const recovered = await sync.runSync({ source: 'fixture', fixtureFile, dryRun: true, dataDir: dir });
    assert('死进程残留锁被回收', recovered.ok && recovered.dryRun);
    assert('锁在结束后被释放', !fs.existsSync(path.join(dir, 'products.sync.lock')));

    const status = sync.readStatus(dir);
    assert('状态文件不含 token 字样', !/token/i.test(JSON.stringify(status)));
    console.log('✅ sync-catalog 自检通过：dry-run / apply / 历史 / 回滚 / 失败不落盘 / 锁');
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
  }
}

main().catch(function (e) {
  if (asJson) console.log(JSON.stringify({ ok: false, error: e.message }));
  else console.error('✗ ' + e.message);
  process.exit(1);
});
