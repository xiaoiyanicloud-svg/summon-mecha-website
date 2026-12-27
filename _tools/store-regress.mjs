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
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUIET = process.argv.includes('--quiet');
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-regress-'));

const storePath = path.join(ROOT, 'server', 'store.js');
const contactPath = path.join(ROOT, 'server', 'contact.js');
const configPath = path.join(ROOT, 'server', 'config.js');

/* 每个场景用独立的 DATA_DIR，并且必须把 store/contact 从 require 缓存里清掉 ——
   DATA_DIR 与 LEADS_MAX_BYTES 都是模块加载时求值的。 */
function load(env) {
  for (const k of Object.keys(require.cache)) {
    if (k === storePath || k === contactPath || k === configPath) delete require.cache[k];
  }
  ['DATA_DIR', 'LEADS_MAX_BYTES', 'OFFSITE_DIR', 'LEADS_FSYNC'].forEach((k) => { delete process.env[k]; });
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

/* ── 2. 撕裂行：可观测，且启动修复不丢字节 ── */
(function testTorn() {
  console.log('2) 撕裂行可观测 + 启动隔离');
  const d = dir('torn');
  const { store } = load({ DATA_DIR: d });
  [0, 1, 2].forEach((i) => store.appendLead(lead(i)));
  const file = path.join(d, 'leads.jsonl');
  /* 模拟"写到一半被 kill -9"：最后一行只有半个 JSON */
  const torn = '{"id":"LD-torn","receivedAt":"2026-01-';
  fs.appendFileSync(file, torn);
  store.invalidateLeads();
  check('残缺行不会让服务抛错', true);
  check('残缺行不计入线索数', store.leadCount() === 3, 'count=' + store.leadCount());
  check('残缺行被计数（tornLineCount）', store.tornLineCount() === 1, 'torn=' + store.tornLineCount());

  /* 启动修复：原始字节先入隔离区再截断 */
  const r = store.init();
  check('init 识别并隔离尾部残行', !!(r && r.repaired), JSON.stringify(r));
  check('隔离后热文件只剩 3 条完整记录', rawLines(file) === 3, 'lines=' + rawLines(file));
  store.leadCount();   // 强制重解析：tornLines 是"最近一次解析"的结果
  check('隔离后不再有残缺行', store.tornLineCount() === 0, 'torn=' + store.tornLineCount());
  const qdir = path.join(d, 'quarantine');
  const qfiles = fs.existsSync(qdir) ? fs.readdirSync(qdir).filter((f) => /^leads-torn-/.test(f)) : [];
  check('隔离文件已生成', qfiles.length === 1, qfiles.join(','));
  let b64 = '';
  if (qfiles.length) {
    const rec = JSON.parse(fs.readFileSync(path.join(qdir, qfiles[0]), 'utf8').trim());
    b64 = Buffer.from(rec.raw_b64, 'base64').toString('utf8');
    check('隔离区保存的是原始字节（base64 可还原）', b64 === torn, b64.slice(0, 20));
  }
  check('累计隔离条数进 stats / quarantineCount', store.quarantineCount() === 1, 'quarantined=' + store.quarantineCount());

  /* 修复后再写：不能和残行粘连 */
  store.appendLead(lead(9));
  check('修复后新记录独立成行', rawLines(file) === 4, 'lines=' + rawLines(file));
  check('修复后新记录可解析', store.readLeads().length === 4, 'count=' + store.readLeads().length);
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

/* ── 4b. 15 万条导出视图：旧 push.apply 会在 V8 参数上限处栈溢出 ── */
(function testReadAllLarge() {
  console.log('4b) 15 万条导出视图');
  const d = dir('readall-stack');
  const N = 150000;
  const lines = [];
  for (let i = 0; i < N; i++) lines.push(JSON.stringify(lead(i)));
  fs.mkdirSync(path.join(d, 'archive'), { recursive: true });
  fs.writeFileSync(path.join(d, 'archive', 'leads-2026-01-01T00-00-00.jsonl'), lines.join('\n') + '\n');
  const { store } = load({ DATA_DIR: d });
  let all;
  try { all = store.readAllLeads(); } catch (e) { all = null; check('15 万条 readAllLeads 不崩溃', false, e.message); }
  if (all) check('15 万条 readAllLeads 条数完整', all.length === N, all.length + ' vs ' + N);
})();

/* ── 4c. 快照复制期间禁止导入：不能生成"半旧半新"的备份 ── */
await (async function testImportDuringSnapshot() {
  console.log('4c) 快照/导入互斥');
  const d = dir('import-snapshot');
  const { store } = load({ DATA_DIR: d });
  store.appendLead(lead(0));
  const p = store.snapshotData();
  let err = '';
  try { store.replaceAllLeadLines([JSON.stringify(lead(1))]); }
  catch (e) { err = e.message; }
  check('快照复制期间导入被拒绝', /快照进行中/.test(err), err || '未拒绝');
  await p;
})();

/* ── 5. 保留守卫：没有异地副本就不删归档 ── */(function testPruneGuard() {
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
await (async function testSnapshotManifest() {
  console.log('6) 快照归档清单');
  const d = dir('snapshot');
  fs.mkdirSync(path.join(d, 'archive'), { recursive: true });
  fs.writeFileSync(path.join(d, 'archive', 'leads-2026-01-01T00-00-00.jsonl'), JSON.stringify(lead(1)) + '\n');
  const { store } = load({ DATA_DIR: d });
  /* admin.json 是口令哈希，不是业务数据；快照恢复不应回滚认证。 */
  store.writeJson('admin.json', { algo: 'scrypt', salt: '00', hash: '00' });
  const r = await store.snapshotData();
  const manifest = path.join(r.dir, 'archive-manifest.json');
  check('快照目录里有 archive-manifest.json', fs.existsSync(manifest));
  check('快照不复制 admin.json（口令哈希不进数据备份）', !fs.existsSync(path.join(r.dir, 'admin.json')));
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
  for (let i = 0; i < 5; i++) {
    const t = process.hrtime.bigint();
    store.appendMerge('LD-' + i, { dupCount: i + 1 });
    merge.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  const rewrite = [];
  for (let i = 0; i < 5; i++) {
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
  const slopeMerge = big.mergeMs / Math.max(small.mergeMs, 0.01);
  const gap = big.rewriteMs / Math.max(big.mergeMs, 0.01);
  check('合并补丁 < 50ms（绝对预算）', big.mergeMs < 50, big.mergeMs.toFixed(2) + 'ms');
  check('整库重写随 N 放大（7.5× 数据量 → 至少 3.5× 耗时）', slopeRewrite >= 3.5,
    slopeRewrite.toFixed(1) + '×');
  /* 这一条原来断言"同规模下快 ≥ 10×"，在 CI 的 2 核 runner 上实测 9× 变红。
     原因不是代码退化：合并每次要 fdatasync（固定毫秒级），重写在 SSD 上也就几十毫秒，
     比值本质是"机器速度 + 调度抖动"，不可迁移（同一份代码 CI 三次读数 9× / 3.0× / 4.5×）。
     真正要守的性质是"合并成本不随 N 增长"，但两侧都只有 1–4ms，纯比值同样被 sub-ms
     抖动主导。可迁移的写法是"允许一个倍数 + 一个常量抖动": 数据量涨 7.5×，耗时不得超过
     2× 加 5ms。O(1) 的字节证据另有"增量 < 400 字节"，绝对值另有"< 50ms"。
     slope/gap 只打印记录，不当门禁。 */
  check('合并补丁成本不随 N 涨（≤ 2× + 5ms 抖动）',
    big.mergeMs <= small.mergeMs * 2 + 5,
    big.mergeMs.toFixed(2) + 'ms vs ' + small.mergeMs.toFixed(2) + 'ms（斜率 ' +
    slopeMerge.toFixed(1) + '×，同规模比重写快 ' + gap.toFixed(0) + '×，仅记录）');
  check('整库重写后 15 万条一行不少（对照组不是靠丢数据变快）', rawLines(big.file) === big.N, rawLines(big.file) + ' lines');
})();

/* ── 8. 联系表单端到端：安全重复合并，不同单独立建档（不截断、不丢单） ── */
const contactDone = (async function testContactDup() {
  console.log('8) 联系表单端到端去重');
  const d = dir('contact');
  const { store, contact } = load({ DATA_DIR: d });
  const file = path.join(d, 'leads.jsonl');
  const req = { headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const base = { name: '张三', email: 'dup@x.cn', company: 'ACME', message: '想聊合作', kind: 'client', lang: 'zh', source: 'cta', elapsedMs: 3000 };

  /* 1) 完全相同的安全重复（同邮箱/来源/角色/语言/正文/反垃圾）→ 合并且不重写整库 */
  const r1 = await contact(base, req);
  const r2 = await contact(Object.assign({}, base), req);
  let list = store.readLeads();
  check('第一次提交正常建档', r1.status === 202 && r1.body.merged !== true, 'status=' + r1.status);
  check('相同重试被识别为合并', r2.status === 202 && r2.body.merged === true && r2.body.id === r1.body.id);
  check('安全重复后线索仍只有 1 条', list.length === 1, 'count=' + list.length);
  check('dupCount 记为 1（补丁已折叠）', list[0].dupCount === 1, 'dupCount=' + list[0].dupCount);
  check('文件是 1 条线索 + 1 条合并补丁（没有整库重写）', rawLines(file) === 2, 'lines=' + rawLines(file));

  /* 2) 同邮箱不同城市/正文 → 独立追加，不合并 */
  const rDiffCity1 = await contact(Object.assign({}, base, { email: 'cities@x.cn', message: '上海商场活动' }), req);
  const rDiffCity2 = await contact(Object.assign({}, base, { email: 'cities@x.cn', message: '纽约展会讲解' }), req);
  list = store.readLeads().filter((l) => l.email === 'cities@x.cn');
  check('同邮箱不同城市项目独立建档', rDiffCity1.status === 202 && rDiffCity2.status === 202 && rDiffCity2.body.merged !== true && list.length === 2,
    'count=' + list.length);
  check('不同城市项目原文完整保留', list[0] && list[0].message === '上海商场活动' && list[1] && list[1].message === '纽约展会讲解');

  /* 3) 同邮箱不同来源 / 不同语言 → 独立追加 */
  const rSrc1 = await contact(Object.assign({}, base, { email: 'src@x.cn', source: 'directory:events' }), req);
  const rSrc2 = await contact(Object.assign({}, base, { email: 'src@x.cn', source: 'card:events' }), req);
  const rLang = await contact(Object.assign({}, base, { email: 'src@x.cn', source: 'directory:events', lang: 'en' }), req);
  list = store.readLeads().filter((l) => l.email === 'src@x.cn');
  check('同邮箱不同来源或语言独立建档', rSrc1.body.merged !== true && rSrc2.body.merged !== true && rLang.body.merged !== true && list.length === 3,
    'count=' + list.length + ' sources=' + list.map((x) => x.source + '/' + x.lang).join(','));

  /* 4) 同邮箱客户再发合作 → 独立追加 */
  const rKind1 = await contact(Object.assign({}, base, { email: 'role@x.cn', kind: 'client' }), req);
  const rKind2 = await contact(Object.assign({}, base, { email: 'role@x.cn', kind: 'partner' }), req);
  list = store.readLeads().filter((l) => l.email === 'role@x.cn');
  check('客户再发合作独立建档', rKind1.body.merged !== true && rKind2.body.merged !== true && list.length === 2,
    'count=' + list.length);

  /* 5) 同邮箱垃圾后再发正常 → 独立追加，正常单不被吞 */
  const rSpam = await contact(Object.assign({}, base, { email: 'spam@x.cn', elapsedMs: 500 }), req);
  const rClean = await contact(Object.assign({}, base, { email: 'spam@x.cn', elapsedMs: 3000 }), req);
  list = store.readLeads().filter((l) => l.email === 'spam@x.cn');
  check('垃圾后正常独立建档', rSpam.status === 202 && rClean.status === 202 && rClean.body.merged !== true && list.length === 2 && list[0].spam === true && list[1].spam === false,
    'count=' + list.length);

  /* 6) 正好 2,000 字再发新单 → 独立建档且不截断 */
  const m2000 = 'M'.repeat(2000);
  const mNew = '第二单完整需求内容';
  const rFull1 = await contact(Object.assign({}, base, { email: 'full@x.cn', message: m2000 }), req);
  const rFull2 = await contact(Object.assign({}, base, { email: 'full@x.cn', message: mNew }), req);
  list = store.readLeads().filter((l) => l.email === 'full@x.cn');
  check('正好 2,000 字再发新单独立读取且无截断', rFull1.status === 202 && rFull2.status === 202 && rFull2.body.merged !== true && list.length === 2 && list[0].message.length === 2000 && list[1].message === mNew,
    'count=' + list.length + ' len0=' + (list[0] && list[0].message.length));

  /* 7) 单条超 2,000 字 → 明确 400 错误，不静默截断 */
  const beforeOver = store.readLeads().length;
  const rOver = await contact(Object.assign({}, base, { email: 'over@x.cn', message: 'X'.repeat(2001) }), req);
  check('单条超 2,000 字返回 400 且不落盘', rOver.status === 400 && !!rOver.body.error && store.readLeads().length === beforeOver,
    'status=' + rOver.status + ' body=' + JSON.stringify(rOver.body));

  /* 8) 排除项目记录（recordType=project / submissionId） */
  store.appendLead({
    id: 'PRJ-1', receivedAt: new Date().toISOString(), name: '项目', email: 'proj@x.cn',
    message: '同正文', kind: 'client', lang: 'zh', source: 'cta', spam: false,
    recordType: 'project', submissionId: 'sub-1',
  });
  store.invalidateLeads();
  const rAfterProj = await contact(Object.assign({}, base, { email: 'proj@x.cn', message: '同正文' }), req);
  list = store.readLeads().filter((l) => l.email === 'proj@x.cn');
  check('排除项目记录：不与旧表单合并', rAfterProj.body.merged !== true && list.length === 2,
    'count=' + list.length);
  const activeProject = store.findLeadBySubmissionId('sub-1');
  check('提交键只指向原项目', activeProject?.state === 'active' && activeProject.lead.id === 'PRJ-1');
  check('未知或缺失的提交键不误命中', !store.findLeadBySubmissionId('absent') && !store.findLeadBySubmissionId(''));
  store.deleteLead('PRJ-1');
  const deletedProject = store.findLeadBySubmissionId('sub-1');
  check('删除后保留原提交键的失效标记', deletedProject?.state === 'deleted' && deletedProject.id === 'PRJ-1');

  /* 9) 老记录缺来源 → 保守独立 */
  fs.appendFileSync(file, JSON.stringify({ id: 'LD-nosrc', receivedAt: new Date().toISOString(), name: '老来源', email: 'nosrc@x.cn', message: '同正文', kind: 'client', lang: 'zh', spam: false }) + '\n');
  store.invalidateLeads();
  const rNoSrc = await contact(Object.assign({}, base, { email: 'nosrc@x.cn', message: '同正文' }), req);
  list = store.readLeads().filter((l) => l.email === 'nosrc@x.cn');
  check('老记录缺来源时保守独立', rNoSrc.body.merged !== true && list.length === 2,
    'count=' + list.length);

  /* 10) 老记录没有 id（历史数据）：不能假装合并成功，必须新建一条，否则这次提交静默消失 */
  fs.appendFileSync(file, JSON.stringify({ receivedAt: new Date().toISOString(), name: '老记录', email: 'legacy@x.cn', message: 'm', kind: 'client', lang: 'zh', source: 'cta', spam: false }) + '\n');
  store.invalidateLeads();
  const before = store.readLeads().length;
  const r3 = await contact({ name: '李四', email: 'legacy@x.cn', company: 'L', message: 'm', kind: 'client', lang: 'zh', source: 'cta', elapsedMs: 3000 }, req);
  check('老记录缺 id 时不静默丢单：新建一条', r3.status === 202 && r3.body.merged !== true && store.readLeads().length === before + 1,
    before + ' → ' + store.readLeads().length + '，merged=' + r3.body.merged);
})();

/* 第 8 项是异步的：等它落定，再跑同步的第 9 项 */
await contactDone;

/* ── 9. 写耐久：fsync 真的被调用、成本可测、能一键关掉且看得见 ──
   注意这条只证明"系统调用发生了"，证明不了"盘真的落了"——消费级 SSD/RAID 卡
   可能先回 ACK 再落盘，那层谎言只能靠断电实验或企业盘的 PLP 规格书，不在本脚本能力内。 */
await (async function testFsync() {
  console.log('9) 写耐久（fsync）');
  const real = fs.fdatasyncSync;
  const realAsync = fs.fdatasync;
  let calls = 0;
  fs.fdatasyncSync = function (fd) { calls++; return real.call(fs, fd); };
  fs.fdatasync = function (fd, cb) { calls++; return realAsync.call(fs, fd, cb); };
  try {
    const d = dir('fsync-on');
    const { store } = load({ DATA_DIR: d });
    store.appendLead(lead(0));
    const afterLead = calls;
    store.appendMerge('LD-0', { dupCount: 1 });
    const afterMerge = calls;
    store.writeJson('t.json', { a: 1 });
    const afterJson = calls;
    store.updateLead('LD-0', { status: 'contacted' });
    const afterRewrite = calls;

    /* 快照单独用干净目录测：同一个 DATA_DIR 里分钟级时间戳会命中"已存在 → skipped"，拷不到文件 */
    const s3 = load({ DATA_DIR: dir('fsync-snap') }).store;
    s3.writeJson('settings.json', { a: 1 });
    const beforeSnap = calls;
    await s3.snapshotData();
    const afterSnap = calls;

    check('appendLead 落盘走 fdatasync', afterLead >= 1, afterLead + ' 次');
    check('appendMerge 落盘走 fdatasync', afterMerge > afterLead, (afterMerge - afterLead) + ' 次');
    check('writeJson（口令/规则）落盘走 fdatasync', afterJson > afterMerge, (afterJson - afterMerge) + ' 次');
    check('整库重写（tmp→rename）落盘走 fdatasync', afterRewrite > afterJson, (afterRewrite - afterJson) + ' 次');
    check('快照副本落盘走 fdatasync', afterSnap > beforeSnap, (afterSnap - beforeSnap) + ' 次');

    const N = 200;
    /* 用中位数而不是均值：Windows Defender 偶尔会逮住某一次 open/fsync 扫几秒，
       均值会被一两个离群点拉到几十毫秒，误报"写路径不可接受"。 */
    const median = function (arr) { const s = arr.slice().sort(function (a, b) { return a - b; }); return s[Math.floor(s.length / 2)]; };
    const onSamples = [];
    for (let i = 1; i <= N; i++) {
      const t0 = process.hrtime.bigint();
      store.appendLead(lead(i));
      onSamples.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    const onMs = onSamples.reduce(function (a, b) { return a + b; }, 0) / N;
    const onMed = median(onSamples);

    let callsOff = 0;
    fs.fdatasyncSync = function (fd) { callsOff++; return real.call(fs, fd); };
    const s2 = load({ DATA_DIR: dir('fsync-off'), LEADS_FSYNC: '0' }).store;
    const offSamples = [];
    for (let i = 1; i <= N; i++) {
      const t2 = process.hrtime.bigint();
      s2.appendLead(lead(i));
      offSamples.push(Number(process.hrtime.bigint() - t2) / 1e6);
    }
    const offMs = offSamples.reduce(function (a, b) { return a + b; }, 0) / N;
    const offMed = median(offSamples);

    console.log('   每条线索写入成本：fsync on 中位 ' + onMed.toFixed(2) + 'ms / 均值 ' + onMs.toFixed(2) +
      'ms；off 中位 ' + offMed.toFixed(2) + 'ms（N=' + N + '）');
    check('LEADS_FSYNC=0 时确实不调 fdatasync（开关有效）', callsOff === 0, callsOff + ' 次');
    check('fsync 状态在健康字段可见（on/off）', store.fsyncMode() === 'on' && s2.fsyncMode() === 'off',
      store.fsyncMode() + '/' + s2.fsyncMode());
    check('fsync 单条成本中位 < 20ms（否则公开写路径不可接受）', onMed < 20, onMed.toFixed(2) + 'ms');
  } finally {
    fs.fdatasyncSync = real;
    fs.fdatasync = realAsync;
  }
})();

/* ── 10. 快照不得让事件循环停顿 ──
   v1 的 copyFileSync + fsync 在 23MB 时约 600ms、64MB 上限时约 2 秒，
   这 2 秒里所有请求排队。v2 改成 fs.promises（线程池）。这里不看墙钟总耗时
   （那取决于盘），只看**事件循环的最大间隔**：同步实现必然把 10ms 定时器拖到几百毫秒。
   放在 fsync 成本测试之后：8MB × 2 份的脏页会抬高后续 fdatasync 的延迟，污染前一项。 */
await (async function testSnapshotAsync() {
  console.log('10) 快照不挡事件循环 / 半行截断');
  const d = dir('snapshot-async');
  const one = JSON.stringify(lead(0, 'big@x.cn', { message: 'm'.repeat(160) }));
  const target = 64 * 1024 * 1024;
  const lines = [];
  let bytes = 0;
  while (bytes < target) { lines.push(one); bytes += one.length + 1; }
  fs.writeFileSync(path.join(d, 'leads.jsonl'), lines.join('\n') + '\n');
  const { store } = load({ DATA_DIR: d, LEADS_MAX_BYTES: String(512 * 1024 * 1024) });

  let maxGap = 0;
  let prev = Date.now();
  const ticker = setInterval(function () {
    const now = Date.now();
    maxGap = Math.max(maxGap, now - prev);
    prev = now;
  }, 10);
  prev = Date.now();
  const r = await store.snapshotData();
  clearInterval(ticker);

  check('快照在 64MB 数据上完成', r.files >= 1 && !r.skipped, JSON.stringify({ files: r.files, skipped: r.skipped }));
  check('快照期间事件循环最大停顿 < 120ms', maxGap < 120, 'maxGap=' + maxGap + 'ms（本机同步实现 64MB 约 260ms）');
  const snapFile = path.join(r.dir, 'leads.jsonl');
  const snapBytes = fs.statSync(snapFile).size;
  check('快照副本完整（≥ 源文件 99%）', snapBytes >= fs.statSync(path.join(d, 'leads.jsonl')).size * 0.99,
    snapBytes + ' / ' + fs.statSync(path.join(d, 'leads.jsonl')).size);

  /* 复制窗口里落进来的半行：快照必须截到行边界，且不能回写源文件 */
  const t = dir('snapshot-torn');
  fs.writeFileSync(path.join(t, 'leads.jsonl'), JSON.stringify(lead(0)) + '\n' + '{"id":"LD-cut","nam');
  const s2 = load({ DATA_DIR: t }).store;
  const r2 = await s2.snapshotData();
  const copy = fs.readFileSync(path.join(r2.dir, 'leads.jsonl'), 'utf8');
  check('快照副本以换行结尾（半行已截断）', copy.endsWith('\n'), JSON.stringify(copy.slice(-20)));
  check('快照副本每行都是合法 JSON', copy.trim().split('\n').every(function (l) {
    try { JSON.parse(l); return true; } catch (e) { return false; }
  }), copy.trim().split('\n').length + ' 行');
  check('半行截断只发生在副本上（源文件留给启动修复）',
    fs.readFileSync(path.join(t, 'leads.jsonl'), 'utf8').endsWith('nam'));
})();

/* ── 11. 轮换边界上的合并补丁不能丢 ──
   先轮换再追加，补丁会落进新的空热文件、目标却在归档里 —— 读时折不上，
   后台改状态会"返回 200 但状态没变"。补丁必须先落盘，再随文件一起轮换。 */
await (async function testMergeAtRotation() {
  console.log('11) 轮换边界上的合并补丁');
  const d = dir('merge-rotate');
  const first = load({ DATA_DIR: d, LEADS_MAX_BYTES: String(64 * 1024 * 1024) }).store;
  [0, 1, 2].forEach(function (i) { first.appendLead(lead(i)); });
  const file = path.join(d, 'leads.jsonl');
  const size = fs.statSync(file).size;

  /* 重新加载：把上限压到当前体积以下，让下一次写必然触发轮换 */
  const s2 = load({ DATA_DIR: d, LEADS_MAX_BYTES: String(size - 1) }).store;
  s2.appendMerge('LD-1', { note: '轮换前打补丁' });

  const rec = s2.readAllLeads().find(function (l) { return l.id === 'LD-1'; });
  check('轮换后补丁仍折叠到目标记录', !!rec && rec.note === '轮换前打补丁', 'note=' + (rec || {}).note);

  const archDir = path.join(d, 'archive');
  const files = fs.existsSync(archDir) ? fs.readdirSync(archDir) : [];
  const same = files.filter(function (f) {
    const t = fs.readFileSync(path.join(archDir, f), 'utf8');
    return t.indexOf('"LD-1"') >= 0 && t.indexOf('"_op":"merge"') >= 0;
  });
  check('补丁与目标记录在同一个归档文件里', same.length === 1, 'archives=' + files.length + ' 命中=' + same.length);
})();

/* ── 12. 快照复制期间，公开写路径不能被文件锁挡住 ──
   Windows 的 CopyFileW 打开源文件不允许并发写：复制窗口里来一条线索，
   append 的 openSync 直接 EBUSY，公开表单 500。复制必须走普通共享读的流。 */
await (async function testAppendDuringSnapshot() {
  console.log('12) 快照复制期间追加线索');
  const d = dir('snapshot-append');
  const one = JSON.stringify(lead(0, 'snap@x.cn', { message: 'm'.repeat(160) }));
  const lines = [];
  let bytes = 0;
  while (bytes < 24 * 1024 * 1024) { lines.push(one); bytes += one.length + 1; }
  fs.writeFileSync(path.join(d, 'leads.jsonl'), lines.join('\n') + '\n');
  const { store } = load({ DATA_DIR: d, LEADS_MAX_BYTES: String(512 * 1024 * 1024) });

  const p = store.snapshotData();
  await new Promise((r) => setImmediate(r));
  let failures = 0;
  let lastErr = '';
  for (let i = 0; i < 30; i++) {
    try { store.appendLead(lead(5000 + i, 'during' + i + '@x.cn')); }
    catch (e) { failures++; lastErr = e.code || e.message; }
    await new Promise((r) => setTimeout(r, 2));
  }
  const r = await p;

  check('快照复制期间追加不报 EBUSY（公开表单不会 500）', failures === 0,
    '失败 ' + failures + '/30' + (lastErr ? ' 最后=' + lastErr : ''));
  check('快照仍然完成且含线索文件', r.files >= 1 && !r.skipped, JSON.stringify({ files: r.files, skipped: r.skipped }));
  const snapLines = fs.readFileSync(path.join(r.dir, 'leads.jsonl'), 'utf8').trim().split('\n');
  const allJson = snapLines.every(function (l) { try { JSON.parse(l); return true; } catch (e) { return false; } });
  check('快照副本每行仍是合法 JSON（半行已截断）', allJson, snapLines.length + ' 行');
})();

/* ── 13. 删除墓碑：只追加一行，读时隐藏，不整库重写 ── */
await (async function testTombstone() {
  console.log('13) 删除墓碑');
  const d = dir('tombstone');
  const { store } = load({ DATA_DIR: d });
  [0, 1, 2].forEach(function (i) { store.appendLead(lead(i)); });
  const file = path.join(d, 'leads.jsonl');
  const lines0 = rawLines(file);
  const size0 = fs.statSync(file).size;

  const ok = store.deleteLead('LD-1');
  const size1 = fs.statSync(file).size;
  const list = store.readLeads();
  check('删除只追加一行（行数 +1，不整库重写）', ok && rawLines(file) === lines0 + 1,
    '行 ' + lines0 + '→' + rawLines(file));
  check('删除写放大 < 1KB', size1 - size0 > 0 && size1 - size0 < 1024, (size1 - size0) + 'B');
  check('删除后读不到该条', list.length === 2 && !list.some(function (l) { return l.id === 'LD-1'; }),
    'len=' + list.length);
  check('落盘的是墓碑记录（_op:delete）', fs.readFileSync(file, 'utf8').indexOf('"_op":"delete"') >= 0);

  store.appendMerge('LD-1', { note: '删除后补丁' });
  check('删除后再来补丁不会复活', store.readLeads().length === 2, 'len=' + store.readLeads().length);

  const reload = load({ DATA_DIR: d }).store;
  check('重启后墓碑仍生效', reload.readLeads().length === 2 && !reload.readLeads().some(function (l) { return l.id === 'LD-1'; }),
    'len=' + reload.readLeads().length);
  check('删除不存在的 id 返回 false', reload.deleteLead('LD-none') === false);

  /* 轮换边界：墓碑必须先落盘，才能和目标记录一起进归档 */
  const d2 = dir('tombstone-rotate');
  const first = load({ DATA_DIR: d2, LEADS_MAX_BYTES: String(64 * 1024 * 1024) }).store;
  [0, 1, 2].forEach(function (i) { first.appendLead(lead(i)); });
  const sz = fs.statSync(path.join(d2, 'leads.jsonl')).size;
  const s2 = load({ DATA_DIR: d2, LEADS_MAX_BYTES: String(sz - 1) }).store;
  s2.deleteLead('LD-1');
  const all = s2.readAllLeads();
  check('轮换边界删除：墓碑与目标同归档，读时已隐藏', all.length === 2 && !all.some(function (l) { return l.id === 'LD-1'; }),
    'len=' + all.length);
})();

/* ── 14. 恢复 journal：热文件换成功但归档没来得及移走，重启必须补完 ── */
(function testRestoreJournal() {
  console.log('14) 恢复 journal 崩溃补偿');
  const d = dir('restore-journal');
  const archive = path.join(d, 'archive');
  fs.mkdirSync(archive, { recursive: true });
  fs.writeFileSync(path.join(archive, 'leads-old.jsonl'),
    JSON.stringify(lead(1)) + '\n');
  const newText = JSON.stringify(lead(9, 'new@x.cn')) + '\n';
  fs.writeFileSync(path.join(d, 'leads.jsonl'), newText);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(d, 'leads.jsonl'))).digest('hex');
  const backup = path.join(d, 'backup', 'pre-restore-test');
  fs.writeFileSync(path.join(d, 'restore-journal.json'), JSON.stringify({
    phase: 'prepared', temp: path.join(d, '.gone.jsonl'), hash: hash, archiveBackup: backup,
  }));
  const { store } = load({ DATA_DIR: d });
  const done = store.finishPendingRestore();
  check('热文件已是新内容时，启动补完归档移动', done && !fs.existsSync(archive) && fs.existsSync(backup),
    'done=' + done + ' 旧归档=' + (fs.existsSync(archive) ? '在' : '已移') + ' 备份=' + (fs.existsSync(backup) ? '在' : '缺'));

  /* 反向：热文件还是旧的，journal 是上次没来得及 rename 的残留；不能动旧归档 */
  const d2 = dir('restore-journal-old');
  const arch2 = path.join(d2, 'archive');
  fs.mkdirSync(arch2, { recursive: true });
  fs.writeFileSync(path.join(arch2, 'leads-old.jsonl'), JSON.stringify(lead(1)) + '\n');
  fs.writeFileSync(path.join(d2, 'leads.jsonl'), JSON.stringify(lead(2)) + '\n');
  const tmp2 = path.join(d2, '.pending.jsonl');
  fs.writeFileSync(tmp2, JSON.stringify(lead(3)) + '\n');
  fs.writeFileSync(path.join(d2, 'restore-journal.json'), JSON.stringify({
    phase: 'prepared', temp: tmp2, hash: 'not-the-hot-file-hash', archiveBackup: path.join(d2, 'backup', 'never'),
  }));
  const s2 = load({ DATA_DIR: d2 }).store;
  const done2 = s2.finishPendingRestore();
  check('热文件未替换时，清理临时文件且保留旧归档', done2 === false && !fs.existsSync(tmp2) && fs.existsSync(arch2) && !fs.existsSync(path.join(d2, 'restore-journal.json')),
    'done=' + done2 + ' 临时=' + (fs.existsSync(tmp2) ? '在' : '已清') + ' 旧归档=' + (fs.existsSync(arch2) ? '在' : '缺'));
})();

/* ── 15. 损坏的 restore journal：启动必须拒绝，而不是当没有发生 ── */
(function testRestoreJournalBad() {
  console.log('15) 损坏 restore journal 拒绝启动');
  const d = dir('restore-journal-bad');
  fs.writeFileSync(path.join(d, 'restore-journal.json'), '{not json');
  const { store } = load({ DATA_DIR: d });
  let err = null;
  try { store.init(); } catch (e) { err = e; }
  check('损坏 restore journal 触发 RESTORE_JOURNAL_BAD',
    !!err && err.code === 'RESTORE_JOURNAL_BAD' &&
    fs.existsSync(path.join(d, 'restore-journal.json.bad')), err ? err.code : '未抛错');
})();

await (async function testProjectRotation() {
  console.log('16) 项目提交键跨轮换与重启');
  const d = dir('project-rotate');
  const env = { DATA_DIR: d, LEADS_MAX_BYTES: '1' };
  let instance = load(env);
  const req = { socket: { remoteAddress: '127.0.0.1' }, headers: {} };
  const input = { name: 'Sample', email: 'sample@example.test', kind: 'client', elapsedMs: 9200,
    submissionId: 'archive-project-A', project: { v: 1, market: 'US', flow: 'rent', revision: 0,
      original: 'Demo', facts: { quantity: 2 }, customerConfirmed: true } };
  const a = await instance.contact(input, req);
  const expected = a.body.id;
  const b = await instance.contact({ ...input, submissionId: 'archive-project-B' }, req);
  check('A 已归档，B 在热文件', a.status === 202 && b.status === 202 && instance.store.listArchives().length === 1);
  const retry = await instance.contact(input, req);
  check('归档后的 A 重试编号不变且仅一份', retry.body.id === expected &&
    instance.store.readAllLeads().filter(l => l.submissionId === input.submissionId).length === 1);
  instance = load(env);
  const restart = await instance.contact(input, req);
  check('重启仍返回 A 的原编号', restart.body.id === expected && restart.body.replayed === true);
  const conflict = await instance.contact({ ...input, message: 'Different scope' }, req);
  check('归档提交键异文返回冲突', conflict.status === 409 && conflict.body.code === 'SUBMISSION_CONFLICT');

  let reads = 0;
  const read = fs.readFileSync;
  fs.readFileSync = function (file, ...args) {
    if (typeof file === 'string' && file.startsWith(d) && file.endsWith('.jsonl')) reads++;
    return read.call(this, file, ...args);
  };
  try {
    for (let i = 0; i < 12; i++) await instance.contact(input, req);
    check('热索引重试不重新扫描 JSONL', reads === 0, '日志读盘次数=' + reads);
  } finally { fs.readFileSync = read; }

  check('删除热项目 B', instance.store.deleteLead(b.body.id));
  instance = load(env);
  const deleted = await instance.contact({ ...input, submissionId: 'archive-project-B' }, req);
  check('重启仍认识归档墓碑，拒绝复活', deleted.status === 409 && deleted.body.code === 'SUBMISSION_DELETED');
})();

const failed = results.filter((r) => !r.pass);
console.log('—'.repeat(52));
console.log((failed.length ? '❌ ' : '✅ ') + (results.length - failed.length) + '/' + results.length + ' 条断言通过');
fs.rmSync(BASE, { recursive: true, force: true });
process.exit(failed.length ? 1 : 0);
