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
const { FLOW_ORDER, Q_BANK } = require('../server/advisor/questions');
const { ALLOWED_FACTS } = require('../server/advisor/facts');
const { lookupCatalogModel } = require('../server/advisor/planner');
const { save } = require('../server/advisor/knowledge');
try {
  // 首页示例会直接发起咨询。用实际词典回放，防止改文案后问错场景或凭空指定机型。
  const copy = require('../server/dochead').loadDict();
  for (const lang of ['zh', 'en', 'ja']) {
    for (const [key, flow, city, quantity, days] of [
      ['summon.s1', 'retail', 'New York', 1, 2],
      ['summon.s2', 'hospitality', 'Dubai', undefined, undefined],
      ['summon.s3', 'events', 'Berlin', 1, 3],
    ]) {
      const original = copy[lang][key];
      const result = await runTurn({ lang, original, utterance: original, market: 'global' });
      const facts = result.confirmed;
      assert.deepEqual([result.flow, facts.city, facts.quantity, facts.durationDays, facts.model],
        [flow, city, quantity, days, undefined], lang + ' ' + key);
    }
  }
  console.log('✓ 三语首页 9 条示例的场景、城市、台数、天数和机型通过');

  const productRows = Array.from({ length: 1000 }, (_, i) => ({
    id: 'product-' + (i + 1), sku: 'sku-' + (i + 1), name: { zh: '设备' + (i + 1), en: 'Robot ' + (i + 1), ja: '機材' + (i + 1) },
  }));
  productRows[6].aliases = ['test alias'];
  productRows[6].name.en = 'Shared name';
  productRows[999].name.en = 'Shared name';
  assert.equal(lookupCatalogModel(productRows, ' test alias ').product.id, 'product-7');
  assert.equal(lookupCatalogModel(productRows, 'SKu-1000').product.id, 'product-1000');
  assert.equal(lookupCatalogModel(productRows, '機材1000').product.id, 'product-1000');
  assert.ok(lookupCatalogModel(productRows, 'Shared name').ambiguous);
  assert.equal(lookupCatalogModel(productRows, undefined).product, null);
  productRows[999].visible = false;
  assert.equal(lookupCatalogModel(productRows, 'sku-1000').product, null);
  assert.equal(lookupCatalogModel([{ id: 'g1p', sku: 'G1 Pro' }], 'G1').product, null);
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
  const corrections = {
    zh: ['两台改十台', '改成十分钟，不跳舞', '型号从 G1 改成 H1', '不是纽约，改到芝加哥', '芝加哥或纽约，待确认'],
    en: ['Change two robots to ten.', 'Make it ten minutes, no dancing.', 'Change model from G1 to H1.',
      'Not New York, switch to Chicago.', 'Chicago or New York, TBD'],
    ja: ['2台から10台に変更。', '10分間に変更、ダンスなし。', 'G1からH1に変更。',
      'ニューヨークではなくシカゴに変更。', 'シカゴまたはニューヨーク、未定'],
  };
  for (const [lang, [qty, act, model, city, uncertain]] of Object.entries(corrections)) {
    let d = await runTurn({ lang, flow: 'events', facts: { quantity: 2, city: 'New York', state: 'NY', actMinutes: 5, durationDays: 3,
      model: 'G1', firmware: '1.0', exclusions: ['travel'] } });
    async function revise(utterance) {
      d = await runTurn({ lang, flow: d.flow, facts: d.confirmed, utterance });
      return d;
    }
    await revise(qty);
    assert.equal(d.confirmed.quantity, 10, lang + ' quantity');
    assert.ok(d.invalidated.includes('schedule'));
    await revise(act);
    assert.equal(d.confirmed.actMinutes, 10);
    assert.equal(d.confirmed.durationDays, 3);
    assert.deepEqual(d.confirmed.exclusions.sort(), ['dancing', 'travel']);
    await revise(model);
    assert.equal(d.confirmed.model, 'H1', lang + ' model');
    assert.equal(d.confirmed.firmware, undefined);
    assert.ok(d.invalidated.includes('skillVerification'));
    await revise(city);
    assert.equal(d.confirmed.city, 'Chicago', lang + ' city');
    assert.equal(d.confirmed.state, 'IL');
    assert.ok(d.invalidated.includes('rateEstimate'));
    await revise(uncertain);
    assert.equal(d.confirmed.city, undefined);
    assert.equal(d.nextQuestions[0].id, 'city');
    assert.ok(!d.nextQuestions[0].label.includes('rateEstimate'));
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
  assert.equal(Object.keys(FLOW_ORDER).length, 17);
  for (const lang of ['zh', 'en', 'ja']) {
    for (const [flow, fields] of Object.entries(FLOW_ORDER)) {
      assert.ok(fields.every(field => ALLOWED_FACTS.has(field) && Q_BANK[field].label[lang]), flow);
      let d = await runTurn({ lang, flow });
      const reached = new Set();
      for (let turn = 2; d.nextQuestions.length && turn <= 18; turn++) {
        assert.ok(d.nextQuestions.length <= 2);
        const head = d.nextQuestions[0];
        assert.ok(!reached.has(head.id), lang + ' ' + flow + ' repeated ' + head.id);
        reached.add(head.id);
        const value = head.id === 'hostCue' ? true : head.options ? head.options[0].value
          : head.id === 'budget' ? 'USD 500 total' : head.type === 'number' ? 2 : 'Test';
        d = await runTurn({ lang, flow, turnCount: turn, facts: d.confirmed, skipped: d.skipped,
          answer: { field: head.id, value } });
        if (turn >= 3) assert.equal(d.stage, 'review');
      }
      assert.equal(d.nextQuestions.length, 0, flow + ' all fields reachable');
    }
  }
  for (const [utterance, expected] of [
    ['拉斯维加斯展位想吸引观众', 'events'], ['Five-minute stage act at a Chicago launch.', 'enterprise'],
    ['所有するG1に二言語案内を追加。', 'skills'], ['秋季课程，30 人，已有两台 Go2', 'education'],
    ['清洁面积 3000 平方米', 'cleaning'],
  ]) {
    const d = await runTurn({ utterance });
    assert.equal(d.flow, expected);
    if (expected === 'skills') assert.ok(!d.missing.includes('quantity') && !d.missing.includes('budget'));
    if (expected === 'education') assert.equal(d.confirmed.quantity, 2);
    if (expected === 'cleaning') assert.equal(d.confirmed.budget, undefined);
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
    { answer: { field: 'city', value: 'x'.repeat(2001) } }, { facts: [] }, { answer: [] },
    { v: 2 }, { revision: -1 }, { revision: 1001 }, { revision: '2' }, { turnCount: 0 },
    { market: 'invalid' }, { flow: 'unknown' }, { lang: 'xx' }]) {
    await assert.rejects(runTurn(body), bad);
  }
  const boundary = await runTurn({ original: '返'.repeat(2000), facts: { quantity: 1000 } });
  assert.equal(boundary.confirmed.quantity, 1000);
  const server = http.createServer((req, res) => mount(req, res, req.url));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const local = 'http://127.0.0.1:' + server.address().port;
    const endpoint = local + '/api/advisor/turn';
    const post = async (body, origin) => {
      const r = await fetch(endpoint,
        { method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body });
      return { status: r.status, data: await r.json(), cors: r.headers.get('access-control-allow-origin') };
    };
    const json = JSON.stringify({ original: '三语 ✅', lang: 'ja' });
    const exact = json + ' '.repeat(16384 - Buffer.byteLength(json));
    assert.equal((await post(exact)).status, 200);
    assert.equal((await post(exact + ' ')).status, 413);
    assert.equal((await post('{')).status, 400);
    assert.equal((await post(JSON.stringify({ answer: { field: 'quantity', value: -2 } }))).status, 400);
    assert.equal((await post(JSON.stringify({ v: 2 }))).status, 400);
    assert.deepEqual({ status: (await post('{}', 'https://other.example')).status,
      nullOrigin: (await post('{}', 'null')).status, canRead: (await post('{}', 'https://other.example')).cors },
    { status: 403, nullOrigin: 403, canRead: null });
    assert.equal((await fetch(endpoint)).status, 405);
    assert.equal((await fetch(endpoint, { method: 'OPTIONS', headers: { Origin: local } })).status, 204);
    for (const lang of ['zh', 'en', 'ja']) {
      const r = await post(JSON.stringify({ v: 1, lang, revision: 4 }), local);
      assert.equal(r.status, 200);
      assert.equal(r.data.revision, 4);
      assert.equal(r.data.lang, lang);
    }
    let limited = false;
    for (let i = 0; i < 41; i++) {
      if ((await post('{}')).status === 429) { limited = true; break; }
    }
    assert.ok(limited, '超过当前 IP 的限频后返回 429');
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
