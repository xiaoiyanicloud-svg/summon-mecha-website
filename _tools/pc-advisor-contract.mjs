/* 双区验收时读取独立环境录制的合成结果。只消费标准输入，不接触网络及业务目录。 */
import assert from 'node:assert/strict';

const deployments = ['test-cn', 'test-a'];
export async function readComparison(total) {
  const chunks = [];
  let bytes = 0;
  for await (const part of process.stdin) {
    bytes += part.length;
    assert(bytes <= 8 * 1024 * 1024);
    chunks.push(part);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  assert.equal(input.source, 'isolated-synthetic-v1');
  const cases = new Map(input.turns.map(row => [[row.market, row.lang, row.id].join('/'), row]));
  assert.equal(cases.size, total * deployments.length * 3);
  assert.equal(cases.size, input.turns.length);
  for (const market of deployments) {
    const evidence = input.handoffs[market];
    assert.equal(evidence.beforeConsent, 0);
    assert.equal(evidence.afterConsent, 1);
    assert.equal(evidence.notices, 1);
    assert.equal(evidence.orders, 0);
    assert.equal(evidence.forbiddenCalls, 0);
    assert.match(evidence.received.ref, /^[a-f0-9-]{36}$/);
    assert.equal(evidence.received.status, 'received');
    assert.equal(evidence.retried.ref, evidence.received.ref);
    assert.equal(evidence.retried.replayed, true);
    assert.equal(evidence.conflict, 409);
    assert.equal(evidence.limited, 429);
    assert.equal(evidence.modelDeclined, 'local');
    assert.equal(evidence.withdrawn, 'PROJECT_REVIEW_REQUIRED');
    assert([403, 404].includes(evidence.otherRegion));
  }
  return cases;
}

export function compareTurns(index, scenario, lang, legacy) {
  for (const market of deployments) {
    const recorded = index.get([market, lang, scenario.id].join('/'));
    assert.equal(recorded.utterance, scenario[lang]);
    const pc = recorded.response;
    assert.equal(pc.locale, lang);
    assert.equal(pc.flow, legacy.flow);
    assert.equal(pc.draft.customer_confirmed, false);
    assert(!pc.order && !pc.payment && !pc.receipt);
    assert(Array.isArray(pc.next_questions) && pc.next_questions.length <= 2);
    assert(Array.isArray(pc.missing) && Array.isArray(pc.conflicts));
    assert.deepEqual(pc.verification.cards, []); // 两组环境均采用空目录合成样本
    assert.equal(recorded.repeat.session_ref, pc.session_ref);
    assert.equal(recorded.repeat.version, pc.version);
    assert.equal(recorded.repeat.replayed, true);
    const changes = [...new Set([...Object.keys(legacy.confirmed), ...Object.keys(pc.confirmed)])]
      .filter(key => JSON.stringify(legacy.confirmed[key]) !== JSON.stringify(pc.confirmed[key])).sort();
    console.log([market, lang, scenario.id, '待复核差异字段', changes.join(','), '待补项', pc.missing.join(',')].join(' '));
  }
}
