/* 从公开咨询使用的真实服务函数验证业务不变量。只用临时目录与合成数据。 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-advisor-'));
Object.assign(process.env, { DATA_DIR: dir, MAIN_AI_URL: '', MAIN_AI_TOKEN: '', RECOMMEND_PROVIDER: 'local',
  LLM_API_KEY: '', NOTIFY_WEBHOOK_URL: '' });
const recommend = require('../server/recommend');
const { runTurn, mount } = require('../server/advisor');
const { runEval } = require('../server/advisor/eval');
const { save } = require('../server/advisor/knowledge');
try {
  const kb = save({
    skills: [{ id: 'g1', model: 'G1', task: 'wave', evidence: 'PRIVATE_TEST', status: 'published' }],
    coverage: [{ id: 'cv', city: 'Miami', providerName: 'PRIVATE_TEST', status: 'published' }],
    schedules: [{ id: 's', city: 'Miami', model: 'H1', date: '2020-01-01', availableUnits: 10, status: 'published' }],
    rates: [{ id: 'r', city: 'Miami', model: 'H1', label: 'PRIVATE_TEST', amountMinor: 100000, currency: 'USD', unit: 'day', status: 'published' }],
  });
  for (const lang of ['zh', 'en', 'ja']) {
    const msg = { lang, market: 'US', flow: 'warehouse', facts: { city: 'Miami', model: 'G1', taskGoal: 'carry boxes',
      quantity: 2, rawDate: '2030-02-10', durationDays: 3 }, adminSimulation: true };
    const d = await runTurn(msg);
    assert.equal(d.knowledgeVersion, kb.version);
    assert.equal(Object.values(d.verification).some(Boolean), false, '禁止跨任务、跨机型核验');
    assert.equal(d.draft.referenceEstimate, null);
    assert.ok(d.draft.steps.length && d.draft.pending.length && !d.trace);
    assert.doesNotMatch(JSON.stringify(d), /PRIVATE_TEST|"evidence":|costMinor|providerContact/);
    const match = await runTurn(msg, { catalog: [{ sku: 'G1', id: 'p1' }] });
    assert.equal(match.verification.catalogMatched, true);
    assert.ok(!match.draft.options.some(o => o.verified), '目录命中不代表可交付');
    const diagnostic = await runTurn(msg, { adminSimulation: true, forceLocal: true });
    assert.ok(diagnostic.trace.length, '后台可用诊断记录');
    for (const need of ['纽约商场开业需要10台机器人，租3天', '已有 G1，只要展会软件', '']) {
      for (let pass = 0; pass < 2; pass++) {
        const result = await recommend({ need, lang });
        assert.equal(result.source, 'rules');
        assert.equal(result.mode, 'assessment');
        assert.ok(['robot', 'scene', 'deploy', 'delivery'].every(k => result[k][lang]));
        assert.doesNotMatch(JSON.stringify(result), /×2|展台皮肤|MISSING-SKU|USD 1/);
      }
    }
  }
  for (const [text, currency, amount, basis] of [
    ['USD 500 per day', 'USD', 50000, 'daily'],
    ['总预算八千美元', 'USD', 800000, 'total'],
    ['総予算 15,000 円', 'JPY', 15000, 'total'],
    ['每天 500.25 美元，另计差旅', 'USD', 50025, 'daily'],
    ['预算待定', undefined, undefined, 'undecided'],
  ]) {
    const first = await runTurn({ original: text });
    const follow = await runTurn({ utterance: text, answer: { field: 'budget', value: text } });
    const budget = follow.confirmed.budget;
    assert.equal(budget.currency, currency, text);
    assert.equal(budget.amountMinor, amount);
    assert.equal(budget.basis, basis);
    assert.deepEqual({ ...first.confirmed.budget, original: text }, budget);
    if (text.includes('差旅')) assert.deepEqual(budget.exclusions, ['travel']);
  }
  for (const text of ['500', '¥500', 'USD 500', 'USD 500 or CNY 700', 'USD -500 total']) {
    const d = await runTurn({ flow: 'rent', utterance: text, answer: { field: 'budget', value: text } });
    assert.ok(d.missing.includes('budget'), text);
    assert.ok(!d.confirmed.budget || d.confirmed.budget.basis === 'unspecified');
  }
  for (const text of ['-2 台', '1.5 台', '8 days', '30 students', '-2 robots', '1.5 robots']) {
    assert.equal((await runTurn({ original: text })).confirmed.quantity, undefined, text);
  }
  const bad = { status: 400 };
  for (const [field, value] of [['quantity', -2], ['quantity', 0], ['quantity', 1.2], ['quantity', '2'],
    ['quantity', 1001], ['budget', { currency: 'XXX', amountMinor: 500, basis: 'daily' }],
    ['budget', { status: 'specified', currency: 'USD', amountMinor: 250, basis: 'daily', verified: true }],
    ['city', ['Paris']], ['ownership', 'maybe'], ['taskGoal', { verified: true }], ['verified', true]]) {
    await assert.rejects(runTurn({ facts: { [field]: value } }), bad, 'facts.' + field);
    await assert.rejects(runTurn({ answer: { field, value } }), bad, 'answer.' + field);
  }
  for (const body of [{ original: '返'.repeat(2001) }, { utterance: 'A'.repeat(2001) },
    { answer: { field: 'city', value: 'x'.repeat(2001) } }, { facts: [] }, { answer: [] }]) {
    await assert.rejects(runTurn(body), bad);
  }
  const boundary = await runTurn({ original: '返'.repeat(2000), facts: { quantity: 1000 } });
  assert.equal(boundary.confirmed.quantity, 1000);
  const server = http.createServer((req, res) => mount(req, res, req.url));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const post = async body => {
      const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/advisor/turn',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      await r.json();
      return r.status;
    };
    const json = JSON.stringify({ original: '三语 ✅', lang: 'ja' });
    const exact = json + ' '.repeat(16384 - Buffer.byteLength(json));
    assert.equal(await post(exact), 200);
    assert.equal(await post(exact + ' '), 413);
    assert.equal(await post(JSON.stringify({ answer: { field: 'quantity', value: -2 } })), 400);
  } finally {
    server.close();
  }
  assert.ok(!fs.existsSync(path.join(dir, 'leads.jsonl')));
  const evalResult = runEval();
  assert.ok(evalResult.total >= 80);
  assert.equal(evalResult.failed, 0);
  console.log('✓ 小召公开咨询回归通过，含原始评测 ' + evalResult.passed + '/' + evalResult.total);
} finally {
  await recommend.shutdown();
  fs.rmSync(dir, { recursive: true, force: true });
}
