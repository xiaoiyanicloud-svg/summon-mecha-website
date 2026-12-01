#!/usr/bin/env node
/* store-regress.mjs — 存储层回归：合并补丁、撕裂行可观测、坏日期去重、归档可见性、
   归档保留守卫、快照清单、写放大对照、联系表单端到端去重。
   ─────────────────────────────────────────────────────────────
   为什么需要这个脚本：这些行为**在页面上完全看不出来**。整库重写、归档黑洞、
   撕裂行静默丢弃，全部是"绿着的坏"。所以每一条都用「直接读文件字节」验证，
   不依赖接口返回的 ok:true。

   用法：node _tools/store-regress.mjs
         node _tools/store-regress.mjs --quiet     # 只打结论
   退出码非 0 表示有断言失败（CI 直接用它当门禁）。
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUIET = process.argv.includes('--quiet');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-regress-'));

const storePath = path.join(ROOT, 'server', 'store.js');
const contactPath = path.join(ROOT, 'server', 'contact.js');

/* 每个场景用独立的 DATA_DIR，并且必须把 store/contact 从 require 缓存里清掉 ——
   DATA_DIR 与 LEADS_MAX_BYTES 都是模块加载时求值的。 */
function load(env) {
  for (const k of Object.keys(require.cache)) {
    if (k === storePath || k === contactPath) delete require.cache[k];
  }
  ['DATA_DIR', 'LEADS_MAX_BYTES', 'OFFSITE_DIR'].forEach((k) => { delete process.env[k]; });
  Object.assign(process.env, env);
  return { store: require(storePath), contact: require(contactPath) };
}

function dir(name) {
  const d = path.join(BASE, name);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const rawLines = (file) => fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).length;

const results = [];
function check(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  if (!QUIET || !cond) console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? '  [' + detail + ']' : ''));
}

function lead(i, email, extra) {
  return Object.assign({
    id: 'LD-' + i,
    receivedAt: new Date(Date.now() - i * 1000).toISOString(),
    name: 'N' + i, email: email || ('e' + i + '@x.cn'), company: 'C', message: 'M', kind: 'client', lang: 'zh',
  }, extra || {});
}

/* ── 1. 合并补丁：折叠生效，且不重写历史 ── */
(function testMerge() {
  console.log('1) 合并补丁 appendMerge');
  const d = dir('merge');
  const { store } = load({ DATA_DIR: d });
  [0, 1, 2].forEach((i) => store.appendLead(lead(i)));
  const file = path.join(d, 'leads.jsonl');
  const size0 = fs.statSync(file).size;

  store.appendMerge('LD-1', { dupCount: 1, lastAt: new Date().toISOString() });
  const list = store.readLeads();
  check('折叠后仍是 3 条线索（合并记录不新增线索）', list.length === 3, 'len=' + list.length);
  check('补丁落到目标记录上', list[1].dupCount === 1, 'dupCount=' + list[1].dupCount);
  check('文件只多了一行（追加，不是整库重写）', rawLines(file) === 4, 'lines=' + rawLines(file));
  const grew = fs.statSync(file).size - size0;
  check('增量 < 400 字节（整库重写会是 ~300 字节×3 起步，量级随历史线性涨）', grew < 400, grew + 'B');
})();

/* ── 2. 撕裂行：不吞、不崩，但必须可见 ── */
(function testTorn() {
  console.log('2) 撕裂行可观测');
  const d = dir('torn');
  const { store } = load({ DATA_DIR: d });
  [0, 1, 2].forEach((i) => store.appendLead(lead(i)));
  const file = path.join(d, 'leads.jsonl');
  /* 模拟"写到一半被 kill -9"：最后一行只有半个 JSON */
  fs.appendFileSync(file, '{"id":"LD-torn","receivedAt":"2026-01-');
  store.invalidateLeads();
  check('残缺行不会让服务抛错', true);
  check('残缺行不计入线索数', store.leadCount() === 3, 'count=' + store.leadCount());
  check('残缺行被计数（tornLineCount）', store.tornLineCount() === 1, 'torn=' + store.tornLineCount());
})();

/* ── 3. 坏日期不再让 24h 去重永久失效 ── */
(function testBadDate() {
  console.log('3) 坏日期去重');
  const d = dir('baddate');
  const { store } = load({ DATA_DIR: d });
  store.appendLead(lead(0, 'dup@x.cn'));
  /* 末尾插一条没有 receivedAt 的记录：旧实现 Date.parse(undefined)||0 → 直接 break */
  store.appendLead({ id: 'LD-nodate', name: 'X', email: 'other@x.cn', receivedAt: undefined });
  store.invalidateLeads();
  const hit = store.findRecentByEmail('dup@x.cn', 86400000);
  check('末尾存在坏日期时，24h 内同邮箱仍能命中', !!hit, hit ? hit.id : 'miss');
})();

/* ── 4. 归档进入读路径（轮换后历史仍可数、可导出） ── */
(function testArchiveVisible() {
  console.log('4) 归档可见性');
  const d = dir('archive');
  const { store } = load({ DATA_DIR: d, LEADS_MAX_BYTES: '3000' });
  const N = 60;
  for (let i = 0; i < N; i++) store.appendLead(lead(i, 'a' + i + '@x.cn', { message: 'x'.repeat(60) }));
  const arch = store.listArchives();
  check('确实发生了轮换（存在归档文件）', arch.length > 0, 'files=' + arch.length);
  check('热文件条数 < 总条数', store.leadCount() < N, 'hot=' + store.leadCount());
  check('归档条数 > 0', store.archivedLeadCount() > 0, 'archived=' + store.archivedLeadCount());
  check('热 + 归档 = 写入总数（不丢）',
    store.totalLeadCount() === N, store.totalLeadCount() + ' vs ' + N);
  check('导出视图 readAllLeads 覆盖归档',
    store.readAllLeads().length === N, store.readAllLeads().length + ' vs ' + N);
})();

/* ── 5. 保留守卫：没有异地副本就不删归档 ── */
(function testPruneGuard() {
  console.log('5) 归档保留守卫');
  const d = dir('prune');
  fs.mkdirSync(path.join(d, 'archive'), { recursive: true });
  /* 预置 13 份"旧归档"（超过 ARCHIVE_KEEP=12） */
  for (let i = 1; i <= 13; i++) {
    const name = 'leads-2026-01-0' + (i < 10 ? i : 9) + 'T00-00-0' + (i % 10) + '.jsonl';
    fs.writeFileSync(path.join(d, 'archive', name), JSON.stringify(lead(100 + i)) + '\n');
  }
  let { store } = load({ DATA_DIR: d, LEADS_MAX_BYTES: '3000' });
  for (let i = 0; i < 60; i++) store.appendLead(lead(i, 'b' + i + '@x.cn', { message: 'y'.repeat(60) }));
  const afterNoOffsite = store.listArchives().length;
  check('未配置 OFFSITE_DIR：13 份旧归档一份都没删', afterNoOffsite >= 13, 'files=' + afterNoOffsite);

  /* 配上异地目录后，才允许按份数淘汰 */
  const offsite = dir('prune-offsite');
  ({ store } = load({ DATA_DIR: d, LEADS_MAX_BYTES: '3000', OFFSITE_DIR: offsite }));
  for (let i = 200; i < 260; i++) store.appendLead(lead(i, 'c' + i + '@x.cn', { message: 'z'.repeat(60) }));
  const afterOffsite = store.listArchives().length;
  check('配置 OFFSITE_DIR 后按 12 份淘汰', afterOffsite <= 12, 'files=' + afterOffsite);
})();

/* ── 6. 快照带归档清单 ── */
(function testSnapshotManifest() {
  console.log('6) 快照归档清单');
  const d = dir('snapshot');
  fs.mkdirSync(path.join(d, 'archive'), { recursive: true });
  fs.writeFileSync(path.join(d, 'archive', 'leads-2026-01-01T00-00-00.jsonl'), JSON.stringify(lead(1)) + '\n');
  const { store } = load({ DATA_DIR: d });
  const r = store.snapshotData();
  const manifest = path.join(r.dir, 'archive-manifest.json');
  check('快照目录里有 archive-manifest.json', fs.existsSync(manifest));
  if (fs.existsSync(manifest)) {
    const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    check('清单里记了归档文件名与大小', m.archives.length === 1 && m.archives[0].bytes > 0,
      m.archives.map((a) => a.name + ':' + a.bytes).join(','));
  }
})();

/* ── 7. 写放大对照：规模斜率，不用机器速度当阈值 ──
   第一版这里断言"整库重写 > 200ms"，在本机 250ms 通过、在 CI 的 SSD 上 160ms 变红 ——
   那是机器速度，不是系统性质。改成测两个规模（2 万 vs 15 万）的比值：
   整库重写应该随 N 近似线性放大，合并补丁应该基本不动。斜率才是可迁移的证据。 */
const fastest = (xs) => Math.min.apply(null, xs);   // 微基准取最小值：中位数会被偶发 GC 抬高

function measure(dirName, N) {
  const d = dir(dirName);
  const file = path.join(d, 'leads.jsonl');
  const buf = [];
  for (let i = 0; i < N; i++) buf.push(JSON.stringify(lead(i, 'e' + i + '@x.cn', { message: 'm' })));
  fs.writeFileSync(file, buf.join('\n') + '\n');
  const { store } = load({ DATA_DIR: d });
  store.readLeads();   // 预热：测的是稳态请求路径（缓存已建），不是冷启动解析

  const merge = [];
  for (let i = 0; i < 3; i++) {
    const t = process.hrtime.bigint();
    store.appendMerge('LD-' + i, { dupCount: i + 1 });
    merge.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  const rewrite = [];
  for (let i = 0; i < 3; i++) {
    const t = process.hrtime.bigint();
    store.updateLead('LD-' + i, { status: 'contacted' });
    rewrite.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  return { file, N, mergeMs: fastest(merge), rewriteMs: fastest(rewrite) };
}

(function testWriteAmplification() {
  console.log('7) 写放大对照（2 万 vs 15 万）');
  const small = measure('amp20', 20000);
  const big = measure('amp150', 150000);
  console.log('   2 万：合并 ' + small.mergeMs.toFixed(2) + 'ms / 重写 ' + small.rewriteMs.toFixed(0) + 'ms');
  console.log('   15 万：合并 ' + big.mergeMs.toFixed(2) + 'ms / 重写 ' + big.rewriteMs.toFixed(0) + 'ms');

  const slopeRewrite = big.rewriteMs / Math.max(small.rewriteMs, 0.01);
  const gap = big.rewriteMs / Math.max(big.mergeMs, 0.01);
  check('合并补丁 < 50ms（绝对预算）', big.mergeMs < 50, big.mergeMs.toFixed(2) + 'ms');
  check('整库重写随 N 放大（7.5× 数据量 → 至少 3.5× 耗时）', slopeRewrite >= 3.5,
    slopeRewrite.toFixed(1) + '×');
  check('同规模下合并比整库重写快 ≥ 10×', gap >= 10, gap.toFixed(0) + '×');
  check('整库重写后 15 万条一行不少（对照组不是靠丢数据变快）', rawLines(big.file) === big.N, rawLines(big.file) + ' lines');
})();

/* ── 8. 联系表单端到端：重复提交不再触发整库重写 ── */
const contactDone = (function testContactDup() {
  console.log('8) 联系表单端到端去重');
  const d = dir('contact');
  const { store, contact } = load({ DATA_DIR: d });
  const body = { name: '张三', email: 'dup@x.cn', company: 'ACME', message: '想聊合作', kind: 'client', lang: 'zh', elapsedMs: 3000 };
  const req = { headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  return Promise.resolve(contact(body, req)).then((r1) => {
    return Promise.resolve(contact(Object.assign({}, body, { message: '补充一句' }), req)).then((r2) => {
      const file = path.join(d, 'leads.jsonl');
      const list = store.readLeads();
      check('第一次提交正常建档', r1.status === 202 && r1.body.merged !== true, 'status=' + r1.status);
      check('第二次提交被识别为合并', r2.body.merged === true);
      check('线索仍只有 1 条', list.length === 1, 'count=' + list.length);
      check('dupCount 记为 1（补丁已折叠）', list[0].dupCount === 1, 'dupCount=' + list[0].dupCount);
      check('文件是 1 条线索 + 1 条合并补丁（没有整库重写）', rawLines(file) === 2, 'lines=' + rawLines(file));

      /* 老记录没有 id（历史数据）：不能假装合并成功，必须新建一条，否则这次提交静默消失 */
      fs.appendFileSync(file, JSON.stringify({ receivedAt: new Date().toISOString(), name: '老记录', email: 'legacy@x.cn', message: 'm' }) + '\n');
      store.invalidateLeads();
      const before = store.readLeads().length;
      return Promise.resolve(contact({ name: '李四', email: 'legacy@x.cn', company: 'L', message: '新需求', kind: 'client', lang: 'zh', elapsedMs: 3000 }, req)).then((r3) => {
        check('老记录缺 id 时不静默丢单：新建一条', r3.status === 202 && r3.body.merged !== true && store.readLeads().length === before + 1,
          before + ' → ' + store.readLeads().length + '，merged=' + r3.body.merged);
      });
    });
  });
})();

/* 第 8 项是异步的：等它落定再收尾 */
await contactDone;

const failed = results.filter((r) => !r.pass);
console.log('—'.repeat(52));
console.log((failed.length ? '❌ ' : '✅ ') + (results.length - failed.length) + '/' + results.length + ' 条断言通过');
fs.rmSync(BASE, { recursive: true, force: true });
process.exit(failed.length ? 1 : 0);
