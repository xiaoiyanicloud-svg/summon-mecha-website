/* 通过真实联系入口验证项目校验与重试。仅使用隔离数据和回环通知。 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-project-payload-'));
const leads = path.join(dataDir, 'leads.jsonl');
const readLog = () => fs.existsSync(leads) ? fs.readFileSync(leads, 'utf8') : '';
const entries = () => readLog().trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const probe = net.createServer();
const host = '127.0.0.1';
await new Promise(resolve => probe.listen(0, host, resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const base = 'http://' + host + ':' + port;
const notices = [];
const webhook = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  notices.push(JSON.parse(Buffer.concat(chunks)));
  res.writeHead(204).end();
});
await new Promise(resolve => webhook.listen(0, host, resolve));
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, ADMIN_PASSWORD: 'project-test-password',
    NODE_ENV: 'test', CONTACT_RATE_MAX: '100', CONTACT_GLOBAL_MAX: '100',
    MAIN_AI_URL: '', MAIN_AI_TOKEN: '', LLM_API_KEY: '', LLM_BASE_URL: '', RECOMMEND_PROVIDER: 'local',
    NOTIFY_WEBHOOK_URL: 'http://' + host + ':' + webhook.address().port, OFFSITE_DIR: '' },
});
let startup = '';
child.stdout.on('data', chunk => { if (startup.length < 4000) startup += chunk; });
child.stderr.resume();
let passed = 0;
let failed = 0;
async function check(name, test) {
  try { await test(); console.log('  ✓ ' + name); passed++; }
  catch (error) { console.error('  ✗ ' + name + ' · ' + error.message); failed++; }
}
function post(text, stream = false) {
  return new Promise((resolve, reject) => {
    const bytes = Buffer.from(text, 'utf8');
    const headers = { 'Content-Type': 'application/json' };
    if (!stream) headers['Content-Length'] = bytes.length;
    const req = http.request(base + '/api/contact', { method: 'POST', headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks)) }); }
        catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.setTimeout(2500, () => req.destroy(new Error('contact response timed out')));
    if (stream) {
      req.write(bytes.subarray(0, 8192));
      req.end(bytes.subarray(8192));
    } else req.end(bytes);
  });
}
const contact = { name: 'Synthetic Project', email: 'project@example.test', lang: 'en', message: 'Trade show demo',
  kind: 'client', elapsedMs: 9200, source: 'advisor:rent:US' };
const fixture = {
  ...contact, submissionId: 'i02-synthetic-project',
  project: { v: 1, market: 'US', flow: 'rent', cardId: 'rent', revision: 1, original: 'Rent 2 robots in Chicago.',
    facts: { city: 'Chicago', quantity: 2 }, selectedIds: [], pending: [], customerConfirmed: true },
};
const send = obj => post(JSON.stringify(obj));
let caseId = 0;
function sample() {
  const body = JSON.parse(JSON.stringify(fixture));
  body.submissionId += '-' + ++caseId;
  return body;
}
async function rejected(label, edit, field) {
  const body = sample();
  edit(body);
  await check(label, async () => {
    const before = readLog();
    const r = await send(body);
    assert.deepEqual({ status: r.status, unchanged: readLog() === before }, { status: 400, unchanged: true });
    if (field) assert.equal(r.body.field, field);
  });
}
try {
  const start = Date.now();
  while (!startup.includes('SUMMON MECHA server')) {
    if (child.exitCode !== null || Date.now() - start > 8000) throw new Error('临时服务启动失败');
    await delay(50);
  }
  await check('合法项目 202，由服务端重算待补字段', async () => {
    const body = sample();
    body.project.pending = ['Already verified and quoted'];
    const { status, body: receipt } = await send(body);
    assert.equal(status, 202);
    assert.equal(receipt.projectVersion, 1);
    assert.equal(receipt.replayed, false);
    const lead = entries().find(x => x.id === receipt.id);
    assert.equal(lead.recordType, 'project');
    assert.deepEqual(lead.project.facts, body.project.facts);
    assert.deepEqual(lead.project.selectedIds, []);
    assert.deepEqual(lead.project.pending, ['rawDate', 'ownership', 'budget']);
    assert.equal(lead.projectStage, 'needs_info');
    assert.equal(lead.serverSnapshot.serverVerified, false);
    assert.equal(lead.serverSnapshot.quoteMode, 'manual');
  });
  await rejected('只传项目不降级', b => { delete b.submissionId; });
  await rejected('只传提交键不降级', b => { delete b.project; });
  await rejected('非法提交键', b => { b.submissionId = 'short'; });
  await rejected('数组不能作为项目', b => { b.project = []; });
  await rejected('数组不能作为项目事实', b => { b.project.facts = []; }, 'project.facts');
  await rejected('项目不能使用伙伴身份', b => { b.kind = 'partner'; });
  await rejected('项目必须声明客户身份', b => { delete b.kind; });
  await rejected('未知协议版本', b => { b.project.v = 2; });
  await rejected('非法市场', b => { b.project.market = 'unknown'; });
  await rejected('非法流程', b => { b.project.flow = 'unknown'; });
  await rejected('修订号不能为负', b => { b.project.revision = -1; });
  await rejected('卡片编号不能携带对象', b => { b.project.cardId = { id: 'rent' }; }, 'project.cardId');
  await rejected('项目未确认', b => { b.project.customerConfirmed = 'true'; });
  await rejected('空原话需要确认的任务文字', b => { b.project.original = '   '; });
  await rejected('日文原话多于 2000 字符', b => { b.project.original = '機'.repeat(2001); }, 'project.original');
  await rejected('英文原话多于 2000 字符', b => { b.project.original = 'a'.repeat(2001); });
  await rejected('件数不能为负', b => { b.project.facts.quantity = -2; }, 'project.facts.quantity');
  await rejected('伪币种', b => { b.project.facts.budget = { status: 'specified', amountMinor: 50000, currency: 'XYZ', basis: 'daily' }; });
  await rejected('嵌套核验标志', b => { b.project.facts.budget = { status: 'specified', amountMinor: 50000, currency: 'USD', basis: 'daily', verified: true }; });
  await rejected('未知客户事实', b => { b.project.facts.estimate = 1; });
  await rejected('项目内伪造状态', b => { b.project.status = 'won'; });
  await rejected('请求顶层伪造状态', b => { b.projectStage = 'quoted'; });
  await rejected('候选不能携带对象', b => { b.project.selectedIds = [{ id: 'X', verified: true }]; });
  await rejected('候选单项最大长度', b => { b.project.selectedIds = ['X'.repeat(129)]; });
  await rejected('候选最多 20 个', b => { b.project.selectedIds = Array(21).fill('X'); });
  await rejected('待核实项不能携带对象', b => { b.project.pending = [{ verified: true }]; });
  await rejected('待核实项最多 30 个', b => { b.project.pending = Array(31).fill('question'); });
  await rejected('危险属性名', b => { b.project.facts = JSON.parse('{"constructor":{}}'); });

  await check('空原话但有确认任务文字的项目可提交', async () => {
    const body = sample();
    body.project.original = '';
    body.project.facts.taskGoal = 'Explain the exhibit in English';
    assert.equal((await send(body)).status, 202);
  });
  await check('小召真实咨询输出可交给项目提交，预算结构保持一致', async () => {
    const original = '纽约需要租3台机器人，总预算八千美元';
    const enq = await fetch(base + '/api/advisor/turn', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ original, lang: 'zh', market: 'US', flow: 'rent' }),
    });
    assert.equal(enq.status, 200);
    const turn = await enq.json();
    const body = sample();
    body.lang = turn.lang;
    Object.assign(body.project, { original, facts: turn.confirmed, pending: turn.draft.pending });
    const r = await send(body);
    assert.equal(r.status, 202);
    const saved = entries().find(x => x.id === r.body.id);
    assert.equal(saved.project.facts.budget.amountMinor, 800000);
    assert.equal(saved.project.facts.budget.currency, 'USD');
    assert.equal(saved.project.facts.budget.basis, 'total');
  });
  await check('日文原话恰好 2000 字及 6000 字节可提交', async () => {
    const body = sample();
    body.project.original = '機'.repeat(2000);
    assert.equal((await send(body)).status, 202);
    assert.equal(entries().at(-1).project.original, body.project.original);
  });
  await check('整包恰好 16 KiB 可提交，超一个字节的定长和分块请求均 413 且不写入', async () => {
    function padded(body, n) {
      const json = JSON.stringify(body);
      return json + ' '.repeat(n - Buffer.byteLength(json));
    }
    assert.equal((await post(padded(sample(), 16384))).status, 202);
    const before = readLog();
    for (const stream of [false, true]) assert.equal((await post(padded(sample(), 16385), stream)).status, 413);
    assert.equal(readLog() === before, true, '超限不得创建记录');
  });
  await check('普通客户及伙伴旧请求各建一条非项目线索', async () => {
    for (const kind of ['client', 'partner']) {
      const r = await send({ ...contact, kind, email: kind + '@example.test', source: 'contact' });
      assert.equal(r.status, 202);
      const lead = entries().find(x => x.id === r.body.id);
      assert.equal(lead.kind, kind);
      assert.equal(lead.project, undefined);
    }
  });
  await check('坏 JSON 返回 400 且不写入', async () => {
    const before = readLog();
    assert.equal((await post('{"project":')).status, 400);
    assert.equal(readLog() === before, true);
  });
  await check('真实 HTTP 20 路重试只持久化一条，并且只通知一次', async () => {
    const body = sample();
    const responses = await Promise.all(Array.from({ length: 20 }, () => send(body)));
    const id = responses[0].body.id;
    assert.ok(id);
    assert.ok(responses.every(r => r.status === 202 && r.body.id === id));
    assert.equal(responses.filter(r => !r.body.replayed).length, 1);
    assert.equal(entries().filter(row => row.submissionId === body.submissionId).length, 1);
    for (let tries = 0; tries < 50 && !notices.some(n => n.lead.id === id); tries++) await delay(30);
    assert.equal(notices.filter(n => n.lead.id === id).length, 1);

    const replay = await send({ ...body, email: body.email.toUpperCase(), elapsedMs: 12000,
      source: 'different-attribution', referrer: 'https://example.test/other',
      project: { ...body.project, cardId: 'another-card', facts: { quantity: 2, city: 'Chicago' }, pending: ['new pending'],
        catalogVersion: 'old-catalog', knowledgeVersion: 'old-knowledge' } });
    assert.deepEqual(replay, { status: 202, body: { ok: true, id, projectVersion: 1, replayed: true } });
    for (const change of [{ ...body, email: 'other@example.test' },
      { ...body, project: { ...body.project, facts: { ...body.project.facts, quantity: 3 } } }]) {
      const r = await send(change);
      assert.equal(r.status, 409);
      assert.equal(r.body.code, 'SUBMISSION_CONFLICT');
    }
    const second = await send({ ...body, submissionId: body.submissionId + '-another' });
    assert.equal(second.status, 202);
    assert.notEqual(second.body.id, id);
    assert.equal(notices.filter(n => n.lead.id === id).length, 1);
  });
  await check('磁盘写失败不会消耗提交编号，恢复后可原键重试', async () => {
    const saved = leads + '.test-saved';
    const body = { ...sample(), email: 'write-failed@example.test' };
    fs.renameSync(leads, saved);
    fs.mkdirSync(leads);
    try {
      assert.equal((await send(body)).status, 500);
      assert.equal(notices.filter(n => n.lead.email === 'write-failed@example.test').length, 0);
    } finally {
      fs.rmdirSync(leads);
      fs.renameSync(saved, leads);
    }
    const result = await send(body);
    assert.equal(result.status, 202);
    assert.equal(result.body.replayed, false);
    assert.equal(entries().filter(x => x.submissionId === body.submissionId).length, 1);
  });
  await check('已删项目的提交编号拒绝重放', async () => {
    const body = sample();
    const saved = await send(body);
    assert.equal(saved.status, 202);
    fs.appendFileSync(leads, JSON.stringify({ _op: 'delete', id: saved.body.id }) + '\n');
    const replay = await send(body);
    assert.equal(replay.status, 409);
    assert.equal(replay.body.code, 'SUBMISSION_DELETED');
  });
  await check('新项目的过期资料版本或伪造选项须复核且不写入', async () => {
    const before = readLog();
    for (const patch of [{ knowledgeVersion: 'old-knowledge' }, { catalogVersion: 'old-catalog' },
      { selectedIds: ['not-in-current-options'] }]) {
      const body = sample();
      Object.assign(body.project, patch);
      const reply = await send(body);
      assert.equal(reply.status, 409);
      assert.equal(reply.body.code, 'PROJECT_REVIEW_REQUIRED');
      assert.ok(Array.isArray(reply.body.review.options));
      assert.equal(readLog() === before, true);
    }
  });
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exit = once(child, 'exit');
    child.kill();
    await exit;
  }
  await new Promise(resolve => webhook.close(resolve));
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log('项目提交校验 ' + passed + '/' + (passed + failed) + ' 组通过');
if (failed) process.exitCode = 1;
