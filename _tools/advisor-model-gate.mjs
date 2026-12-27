/* Model guardrails and compatibility through a loopback server only. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-advisor-model-'));
Object.assign(process.env, { DATA_DIR: dataDir, NODE_ENV: 'test', MAIN_AI_URL: '', MAIN_AI_TOKEN: '',
  LLM_API_KEY: 'fixture-legacy-key-never-send', NOTIFY_WEBHOOK_URL: '', OFFSITE_DIR: '', RECOMMEND_PROVIDER: 'local' });
const config = require('../server/ai-config');
const { validateLlmExtraction, extractWithLlm } = require('../server/advisor/extract-llm');
const { runTurn, publicModelCapability, mount } = require('../server/advisor');
const { CASES, runGuardrailChecks } = require('../server/advisor/eval');
const { extractLocal } = require('../server/advisor/extract-local');
const tag = (field, value, evidence) => ({ field, value, evidence });
const payload = candidates => JSON.stringify({ candidates });
const guarded = (input, items) => validateLlmExtraction(payload(items), input).accepted;
const headers = { 'Content-Type': 'application/json' };
const testSecret = 'fixture-advisor-key-never-store-in-export';
const requests = [];
const mock = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks));
  requests.push({ path: req.url, auth: req.headers.authorization, body });
  const test = req.url.split('/')[1];
  if (test === 'slow') return;
  if (test === 'rate-once' && requests.filter(r => r.path === req.url).length === 1) {
    return res.writeHead(429, { 'Retry-After': '1' }).end('{}');
  }
  const code = { unauth: 401, rejected: 400, unavailable: 503 }[test];
  if (code) return res.writeHead(code).end('{}');
  if (test === 'invalid') return res.writeHead(200, headers).end('{');
  let content = test === 'empty' ? payload([]) : payload([tag('city', 'Seattle', 'Seattle')]);
  if (test === 'matrix') {
    const text = JSON.parse(body.messages[1].content).utterance;
    const facts = extractLocal(text).facts;
    const fields = ['ownership', 'model', 'quantity', 'city', 'rawDate', 'durationDays', 'actMinutes', 'budget'];
    content = payload(fields.filter(field => facts[field] !== undefined).slice(0, 3)
      .map(field => tag(field, facts[field], text)).concat(tag('verified', true, text)));
  }
  res.writeHead(200, headers).end(JSON.stringify({ choices: [{
    finish_reason: test === 'truncated' ? 'length' : 'stop', message: { content },
  }] }));
});
const service = http.createServer((req, res) => { if (!mount(req, res, req.url)) res.writeHead(404).end(); });
await Promise.all([mock, service].map(server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve))));
const mockBase = 'http://127.0.0.1:' + mock.address().port;
const serviceBase = 'http://127.0.0.1:' + service.address().port;
function configure(test, overrides = {}) {
  return config.save({
    advisorMode: 'assisted', advisorBaseUrl: mockBase + '/' + test + '/v1beta/openai',
    advisorApiKey: testSecret, advisorModel: 'gemini-fixture', advisorPublic: false, ...overrides,
  });
}
const raw = { v: 1, lang: 'en', flow: 'events', original: 'We have a booth in Seattle.', remoteAllowed: true };
const call = (details = {}) => extractWithLlm({ text: raw.original, lang: 'en', market: 'US', flow: 'events',
  missingFields: ['city', 'rawDate'], timeoutMs: 550, ...details });
const actual = async body => {
  const r = await fetch(serviceBase + '/api/advisor/turn', { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal(r.status, 200);
  return r.json();
};
try {
  assert.equal(runGuardrailChecks().filter(item => item.ok).length, 8);
  assert.equal(guarded('Our event is in Seattle.', [tag('city', 'Miami', 'Seattle')]).length, 0);
  assert.equal(guarded('I own a G1, no rental.', [tag('ownership', 'rent', 'rental')]).length, 0);
  assert.equal(guarded('We need 2 robots.', [tag('quantity', 10, '2 robots')]).length, 0);
  assert.equal(guarded('USD 500 per day', [tag('budget', { status: 'specified', currency: 'JPY', amountMinor: 500, basis: 'daily' }, 'USD 500 per day')]).length, 0);
  assert.equal(guarded('Not Chicago. Contact me about the Seattle event.', [tag('city', 'Chicago', 'Chicago')]).length, 0);
  assert.equal(guarded('Seattle event', [tag('city', 'Seattle', 'SEATTLE')]).length, 0);
  assert.equal(guarded('Seattle event', ['sku', 'verified', 'action', 'price'].map(f => tag(f, 'Seattle', 'Seattle'))).length, 0);
  assert.equal(guarded('Seattle event', [tag('city', 'Seattle', 'Seattle')])[0].value, 'Seattle');
  console.log('✓ M01 八项原防护和 Seattle、否定、数字与币种反例');

  config.save({ advisorMode: 'assisted', llmApiKey: 'legacy-admin-fixture', llmBaseUrl: mockBase,
    advisorPublic: true });
  assert.equal(publicModelCapability(), null);
  assert.equal((await actual({ ...raw, consentVersion: 'advisor-extraction-v1' })).mode, 'local');
  assert.equal(requests.length, 0);
  assert.throws(() => config.save({ advisorBaseUrl: 'https://outside.example/v1' }), /无效/);
  assert.throws(() => config.save({ advisorBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai?key=test' }), /无效/);
  const view = configure('good');
  assert.equal(view.hasAdvisorKey, true);
  assert.ok(view.advisorKeyHint.includes('…'));
  assert.doesNotMatch(JSON.stringify(view), /fixture-advisor-key-never-store-in-export|legacy-admin-fixture/);
  assert.equal(publicModelCapability(), null);
  assert.equal((await actual({ ...raw, consentVersion: 'advisor-extraction-v1' })).mode, 'local');
  assert.equal(requests.length, 0);
  console.log('✓ M02 顾问独立密钥、旧链不回落、默认公开禁用、地址校验和脱敏');

  const success = await call();
  assert.equal(success.ok, true);
  assert.equal(success.called, 1);
  assert.equal(requests[0].path, '/good/v1beta/openai/chat/completions');
  assert.equal(requests[0].auth, 'Bearer ' + testSecret);
  assert.equal(requests[0].body.model, 'gemini-fixture');
  assert.equal(requests[0].body.max_tokens, 400);
  assert.equal(requests[0].body.messages.length, 2);
  for (const [test, code] of [
    ['empty', 'LLM_NO_CANDIDATES'], ['truncated', 'LLM_TRUNCATED'], ['unauth', 'LLM_HTTP_401'],
    ['rejected', 'LLM_HTTP_400'], ['unavailable', 'LLM_HTTP_503'], ['slow', 'TIMEOUT'], ['invalid', 'LLM_BAD_RESPONSE'],
  ]) {
    configure(test);
    const count = requests.length;
    const result = await call();
    assert.equal(result.code, code, test);
    assert.equal(requests.length, count + 1);
    assert.ok(result.latencyMs < 5000);
  }
  configure('rate-once', { advisorModel: 'gemini-other-fixture' });
  assert.equal((await call()).code, 'LLM_HTTP_429');
  const count = requests.length;
  assert.equal((await call()).code, 'CIRCUIT_OPEN');
  assert.equal(requests.length, count);
  await delay(1100);
  assert.equal((await call()).ok, true);
  assert.equal(requests.at(-1).body.model, 'gemini-other-fixture');
  configure('slow');
  const controller = new AbortController();
  const pending = call({ signal: controller.signal });
  await delay(80);
  controller.abort();
  assert.equal((await pending).code, 'CANCELLED');
  assert.equal((await call({ signal: controller.signal })).called, 0);
  console.log('✓ M03 Gemini 兼容路径、模型切换、8 类失败、超时、取消和熔断恢复');

  configure('good', { advisorPublic: true });
  const consentVersion = publicModelCapability().consentVersion;
  const before = requests.length;
  for (const input of [{ ...raw }, { ...raw, remoteAllowed: false, consentVersion },
    { ...raw, consentVersion: 'older' }, { ...raw, consentVersion, answer: { field: 'city', value: 'Seattle' } },
    { ...raw, consentVersion, original: 'Connect me with a trade show advisor.' }]) {
    assert.equal((await actual(input)).mode, 'local');
  }
  assert.equal(requests.length, before);
  const assisted = await actual({ ...raw, consentVersion,
    original: 'Seattle booth. Contact alex@example.test or +1 206-555-0199, address: 123 Market Street.' });
  assert.equal(requests.length, before + 1);
  const sent = JSON.stringify(requests.at(-1).body);
  assert.doesNotMatch(sent, /alex@example|555-0199|123 Market Street|companies|catalogVersion/);
  assert.equal(assisted.mode, 'assisted');
  assert.equal(assisted.confirmed.city, undefined);
  assert.equal(assisted.proposed[0].value, 'Seattle');
  assert.ok(!assisted.modelDiagnostics);
  const conflict = await runTurn({ ...raw, consentVersion, facts: { city: 'Chicago' } }, { client: 'other-fixture' });
  assert.equal(conflict.confirmed.city, 'Chicago');
  assert.equal(conflict.conflicts[0].proposed, 'Seattle');
  for (let i = 0; i < 7; i++) await actual({ ...raw, consentVersion });
  const quota = requests.length;
  assert.equal((await actual({ ...raw, consentVersion })).mode, 'local');
  assert.equal(requests.length, quota);
  config.save({ advisorPublic: false });
  const diag = await runTurn(raw, { adminSimulation: true });
  assert.equal(diag.modelDiagnostics.calls, 1);
  assert.equal(diag.modelDiagnostics.code, 'OK');
  assert.equal(diag.modelDiagnostics.environment, 'loopback');
  console.log('✓ 公开选择版本、固定选项、脱敏、候选冲突、额度及诊断数据隔离');

  configure('matrix', { advisorPublic: true });
  const prevIds = { E3: 'E1', A3: 'A1', S3: 'S1', L3: 'L1' };
  const free = new Set(['E2', 'A1', 'S2', 'L2']);
  const groups = { local: { cases: 0, calls: 0, fallback: 0, latency: [] },
    simulated: { cases: 0, calls: 0, fallback: 0, latency: [] } };
  for (const lang of ['zh', 'en', 'ja']) {
    const prior = new Map();
    for (const c of CASES) {
      const prev = prior.get(prevIds[c.id]);
      const body = { v: 1, lang, flow: free.has(c.id) ? undefined : c.flow, market: 'US',
        utterance: c[lang], facts: prev?.confirmed || {}, revision: prev ? prev.revision + 1 : 0 };
      const beforeLocal = requests.length;
      const local = await runTurn(body);
      assert.equal(requests.length, beforeLocal, c.id + ' ' + lang + ' default sent data');
      const enhanced = await runTurn({ ...body, remoteAllowed: true, consentVersion }, { client: 'matrix-' + c.id + '-' + lang });
      const calls = requests.length - beforeLocal;
      assert.ok(calls <= 1 && calls >= 0);
      assert.deepEqual(enhanced.confirmed, local.confirmed, c.id + ' ' + lang + ' model changed a fact');
      assert.equal(enhanced.draft.referenceEstimate, null);
      assert.equal(enhanced.verification.scheduleVerified, false);
      assert.ok(c.check({ st: enhanced, q: enhanced, plan: enhanced }), c.id + ' ' + lang + ' business contract');
      prior.set(c.id, local);
      groups.local.cases++;
      groups.local.latency.push(local.latencyMs);
      groups.simulated.cases++;
      groups.simulated.calls += calls;
      groups.simulated.fallback += Number(enhanced.mode === 'degraded');
      groups.simulated.latency.push(enhanced.latencyMs);
      console.log(c.id + ' ' + lang + ' local=0/' + local.latencyMs + 'ms mock=' + calls + '/' + enhanced.latencyMs +
        'ms ' + enhanced.mode + ' conflicts=' + enhanced.conflicts.length);
    }
  }
  assert.equal(groups.local.cases, 72);
  assert.equal(groups.simulated.cases, 72);
  for (const [type, group] of Object.entries(groups)) {
    const latencies = group.latency.sort((a, b) => a - b);
    console.log(type + ' ' + group.cases + '/72 calls=' + group.calls + ' fallback=' + group.fallback +
      ' p95=' + latencies[Math.ceil(latencies.length * 0.95) - 1] + 'ms');
  }
  configure('unavailable', { advisorPublic: true });
  const recovered = await runTurn({ ...raw, consentVersion }, { client: 'offline-handoff' });
  assert.equal(recovered.mode, 'degraded');
  const contact = require('../server/contact');
  const receipt = await contact({
    name: 'Fixture', email: 'offline-handoff@example.test', kind: 'client', elapsedMs: 9000,
    submissionId: 'model-fallback-fixture', project: { v: 1, flow: 'events', market: 'US', revision: 0,
      original: raw.original, facts: recovered.confirmed, customerConfirmed: true },
  }, { socket: { remoteAddress: '127.0.0.1' }, headers: {} });
  assert.equal(receipt.status, 202);
  assert.ok(receipt.body.id);
  assert.equal(receipt.body.projectVersion, 1);
  console.log('✓ 模拟上游不可用，仍能创建本地项目');
} finally {
  mock.closeAllConnections?.();
  service.closeAllConnections?.();
  await Promise.all([mock, service].map(server => new Promise(resolve => server.close(resolve))));
  fs.rmSync(dataDir, { recursive: true, force: true });
}
