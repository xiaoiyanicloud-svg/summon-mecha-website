/* Rehearse the operational switches against one isolated website instance. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-advisor-release-'));
const password = 'release-loopback-fixture';
const modelKey = 'release-loopback-model-fixture';
const host = '127.0.0.1';
let calls = 0, providerOffline = false;
const mock = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (req.url !== '/v1beta/openai/chat/completions' || req.headers.authorization !== 'Bearer ' + modelKey) {
    res.writeHead(400).end('{}');
    return;
  }
  assert.equal(JSON.parse(Buffer.concat(chunks)).model, 'release-loopback');
  calls++;
  if (providerOffline) { res.writeHead(503).end('{}'); return; }
  const content = JSON.stringify({ candidates: [{ field: 'city', value: 'Seattle', evidence: 'Seattle' }] });
  res.writeHead(200, { 'Content-Type': 'application/json' })
    .end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] }));
});
mock.listen(0, host);
await once(mock, 'listening');
const mockBase = 'http://' + host + ':' + mock.address().port;
const socket = net.createServer().listen(0, host);
await once(socket, 'listening');
const port = socket.address().port;
await new Promise(resolve => socket.close(resolve));
const base = 'http://' + host + ':' + port;
let child, cookie;

async function request(route, { method = 'GET', body, auth = false } = {}) {
  const response = await fetch(base + route, {
    method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(route + ' returned ' + response.status);
  return response;
}
async function get(route, opt) { return (await request(route, opt)).json(); }
async function start(metrics) {
  child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(port), DATA_DIR: directory, NODE_ENV: 'test', ADMIN_PASSWORD: password,
      ADVISOR_METRICS_ENABLED: metrics, OFFSITE_DIR: '', NOTIFY_WEBHOOK_URL: '', LLM_API_KEY: '', MAIN_AI_URL: '',
      MAIN_AI_TOKEN: '', RECOMMEND_PROVIDER: 'local', TRUST_PROXY: '0' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(base + '/api/health')).ok) break; } catch {}
    await delay(75);
  }
  const login = await request('/api/admin/login', { method: 'POST', body: { password } });
  cookie = login.headers.get('set-cookie').split(';')[0];
}
async function stop() {
  if (!child || child.exitCode !== null || child.signalCode) return;
  child.kill();
  await once(child, 'exit');
}
const turn = extra => get('/api/advisor/turn', { method: 'POST', body: {
  v: 1, flow: 'events', market: 'US', lang: 'en', original: 'Seattle trade show booth', ...extra,
} });
const ai = body => get('/api/admin/ai', { method: 'PUT', auth: true, body });
const publicSettings = () => get('/api/settings');
const contact = body => get('/api/contact', { method: 'POST', body: {
  name: 'Release fixture', email: 'release-fixture@example.test', kind: 'client', lang: 'en', elapsedMs: 9000, ...body,
} });
const project = {
  submissionId: 'release-fixture-project',
  project: { v: 1, flow: 'events', market: 'US', revision: 0,
    original: 'Local project for a Chicago booth', facts: { city: 'Chicago' }, customerConfirmed: true },
};

try {
  await start('1');
  await ai({ advisorMode: 'assisted', advisorApiKey: modelKey, advisorBaseUrl: mockBase + '/v1beta/openai',
    advisorModel: 'release-loopback', advisorPublic: true });
  const consentVersion = (await publicSettings()).capabilities.advisor.consentVersion;
  assert.equal((await turn()).mode, 'local');
  assert.equal(calls, 0);
  const enhanced = await turn({ remoteAllowed: true, consentVersion });
  assert.equal(enhanced.mode, 'assisted');
  assert.equal(enhanced.proposed[0].value, 'Seattle');
  assert.equal(enhanced.confirmed.city, undefined);
  providerOffline = true;
  assert.equal((await turn({ remoteAllowed: true, consentVersion })).mode, 'degraded');
  const report = await get('/api/admin/advisor/conversion?market=US&flow=events', { auth: true });
  assert.deepEqual(report.model, { turns: 3, calls: 2, fallback: 1 });
  assert.ok(!JSON.stringify(report).includes('Seattle'));
  const original = await contact(project);
  assert.equal(original.projectVersion, 1);
  console.log('✓ 回环增强与降级可分辨，默认零出站，合成独立项目真实写入');

  await ai({ advisorPublic: false });
  assert.equal((await publicSettings()).capabilities.advisor, null);
  assert.equal((await turn({ remoteAllowed: true, consentVersion })).mode, 'local');
  assert.equal(calls, 2);
  await ai({ advisorMode: 'local' });
  assert.equal((await turn({ lang: 'ja', original: 'シカゴの展示会' })).confirmed.city, 'Chicago');
  const simple = await turn({ original: 'Connect me with an advisor for a Chicago booth.' });
  assert.equal(simple.stage, 'handoff');
  const direct = await contact({ message: 'Direct handoff fixture', source: 'cta' });
  assert.ok(direct.id && !direct.projectVersion && direct.id !== original.id);
  assert.equal(calls, 2);
  console.log('✓ 关闭公开增强，切换本地，直接人工联系仍可独立入库');

  await stop();
  await start('0');
  const settings = await publicSettings();
  assert.equal(settings.capabilities.advisor, null);
  assert.equal(settings.capabilities.consultationMetrics, false);
  const saved = (await get('/api/admin/leads?filter=project&q=' + original.id, { auth: true })).leads[0];
  assert.equal(saved.id, original.id);
  assert.equal(saved.project.facts.city, 'Chicago');
  const csv = await (await request('/api/admin/leads/export?q=' + original.id, { auth: true })).text();
  assert.ok(csv.includes(original.id) && csv.includes('Chicago'));
  assert.ok(!csv.includes(modelKey));
  const retry = await contact(project);
  assert.equal(retry.id, original.id);
  assert.equal(retry.replayed, true);
  assert.equal(calls, 2);
  console.log('✓ 停用统计并重启后旧项目可查、可导出、重试不重复');
} finally {
  await stop();
  mock.closeAllConnections?.();
  await new Promise(resolve => mock.close(resolve));
  fs.rmSync(directory, { recursive: true, force: true });
}
