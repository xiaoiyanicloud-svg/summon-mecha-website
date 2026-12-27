/* 客户确认字段的唯一允许列表。HTTP 和持久化可共用，不接受服务端核验结论。 */
'use strict';

const text = max => value => typeof value === 'string' && !!value.trim() && value.length <= max && !value.includes('\0');
const count = max => value => Number.isSafeInteger(value) && value > 0 && value <= max;
const oneOf = (...choices) => value => choices.includes(value);
const list = valid => value => Array.isArray(value) && value.length <= 16 && value.every(valid);
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);

function validBudget(value) {
  if (!record(value)) return false;
  const keys = Object.keys(value);
  if (value.original !== undefined && !text(2000)(value.original)) return false;
  if (value.status === 'undecided') {
    return value.basis === 'undecided' && keys.every(k => ['status', 'basis', 'original'].includes(k));
  }
  return keys.every(k => ['status', 'currency', 'amountMinor', 'basis', 'exclusions', 'original'].includes(k)) &&
    value.status === 'specified' && count(Number.MAX_SAFE_INTEGER)(value.amountMinor) &&
    ['USD', 'CNY', 'JPY', 'EUR', 'SGD', 'AED', 'SAR'].includes(value.currency) &&
    ['total', 'daily', 'unspecified'].includes(value.basis) &&
    (value.exclusions === undefined || list(oneOf('travel'))(value.exclusions));
}

// 场地、载重等复合问题在现有表单是带单位的说明文字，不能按纯数字参与计算。
const fields = {
  ownership: oneOf('owned', 'rent', 'buy', 'unknown'),
  model: text(120), firmware: text(120), quantity: count(1000), attendees: count(100000),
  city: text(160), state: text(80), country: text(80), market: oneOf('US', 'global'), rawDate: text(160),
  durationDays: count(365), actMinutes: count(1440), budget: validBudget,
  sdkAccess: oneOf('yes', 'none', 'unknown'), hardwareTest: oneOf('available', 'unavailable', 'unknown'),
  hostCue: v => typeof v === 'boolean', contentLangs: list(oneOf('zh', 'en', 'ja', 'bilingual')),
  exclusions: list(oneOf('travel', 'dancing')), serviceOnly: oneOf('training', 'rehearsal', 'narration'),
  taskGoal: text(2000), triggerMode: oneOf('operator_cue', 'voice_cue', 'timer'),
  rehearsalWindow: text(240), venueArea: text(240), floorType: text(120), shifts: text(120),
  studentsCount: count(100000), curriculumGoal: text(500), payloadKg: text(240),
  tasksPerHour: count(100000), elevatorAccess: oneOf('yes', 'no', 'unknown'), aisleWidth: text(120),
};
const ALLOWED_FACTS = new Set(Object.keys(fields));

function invalid(field) {
  const e = new Error('Invalid advisor field: ' + field);
  e.status = 400;
  e.field = field;
  throw e;
}

function validateFacts(facts) {
  if (!record(facts)) invalid('facts');
  for (const key of Object.keys(facts)) {
    if (!ALLOWED_FACTS.has(key)) invalid('facts');
    if (!fields[key](facts[key])) invalid(key);
  }
}

function validateTurn(body) {
  for (const k of ['original', 'utterance']) {
    if (body[k] !== undefined && (typeof body[k] !== 'string' || body[k].length > 2000)) invalid(k);
  }
  if (body.facts !== undefined) validateFacts(body.facts);
  if (body.skipped !== undefined && !list(k => ALLOWED_FACTS.has(k))(body.skipped)) invalid('skipped');
  if (body.answer === undefined) return;
  const answer = body.answer;
  if (!record(answer) || Object.keys(answer).some(k => k !== 'field' && k !== 'value') ||
      !ALLOWED_FACTS.has(answer.field)) invalid('answer');
  if (answer.value === '__skip__') return;
  if (answer.field === 'budget' && text(2000)(answer.value)) return;
  validateFacts({ [answer.field]: answer.value });
}

module.exports = { ALLOWED_FACTS, validateFacts, validateTurn };
