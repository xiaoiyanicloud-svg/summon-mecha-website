/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/state.js
   P2 可修订的多轮会话状态机（纯函数，无 IO）。
   规则：
     - 显式修订 / 显式 answer > 既有 confirmed > 本地提取 > 远端候选（冲突进 proposed）；
     - 改型号清固件与旧兼容结论；改城市/市场失效覆盖/费率/档期；改数量/天数失效费用；
       改归属为自有或纯服务失效租赁选项；
     - 未知字段保持缺省，绝不补 0 或默认城市。
   ═══════════════════════════════════════════════════════════ */
'use strict';
const { extractBudget } = require('./extract-local');

const { ALLOWED_FACTS } = require('./facts');

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function sameVal(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sanitizeFacts(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.keys(raw).forEach(function (k) {
    if (!ALLOWED_FACTS.has(k)) return;
    const v = raw[k];
    if (v === undefined || v === null || v === '') return;
    out[k] = clone(v);
  });
  return out;
}

function reduceState({ prevFacts, localExtract, llmExtract, answer, skipped, market }) {
  const confirmed = sanitizeFacts(prevFacts);
  const before = clone(confirmed);
  const proposed = [];
  const conflicts = [];
  const invalidated = [];
  const trace = [];
  const locked = new Set((localExtract && localExtract.lockedFields) || []);
  const revised = new Set((localExtract && localExtract.revisedFields) || []);
  const skippedSet = new Set(Array.isArray(skipped) ? skipped.map(String) : []);

  function markInvalid(key) {
    if (invalidated.indexOf(key) < 0) invalidated.push(key);
  }

  /* 1. 本地提取合并（显式修订优先，锁定字段不覆盖） */
  const localFacts = sanitizeFacts(localExtract && localExtract.facts);
  for (const key of (localExtract && localExtract.ambiguousFields) || []) {
    delete confirmed[key];
    skippedSet.delete(key);
  }
  Object.keys(localFacts).forEach(function (k) {
    if (locked.has(k) && confirmed[k] !== undefined) {
      trace.push({ step: 'state.locked', field: k, kept: confirmed[k] });
      return;
    }
    const nextVal = k === 'exclusions' && Array.isArray(confirmed[k])
      ? Array.from(new Set(confirmed[k].concat(localFacts[k])))
      : localFacts[k];
    if (confirmed[k] === undefined || revised.has(k)) {
      confirmed[k] = nextVal;
      trace.push({ step: revised.has(k) ? 'state.revise' : 'state.local', field: k, value: nextVal });
    } else if (!sameVal(confirmed[k], nextVal)) {
      /* 同一会话内不同城市/预算/台数的显式新输入以最新明确值为准 */
      confirmed[k] = nextVal;
      trace.push({ step: 'state.override', field: k, from: before[k], to: nextVal });
    }
    skippedSet.delete(k);
  });

  /* 2. 客户显式表单回答 answer（最高优先级） */
  if (answer && typeof answer === 'object' && typeof answer.field === 'string' && ALLOWED_FACTS.has(answer.field)) {
    const f = answer.field;
    if (answer.value === '__skip__') {
      skippedSet.add(f);
      trace.push({ step: 'state.skip', field: f });
    } else if (answer.value !== undefined && answer.value !== null && answer.value !== '') {
      const budgetText = f === 'budget' && typeof answer.value === 'string';
      const value = budgetText ? extractBudget(answer.value) : answer.value;
      if (budgetText && value) value.original = answer.value;
      if (value === null) delete confirmed[f];
      else confirmed[f] = clone(value);
      skippedSet.delete(f);
      trace.push({ step: 'state.answer', field: f, value: confirmed[f] });
    }
  }

  /* 3. 远端 LLM 已校验候选（绝不直接覆盖已有 confirmed；冲突进 proposed + conflicts） */
  if (llmExtract && llmExtract.ok && Array.isArray(llmExtract.accepted)) {
    llmExtract.accepted.forEach(function (cand) {
      const f = cand.field;
      if (!ALLOWED_FACTS.has(f)) return;
      if (locked.has(f) && confirmed[f] !== undefined) return;
      if (confirmed[f] === undefined) {
        proposed.push({ field: f, value: clone(cand.value), evidence: cand.evidence });
        trace.push({ step: 'state.llm_propose', field: f, value: cand.value });
      } else if (!sameVal(confirmed[f], cand.value)) {
        conflicts.push({ field: f, confirmed: clone(confirmed[f]), proposed: clone(cand.value), evidence: cand.evidence });
        trace.push({ step: 'state.llm_conflict', field: f });
      }
    });
  }

  /* 4. 依赖失效传播 */
  if (before.model !== undefined && confirmed.model !== before.model) {
    delete confirmed.firmware;
    markInvalid('skillVerification');
    markInvalid('candidateOptions');
  }
  if ((before.city !== undefined && confirmed.city !== before.city)
      || (market && before.market && market !== before.market)) {
    if (localFacts.state === undefined) delete confirmed.state;
    if (localFacts.market === undefined) delete confirmed.market;
    markInvalid('coverage');
    markInvalid('rateEstimate');
    markInvalid('schedule');
  }
  if ((before.quantity !== undefined && confirmed.quantity !== before.quantity)
      || (before.durationDays !== undefined && confirmed.durationDays !== before.durationDays)) {
    markInvalid('costEstimate');
    markInvalid('rateEstimate');
    markInvalid('schedule');
  }
  if ((before.ownership !== 'owned' && confirmed.ownership === 'owned')
      || (!before.serviceOnly && confirmed.serviceOnly)) {
    markInvalid('rentalOptions');
  }

  return {
    confirmed,
    proposed,
    conflicts,
    invalidated,
    skipped: Array.from(skippedSet),
    trace,
  };
}

module.exports = { ALLOWED_FACTS, sanitizeFacts, reduceState };
