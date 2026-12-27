/* Deterministic scene and verification cases. No provider or production data. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-knowledge-gate-'));
Object.assign(process.env, { DATA_DIR: dir, NOTIFY_WEBHOOK_URL: '', MAIN_AI_URL: '', LLM_API_KEY: '', RECOMMEND_PROVIDER: 'local' });
const { runTurn } = require('../server/advisor');
const knowledge = require('../server/advisor/knowledge');
const now = Date.parse('2030-01-01T17:00:00.000Z');
const product = { id: 'SCRUB-1', sku: 'SCRUB-1', name: { zh: '洗地机', en: 'Scrubber', ja: '床洗浄機' } };
const catalog = [product, { ...product, id: 'SCRUB-2', sku: 'SCRUB-2' }, { ...product, id: 'SCRUB-3', sku: 'SCRUB-3' }];
const i18n = (zh, en = zh, ja = en) => ({ zh, en, ja });
const scene = { id: 'clean-study', schema: 1, status: 'published', flow: 'cleaning', cardId: 'cleaning',
  goal: i18n('地面清洁'), candidateIds: catalog.map(p => p.id), tasks: ['clean-floor'], questions: ['venueArea'],
  steps: i18n(['核对场地面积与地材', '试清'], ['Inspect floor and area', 'Trial clean'], ['床材と面積を確認', '試験清掃']),
  costItems: i18n([]), exclusions: i18n(['不含楼梯']), acceptance: i18n(['试清区验收']) };
const expo = { ...scene, id: 'expo-study', flow: 'events', cardId: 'events', assessmentOnly: true, candidateIds: [],
  steps: i18n(['审核脚本', '进场联排']), acceptance: i18n(['现场排练']) };
const common = { status: 'published', productId: 'SCRUB-1', task: 'clean-floor', providerId: 'vendor-fixture',
  market: 'US', city: 'Chicago', state: 'IL', country: 'US', evidence: 'PRIVATE_EVIDENCE',
  validUntil: '2030-01-20T00:00:00Z', timeZone: 'America/Chicago', providerContact: 'PRIVATE_CONTACT' };
const skill = { ...common, id: 'skill', model: 'SCRUB-1', verifiedBy: 'PRIVATE_ENGINEER', testEnvironment: 'lab',
  firmwareMin: '1.2.0', firmwareMax: '1.4.9', interfaceAuthorized: true };
const coverage = { ...common, id: 'coverage', serviceMode: 'onsite', providerName: 'PRIVATE_SUPPLIER' };
const schedule = { ...common, id: 'schedule', startsOn: '2030-01-02', endsBefore: '2030-01-05', verified: true,
  resourceId: 'RESOURCE_PRIVATE', availableUnits: 2, checkedAt: '2030-01-01T17:00:00.000Z' };
const rate = { ...common, id: 'rate', label: 'Fixture rate', currency: 'USD', unit: 'unit_day', amountMinor: 50000,
  taxIncluded: false, scope: 'Device only', flow: 'cleaning' };
const draft = { scenes: [scene, expo], skills: [skill], coverage: [coverage], schedules: [schedule], rates: [rate] };
const body = { lang: 'zh', flow: 'cleaning', market: 'US', facts: { model: 'SCRUB-1', city: 'Chicago', state: 'IL',
  quantity: 2, durationDays: 3, rawDate: '2030-01-02', firmware: '1.3', taskGoal: 'clean-floor', ownership: 'rent',
  sdkAccess: 'yes', hardwareTest: 'available' } };
function turn(doc, change = {}, products = catalog, flow = body.flow) {
  knowledge.save(doc);
  const facts = { ...body.facts, ...change };
  for (const key of Object.keys(facts)) if (facts[key] === undefined) delete facts[key];
  return runTurn({ ...body, flow, facts }, { catalog: products, knowledge: knowledge.publishedActive(now), now });
}
try {
  const open = await turn(draft, { model: undefined, taskGoal: undefined });
  assert.deepEqual(open.draft.options.map(o => o.id), ['SCRUB-1', 'SCRUB-2']);
  assert.deepEqual((await turn(draft, { model: undefined, taskGoal: undefined })).draft.options, open.draft.options);
  assert.ok(open.draft.options.every(o => o.reason && o.verified === undefined));
  assert.deepEqual((await turn(draft, { model: undefined, taskGoal: undefined }, [catalog[1]])).draft.options.map(o => o.id), ['SCRUB-2']);
  assert.equal((await turn(draft, { model: undefined, taskGoal: undefined, ownership: 'owned' })).draft.options.length, 0);
  assert.equal((await turn(draft, { model: undefined, taskGoal: undefined, ownership: 'unknown' })).draft.options.length, 0);
  const revoked = await turn({ ...draft, scenes: [{ ...scene, status: 'revoked' }, expo] }, { model: undefined, taskGoal: undefined });
  assert.equal(revoked.draft.options.length, 0);
  assert.ok(!revoked.draft.steps.includes('试清'));
  const different = await turn(draft, { model: undefined, taskGoal: undefined }, catalog, 'events');
  assert.equal(different.draft.options.length, 0);
  assert.deepEqual(different.draft.steps, ['审核脚本', '进场联排']);
  assert.equal(open.draft.acceptance, '试清区验收');
  assert.ok(open.draft.exclusions.includes('不含楼梯'));

  const verified = await turn(draft);
  for (const key of ['skillVerified', 'coverageVerified', 'scheduleVerified', 'rateVerified']) assert.equal(verified.verification[key], true, key);
  assert.equal(verified.draft.referenceEstimate.amountMinor, 300000);
  assert.equal(verified.draft.referenceEstimate.isFinalQuote, false);
  assert.doesNotMatch(JSON.stringify(verified), /PRIVATE|RESOURCE_PRIVATE|\"trace\"/);
  for (const facts of [{ taskGoal: 'other-task' }, { firmware: '2.0' }, { sdkAccess: 'none' },
    { hardwareTest: 'unavailable' }, { model: 'SCRUB-2' }]) {
    assert.equal((await turn(draft, facts)).verification.skillVerified, false);
  }
  for (const change of [{ state: 'NY' }, { city: 'Albany' }, { model: 'SCRUB-2' }]) {
    assert.equal((await turn(draft, change)).verification.coverageVerified, false);
  }
  for (const patch of [{ serviceMode: 'remote' }, { validUntil: '2020-01-01' }]) {
    assert.equal((await turn({ ...draft, coverage: [{ ...coverage, ...patch }] })).verification.coverageVerified, false);
  }
  for (const patch of [{ endsBefore: '2030-01-04' }, { availableUnits: 1 }, { timeZone: 'America/New_York' },
    { productId: 'SCRUB-2' }, { checkedAt: '2031-01-01' }, { validUntil: '2020-01-01' }]) {
    assert.equal((await turn({ ...draft, schedules: [{ ...schedule, ...patch }] })).verification.scheduleVerified, false);
  }
  for (const change of [{ quantity: undefined }, { durationDays: undefined }, { rawDate: 'tomorrow' }]) {
    assert.equal((await turn(draft, change)).verification.scheduleVerified, false);
  }
  for (const patch of [{ productId: 'SCRUB-2' }, { unit: 'day' }, { amountMinor: Number.MAX_SAFE_INTEGER },
    { validUntil: '2020-01-01' }]) {
    assert.equal((await turn({ ...draft, rates: [{ ...rate, ...patch }] })).draft.referenceEstimate, null);
  }
  assert.equal((await turn(draft, { ownership: 'owned' })).draft.referenceEstimate, null);
  assert.equal((await turn(draft, { durationDays: undefined })).draft.referenceEstimate, null);
  const yen = await turn({ ...draft, rates: [{ ...rate, currency: 'JPY', amountMinor: 500 }] });
  assert.equal(yen.draft.referenceEstimate.display, 'JPY 3,000');
  console.log('✓ 场景重算、候选隔离、技能、同地覆盖、整段档期、最小单位与公开字段回归通过');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
