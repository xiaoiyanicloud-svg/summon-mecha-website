#!/usr/bin/env node
/* restore-regress.mjs — 恢复链路回归（P0-3）
   ─────────────────────────────────────────────────────────────
   这不是"再跑一次 restore-test"，而是把真实 HTTP 导入/导出跑通：
     1. 3000 条热线索 + 1 份归档 → 导出；
     2. 把导出原样导入（body 远大于旧 256KB 上限），断言不重复、不丢；
     3. 导入含 _op:'merge' / _op:'delete' 的补丁包，断言折叠语义；
     4. 非法记录整包 400，且不改变现有数据；
     5. 快照必须含 products.json、有 snapshot.json 完成标记、没有 .partial；
     6. 快照交给 restore-test.mjs，退出码必须为 0。

   用法：
     node _tools/restore-regress.mjs
     node _tools/restore-regress.mjs --leads 150000   # 压 21.9MB 量级
   ───────────────────────────────────────────────────────────── */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argN = process.argv.indexOf('--leads');
const LEADS = argN >= 0 ? (parseInt(process.argv[argN + 1], 10) || 3000) : 3000;
const PORT = 8961 + Math.floor(Math.random() * 30);
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-restore-regress-'));
process.env.DATA_DIR = DATA_DIR;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}

/* 预置：3000 条热记录（约 0.5MB，足以超过旧 256KB 上限） + 1 份归档 */
{
  const lines = [];
  for (let i = 0; i < LEADS; i++) {
    lines.push(JSON.stringify({
      id: 'LD-rr-' + i,
      receivedAt: new Date(Date.now() - (i + 1) * 60000).toISOString(),
      name: 'restore-' + i,
      email: 'rr' + i + '@example.com',
      message: 'restore fixture',
      kind: 'client', lang: 'zh', status: 'new', spam: false, source: 'restore-regress',
    }));
  }
  fs.writeFileSync(path.join(DATA_DIR, 'leads.jsonl'), lines.join('\n') + '\n');
  const arch = path.join(DATA_DIR, 'archive');
  fs.mkdirSync(arch, { recursive: true });
  fs.writeFileSync(path.join(arch, 'leads-2026-01-01T00-00-00.jsonl'),
    JSON.stringify({ id: 'LD-arch-rr', receivedAt: '2026-01-01T00:00:00.000Z', email: 'arch@example.com', name: 'archived' }) + '\n');
  fs.writeFileSync(path.join(DATA_DIR, 'settings.json'), JSON.stringify({ site: { name: 'restore' } }));
  fs.writeFileSync(path.join(DATA_DIR, 'rules.json'), JSON.stringify([]));
  fs.writeFileSync(path.join(DATA_DIR, 'solutions.json'), JSON.stringify([]));
  fs.writeFileSync(path.join(DATA_DIR, 'products.json'), JSON.stringify({ products: [{
    id: 'P-rr-1',
    name: { zh: '恢复测试商品', en: 'Restore fixture product', ja: '復元テスト商品' },
    scenarios: ['测试', 'restore'],
    qty: '×1',
    scene: { zh: '测试场景', en: 'Test scene', ja: 'テストシーン' },
    deploy: { zh: '即时', en: 'Immediate', ja: '即時' },
    delivery: { zh: '含测试', en: 'Test included', ja: 'テスト込み' },
    dailyRate: null,
    sourceSkuId: null,
  }] }));
}

const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: 'restore-test-pw' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
child.stdout.on('data', (d) => { serverLog += d; });
child.stderr.on('data', (d) => { serverLog += d; });
let exited = null;
child.on('exit', (code, sig) => { exited = { code, sig }; });

async function waitUp(base = BASE) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return true; }
    catch (e) { /* 还没起来 */ }
    await sleep(150);
  }
  return false;
}

async function login(base = BASE) {
  const r = await fetch(base + '/api/admin/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'restore-test-pw' }),
  });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

const require = (await import('node:module')).createRequire(import.meta.url);
const store = require('../server/store');

async function getDump(cookie, base = BASE) {
  const r = await fetch(base + '/api/admin/export', { headers: { cookie } });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { /* 非 JSON 错误页 */ }
  return { status: r.status, body: body, text: text };
}

async function importDump(cookie, payload, base = BASE) {
  const r = await fetch(base + '/api/admin/import', {
    method: 'POST', headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(payload),
  });
  let body = null;
  try { body = await r.json(); } catch (e) { /* 413/断连 */ }
  return { status: r.status, body };
}

try {
  if (!(await waitUp())) throw new Error('服务没起来\n' + serverLog);
  const lg = await login();
  check('后台登录', lg.status === 200 && lg.cookie, 'HTTP ' + lg.status);
  const cookie = lg.cookie;

  const dumpStarted = Date.now();
  const dump = await getDump(cookie);
  const exportMs = Date.now() - dumpStarted;
  const beforeCount = dump.body && Array.isArray(dump.body.leads) ? dump.body.leads.length : -1;
  check('导出为 v3 且含归档记录',
    dump.status === 200 && dump.body && dump.body.version === 3 && beforeCount === LEADS + 1 &&
    dump.body.leadsMeta.archives.length === 1,
    'HTTP ' + dump.status + ' leads=' + beforeCount + ' export=' + exportMs + 'ms archives=' + ((dump.body && dump.body.leadsMeta) || {}).archives);

  const importStarted = Date.now();
  const imp = await importDump(cookie, dump.body);
  const importMs = Date.now() - importStarted;
  check('导出原样导入成功（body > 旧 256KB 上限）',
    imp.status === 200 && imp.body.counts.leads === beforeCount,
    'HTTP ' + imp.status + ' bytes=' + JSON.stringify(dump.body).length + ' import=' + importMs + 'ms counts=' + JSON.stringify(imp.body && imp.body.counts));

  const h1 = await (await fetch(BASE + '/api/health')).json();
  const archDirGone = !fs.existsSync(path.join(DATA_DIR, 'archive'));
  const backupDirs = fs.existsSync(path.join(DATA_DIR, 'backup'))
    ? fs.readdirSync(path.join(DATA_DIR, 'backup')).filter((f) => /^pre-restore-/.test(f))
    : [];
  check('导入后归档已移出读路径，且没有重复总数',
    h1.leads === beforeCount && archDirGone && backupDirs.length === 1,
    'health.leads=' + h1.leads + ' memory=' + h1.memory + ' 旧归档目录=' + (archDirGone ? '已移走' : '仍存在') + ' pre-restore=' + backupDirs.length);

  const dump2 = await getDump(cookie);
  check('导入后再次导出条数一致',
    dump2.status === 200 && dump2.body.leads.length === beforeCount && dump2.body.leadsMeta.archives.length === 0,
    'leads=' + dump2.body.leads.length + ' archives=' + dump2.body.leadsMeta.archives.length);

  const first = dump.body.leads[0];
  const second = dump.body.leads[1];
  const withOps = {
    leads: dump.body.leads.concat([
      { _op: 'merge', id: first.id, patch: { status: 'won', note: 'restore-merge' } },
      { _op: 'delete', id: second.id },
    ]),
  };
  const impOps = await importDump(cookie, withOps);
  const dump3 = await getDump(cookie);
  const merged = dump3.body.leads.find((l) => l.id === first.id);
  const deleted = dump3.body.leads.some((l) => l.id === second.id);
  check('导入识别 merge/delete 并按折叠语义生效',
    impOps.status === 200 && impOps.body.counts.leads === beforeCount - 1 &&
    merged && merged.status === 'won' && merged.note === 'restore-merge' && !deleted,
    'HTTP ' + impOps.status + ' counts=' + JSON.stringify(impOps.body && impOps.body.counts) +
    ' status=' + (merged || {}).status + ' deleted=' + deleted);

  const beforeBad = await getDump(cookie);
  const bad = await importDump(cookie, { leads: [{ id: 'bad-only' }] });
  const afterBad = await getDump(cookie);
  check('非法记录整包 400 且不改现有数据',
    bad.status === 400 && afterBad.body.leads.length === beforeBad.body.leads.length,
    'HTTP ' + bad.status + ' leads ' + beforeBad.body.leads.length + '→' + afterBad.body.leads.length);

  const sample = { name: 'Restore Fixture', email: 'project-restore@example.test', kind: 'client', lang: 'en',
    elapsedMs: 9500, submissionId: 'restore-project-live', project: { v: 1, market: 'US',
      flow: 'skills', revision: 0, original: 'Need G1 narration', facts: { model: 'G1' }, customerConfirmed: true } };
  const removed = { ...sample, submissionId: 'restore-project-deleted' };
  async function submit(payload, base = BASE) {
    const r = await fetch(base + '/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload) });
    return { status: r.status, body: await r.json() };
  }
  const live = await submit(sample);
  const gone = await submit(removed);
  const del = await fetch(BASE + '/api/admin/leads/delete', { method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ id: gone.body.id }) });
  await del.text();
  const kPath = '/api/admin/advisor/knowledge';
  const getKnowledge = async (auth, base = BASE) => {
    const response = await fetch(base + kPath, { headers: { cookie: auth } });
    return response.json();
  };
  const sourceKnowledge = await getKnowledge(cookie);
  const localized = value => ({ zh: value, en: value, ja: value });
  const assessment = { id: 'restore-scene', schema: 1, flow: 'cleaning', cardId: 'cleaning',
    status: 'published', assessmentOnly: true, goal: localized('Restore fixture'), candidateIds: [],
    questions: ['venueArea'], tasks: [], steps: localized(['Inspect floor']),
    exclusions: localized([]), costItems: localized([]), acceptance: localized([]) };
  const savedKnowledge = await fetch(BASE + kPath, { method: 'PUT', headers: { 'Content-Type': 'application/json', cookie },
    body: JSON.stringify({ expectedVersion: sourceKnowledge.knowledge.version, publish: true, knowledge: { scenes: [assessment] } }) });
  await savedKnowledge.text();
  const backup = await getDump(cookie);
  check('备份导出含知识版本及场景', savedKnowledge.ok && backup.body.advisorKnowledge.scenes[0]?.id === assessment.id);
  const project = backup.body.leads.find(row => row.id === live.body.id);
  const tombstone = backup.body.leads.find(row => row.id === gone.body.id);
  check('项目与普通线索混合导出，删除记录仅保留提交键', live.status === 202 && gone.status === 202 &&
    del.ok && project?.recordType === 'project' && tombstone?._op === 'delete' &&
    tombstone.submissionId === removed.submissionId && !tombstone.email);
  const secondDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-restore-project-destination-'));
  const secondPort = PORT + 1000;
  const destination = 'http://127.0.0.1:' + secondPort;
  const secondServer = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, PORT: String(secondPort), DATA_DIR: secondDir,
      ADMIN_PASSWORD: 'restore-test-pw', NOTIFY_WEBHOOK_URL: '', OFFSITE_DIR: '' } });
  try {
    if (!(await waitUp(destination)) || secondServer.exitCode !== null) throw new Error('恢复目标未启动');
    const target = (await login(destination)).cookie;
    const old = await submit(sample, destination);
    let imported = await importDump(target, backup.body, destination);
    for (let attempt = 0; attempt < 30 && imported.status === 409 && /快照/.test(imported.body?.error); attempt++) {
      await sleep(100);
      imported = await importDump(target, backup.body, destination);
    }
    const restored = await submit(sample, destination);
    const deletedRetry = await submit(removed, destination);
    check('新目录恢复替换旧索引，重试返回备份的原项目号', old.body.id !== live.body.id &&
      imported.status === 200 && restored.status === 202 && restored.body.replayed && restored.body.id === live.body.id,
      'import=' + imported.status + ' ' + (imported.body?.error || '') + ' retry=' + restored.status);
    check('恢复后的删除项目拒绝重放', deletedRetry.status === 409 && deletedRetry.body.code === 'SUBMISSION_DELETED');
    const restoredKnowledge = await getKnowledge(target, destination);
    check('知识资料恢复后活跃版本和内容一致', restoredKnowledge.active.version === backup.body.advisorKnowledge.version &&
      restoredKnowledge.active.scenes[0]?.steps.en[0] === 'Inspect floor');
    const legacyImport = await importDump(target, { settings: { legacy: true } }, destination);
    check('旧备份未带知识资料时保留现有版本', legacyImport.status === 200 &&
      (await getKnowledge(target, destination)).active.version === restoredKnowledge.active.version);
    const badKnowledge = { ...backup.body.advisorKnowledge, scenes: [{ ...assessment, candidateIds: ['unknown'] }] };
    const rejectedKnowledge = await importDump(target, { advisorKnowledge: badKnowledge }, destination);
    check('引用不存在的资料包被拒且旧版保留', rejectedKnowledge.status === 400 &&
      (await getKnowledge(target, destination)).active.version === restoredKnowledge.active.version);
    const file = path.join(secondDir, 'leads.jsonl');
    const bytes = fs.readFileSync(file);
    const badShape = { ...project, project: { ...project.project, facts: { quantity: -1 } } };
    const collision = { ...project, id: 'LD-CONFLICT' };
    const badProject = await importDump(target, { leads: [badShape] }, destination);
    const badKey = await importDump(target, { leads: [project, collision] }, destination);
    check('无效项目和冲突提交键整批拒绝，旧数据逐字节未改动', badProject.status === 400 && badKey.status === 400 &&
      bytes.equals(fs.readFileSync(file)));
  } finally {
    if (secondServer.exitCode === null && secondServer.signalCode === null) {
      const exited = once(secondServer, 'exit');
      secondServer.kill();
      await exited;
    }
    fs.rmSync(secondDir, { recursive: true, force: true });
  }

  /* 快照：先杀服务，避免并发写；父进程直接用同一个 DATA_DIR 调 store */
  child.kill();
  await sleep(300);
  const snap = await store.snapshotData();
  const markerFile = path.join(snap.dir, 'snapshot.json');
  let marker = {};
  try { marker = JSON.parse(fs.readFileSync(markerFile, 'utf8')); } catch (e) { /* 半份/忙 */ }
  const backups = fs.readdirSync(path.join(DATA_DIR, 'backup'));
  const partials = backups.filter((f) => f.endsWith('.partial'));
  check('快照含 products.json、完成标记且无 .partial',
    !!snap.dir && fs.existsSync(markerFile) && fs.existsSync(path.join(snap.dir, 'products.json')) &&
    marker.complete === true && partials.length === 0,
    'dir=' + path.basename(snap.dir) + ' skipped=' + snap.skipped + ' products=' + fs.existsSync(path.join(snap.dir, 'products.json')) +
    ' complete=' + marker.complete + ' partial=' + partials.length);

  check('快照文件含原知识版本', JSON.parse(fs.readFileSync(path.join(snap.dir, 'advisor-knowledge.json'), 'utf8')).version === backup.body.advisorKnowledge.version);
  const rt = spawnSync(process.execPath, [path.join(ROOT, '_tools', 'restore-test.mjs'), snap.dir], {
    cwd: ROOT, env: { ...process.env, DATA_DIR }, encoding: 'utf8',
  });
  check('快照通过 restore-test.mjs（merge/delete 语义）',
    rt.status === 0, 'exit=' + rt.status + ' ' + (rt.stdout || '').trim().split('\n').slice(-1)[0]);
} catch (e) {
  console.error('❌ ' + e.message);
  if (e.stack) console.error(e.stack.split('\n').slice(0, 4).join('\n'));
  if (serverLog) console.error('--- 服务端最后输出 ---\n' + serverLog.slice(-1500));
  results.push({ name: 'exception', ok: false });
} finally {
  if (exited === null) child.kill();
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
}

const failed = results.filter((r) => !r.ok);
console.log('—'.repeat(44));
console.log(failed.length === 0
  ? '✅ 恢复回归全部 ' + results.length + ' 项通过（' + LEADS + ' 条热线索）'
  : '❌ ' + failed.length + '/' + results.length + ' 项失败：' + failed.map((f) => f.name).join(' / '));
process.exit(failed.length ? 1 : 0);
