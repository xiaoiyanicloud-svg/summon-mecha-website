import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { seedConversion } from './advisor-conversion-fixture.mjs';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-advisor-metrics-'));
const metricsDir = path.join(directory, 'advisor-metrics');
const password = 'advisor-metrics-local-fixture';
const day = new Date().toISOString().slice(0, 10);
const dayFile = path.join(metricsDir, day + '.jsonl');
const fixture = { event: 'start', v: 1, session: randomUUID(), flow: 'events', market: 'US', entry: 'free' };
let child, base, logs = '';

async function start(enabled = '1') {
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  base = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DATA_DIR: directory,
      ADVISOR_METRICS_ENABLED: enabled, ADMIN_PASSWORD: password, CONTACT_RATE_MAX: '50',
      TRUST_PROXY: '0', OFFSITE_DIR: '', NOTIFY_WEBHOOK_URL: '', LLM_API_KEY: '', MAIN_AI_TOKEN: '', MAIN_AI_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', data => { logs += data; });
  child.stderr.on('data', data => { logs += data; });
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(base + '/api/health')).ok) return; } catch {}
    await delay(75);
  }
  throw new Error('Local metrics fixture did not start');
}

async function stop() {
  if (!child || child.exitCode !== null || child.signalCode) return;
  child.kill();
  await once(child, 'exit');
}

function post(route, data, headers = {}) {
  return fetch(base + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
}

function event(body = fixture, headers) { return post('/api/advisor/events', body, headers); }
function stored() { return fs.readFileSync(dayFile, 'utf8').trim().split('\n').map(JSON.parse); }

try {
  await start('0');
  assert.equal((await (await fetch(base + '/api/settings')).json()).capabilities.consultationMetrics, false);
  assert.equal((await event()).status, 204);
  assert.equal(fs.existsSync(metricsDir), false);
  await stop();

  fs.mkdirSync(metricsDir);
  const expired = path.join(metricsDir, '2001-01-01.jsonl');
  fs.writeFileSync(expired, '{}\n');
  await start();
  assert.equal((await (await fetch(base + '/api/settings')).json()).capabilities.consultationMetrics, true);
  assert.equal((await event()).status, 204);
  assert.equal((await event()).status, 204);
  assert.equal(fs.existsSync(expired), false);
  assert.equal(stored().length, 1);
  assert.notEqual(stored()[0].session, fixture.session);
  for (const key of ['original', 'email', 'streetAddress', 'apiKey', 'test', 'project']) {
    assert.equal((await event({ ...fixture, [key]: 'PRIVATE-FIXTURE' })).status, 400, key);
  }
  assert.equal((await event({ ...fixture, event: 'won' })).status, 400);
  assert.equal((await event({ ...fixture, event: 'submitted' })).status, 400);
  assert.equal((await event({ ...fixture, event: 'impression', entry: 'card', card: 'fake-card' })).status, 400);
  assert.equal((await event({ ...fixture, session: randomUUID() }, { origin: 'https://another.example.test' })).status, 403);
  assert.equal((await event({ ...fixture, session: randomUUID() }, { 'sec-fetch-site': 'same-site' })).status, 403);
  assert.equal((await event({ ...fixture, session: randomUUID() }, { 'sec-gpc': '1' })).status, 204);
  assert.equal((await event({ ...fixture, session: randomUUID() }, { dnt: '1' })).status, 204);
  assert.equal((await event({ ...fixture, session: randomUUID() }, { 'user-agent': 'HeadlessChrome' })).status, 204);
  assert.equal((await event({ ...fixture, original: 'x'.repeat(1024) })).status, 413);
  assert.equal(stored().length, 1);
  assert.ok(!logs.includes('PRIVATE-FIXTURE'));
  console.log('✓ 默认关闭、最小事件、跨站拦截、隐私选择和禁止伪造成交');

  await stop();
  fs.appendFileSync(dayFile, '{"event":"cut-off"');
  await start();
  assert.equal((await event()).status, 204);
  assert.equal((await event({ ...fixture, event: 'draft' })).status, 204);
  assert.deepEqual(stored().map(row => row.event), ['start', 'draft']);
  const burst = await Promise.all(Array.from({ length: 100 }, () => event()));
  assert.ok(burst.some(response => response.status === 429));
  assert.equal(stored().length, 2);
  console.log('✓ 跨进程重启去重、残行恢复、30 天保留期、本机请求限频');

  await stop();
  fs.renameSync(metricsDir, metricsDir + '-fixture');
  fs.writeFileSync(metricsDir, 'simulate unavailable event directory');
  await start();
  assert.equal((await event()).status, 503);
  const project = {
    name: 'Sample', email: 'metrics-failure@example.test', lang: 'en', kind: 'client',
    elapsedMs: 9000, submissionId: 'metrics-fixture-outage',
    project: { v: 1, original: 'Chicago booth', market: 'US', flow: 'events', revision: 0,
      facts: { city: 'Chicago' }, customerConfirmed: true },
  };
  const contact = (body, session = fixture.session) => post('/api/contact', body, { 'x-sm-advisor-session': session });
  const response = await contact(project);
  assert.equal(response.status, 202);
  assert.ok((await response.json()).id);
  console.log('✓ 采集目录不可用时仍真实建单');
  await stop();

  fs.unlinkSync(metricsDir);
  fs.renameSync(metricsDir + '-fixture', metricsDir);
  await start();
  // The earlier success is counted only when its persisted receipt can be linked.
  assert.equal((await contact(project)).status, 202);
  assert.equal((await contact(project)).status, 202);
  const second = { ...project, submissionId: 'metrics-fixture-second' };
  assert.equal((await contact(second)).status, 202);
  assert.equal((await contact({ ...project, submissionId: 'metrics-fixture-spam', website: 'fixture' })).status, 202);
  assert.equal((await contact({ ...project, submissionId: 'metrics-fixture-unlinked' }, randomUUID())).status, 202);
  assert.equal((await contact({ name: project.name, email: 'direct@example.test', message: 'direct fixture', kind: 'client' })).status, 202);
  assert.equal(stored().filter(row => row.event === 'start').length, 1);
  const linked = stored().filter(row => row.event === 'submitted');
  assert.equal(linked.length, 2);
  assert.equal(new Set(linked.map(row => row.session)).size, 1);
  assert.equal(new Set(linked.map(row => row.project)).size, 2);
  assert.ok(!fs.readFileSync(dayFile, 'utf8').includes(project.email));
  console.log('✓ 真实项目回执、同会话两项目、重试去重，排除独立直联、垃圾和无会话记录');

  const report = '/api/admin/advisor/conversion';
  assert.equal((await fetch(base + report)).status, 401);
  const auth = await post('/api/admin/login', { password });
  const cookie = auth.headers.get('set-cookie').split(';')[0];
  await seedConversion(base, cookie);
  const get = async query => {
    const r = await fetch(base + report + query, { headers: { cookie } });
    assert.ok(r.ok, query);
    const body = await r.json();
    assert.ok(!/PRIVATE-CONVERSION|@example|projectFingerprint|ipHash|LD-[a-z0-9]/.test(JSON.stringify(body)));
    return body;
  };
  const us = await get('?market=US&flow=retail');
  assert.equal(us.projects.total, 10);
  assert.deepEqual(us.projects.quotable, { percent: 50, numerator: 5, denominator: 10 });
  assert.deepEqual(us.projects.quoted, { percent: 40, numerator: 4, denominator: 10 });
  assert.deepEqual(us.projects.won, { percent: 25, numerator: 1, denominator: 4 });
  assert.equal(us.projects.firstContact.samples, 1);
  assert.ok(us.projects.pending.some(item => item.key === 'vendor'));
  assert.deepEqual(us.projects.closures, [{ key: 'budget', count: 1 }]);
  assert.deepEqual(us.model, { turns: 1, calls: 0, fallback: 0 });
  assert.deepEqual([us.funnel.started, us.funnel.viewed, us.funnel.confirmed, us.funnel.submitted, us.funnel.linkedProjects], [4, 3, 2, 1, 2]);
  assert.deepEqual([us.funnel.stoppedAtStart, us.funnel.stoppedAtDraft, us.funnel.stoppedAtConfirm], [1, 1, 1]);
  assert.equal(us.funnel.byEntry.card.started, 1);
  assert.equal(us.funnel.byEntry.free.started, 3);
  assert.equal((await get('?market=global&flow=retail')).projects.total, 1);
  assert.equal((await get('?flow=education')).projects.won.percent, null);
  assert.equal((await get('?from=2020-01-01&to=2020-01-01')).projects.total, 0);
  assert.equal((await fetch(base + report + '?from=2026-02-30', { headers: { cookie } })).status, 400);
  console.log('✓ 同批项目 5/10、4/10、1/4，日期和市场筛选，会话与建单分列，接口只返回聚合');
} finally {
  await stop();
  fs.rmSync(directory, { recursive: true, force: true });
}
