/* Only complete, published records can support a project verification. */
'use strict';

const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const equal = (a, b) => !!normalize(a) && normalize(a) === normalize(b);
const present = value => !!normalize(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
const CURRENCIES = new Set(['USD', 'CNY', 'JPY', 'EUR', 'SGD', 'AED', 'SAR']);
const DAY = 86400000;

function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const t = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value ? t : NaN;
}

function validZone(timeZone) {
  if (!present(timeZone)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone }); return true; }
  catch (error) { return false; }
}

function semver(value) {
  const s = normalize(value).replace(/^v/, '');
  if (!/^\d{1,6}(?:\.\d{1,6}){0,3}$/.test(s)) return null;
  const parts = s.split('.').map(Number);
  while (parts.length < 4) parts.push(0);
  return parts;
}

function compare(a, b) {
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function between(version, min, max) {
  const found = semver(version), lower = semver(min), upper = semver(max);
  return !!found && !!lower && !!upper && compare(found, lower) >= 0 && compare(found, upper) <= 0;
}

function documented(row, now) {
  return row && row.status === 'published' && present(row.id) && present(row.evidence) &&
    typeof row.validUntil === 'string' && Date.parse(row.validUntil) > now;
}

function evidenceError(kind, row) {
  const required = ['id', 'productId', 'task', 'evidence'];
  if (kind !== 'skills') required.push('providerId', 'city', 'country', 'timeZone');
  if (kind === 'skills') required.push('model', 'testEnvironment', 'verifiedBy');
  if (kind === 'coverage') required.push('providerName');
  if (kind === 'schedules') required.push('resourceId', 'checkedAt');
  if (kind === 'rates') required.push('label', 'scope', 'flow');
  for (const field of required) {
    if (!present(row[field]) || row[field].length > (field === 'evidence' ? 1000 : 240)) return field + ' 必填或超长';
  }
  if (!Number.isFinite(Date.parse(row.validUntil))) return 'validUntil 需要有效日期';
  if (kind === 'skills') {
    if (row.interfaceAuthorized !== true) return 'interfaceAuthorized 必须经确认';
    if (!between(row.firmwareMin, row.firmwareMin, row.firmwareMax)) return '固件范围无效';
    return null;
  }
  if (!['US', 'global'].includes(row.market)) return 'market 无效';
  if (row.market === 'US' && (!equal(row.country, 'US') || !present(row.state))) return '美国资料需要州和国家';
  if (!validZone(row.timeZone)) return 'timeZone 必须使用 IANA 时区名称';
  if (kind === 'coverage' && !['onsite', 'remote'].includes(row.serviceMode)) return 'serviceMode 无效';
  if (kind === 'schedules') {
    if (!(dateOnly(row.startsOn) < dateOnly(row.endsBefore))) return '档期起止日期无效';
    if (!Number.isSafeInteger(row.availableUnits) || row.availableUnits < 0 || row.verified !== true ||
        !Number.isFinite(Date.parse(row.checkedAt))) return '档期须提供已核实的余量和时间';
  }
  if (kind === 'rates') {
    if (!CURRENCIES.has(row.currency) || !positive(row.amountMinor) || row.unit !== 'unit_day' ||
        typeof row.taxIncluded !== 'boolean') return '币种、最小单位金额、计价方式或税费范围无效';
  }
  return null;
}

function matchEvidence({ knowledge, product, confirmed: c, market, flow, guaranteeAsk, now = Date.now() }) {
  const task = normalize(c.taskGoal);
  const productId = product?.id;
  const empty = { skill: null, coverage: null, schedule: null, rate: null };
  if (!task || !present(productId)) return empty;
  const scope = row => documented(row, now) && equal(row.productId, productId) && equal(row.task, task);
  const local = row => scope(row) && row.market === market && equal(row.city, c.city) &&
    (market === 'US' ? equal(row.country, 'US') && equal(row.state, c.state)
      : equal(row.country, c.country) && (!row.state || equal(row.state, c.state)));
  const skill = c.sdkAccess === 'yes' && c.hardwareTest === 'available'
    ? (knowledge.skills || []).find(row => scope(row) && present(row.verifiedBy) && present(row.testEnvironment) &&
      row.interfaceAuthorized === true && between(c.firmware, row.firmwareMin, row.firmwareMax))
    : null;
  const coverage = (knowledge.coverage || []).find(row => local(row) && row.serviceMode === 'onsite' &&
    validZone(row.timeZone) && present(row.providerId));
  const start = dateOnly(c.rawDate);
  const end = start + DAY * c.durationDays;
  const matchingProvider = row => !!coverage && local(row) && equal(row.providerId, coverage.providerId);
  const schedule = !guaranteeAsk && positive(c.quantity) && positive(c.durationDays) && Number.isFinite(start)
    ? (knowledge.schedules || []).find(row => matchingProvider(row) && present(row.resourceId) && row.timeZone === coverage.timeZone &&
      dateOnly(row.startsOn) <= start && dateOnly(row.endsBefore) >= end &&
      Date.parse(row.checkedAt) <= now && positive(row.availableUnits) && row.availableUnits >= c.quantity &&
      row.verified === true)
    : null;
  const rate = ['rent', 'buy'].includes(c.ownership) && !c.serviceOnly && positive(c.quantity) && positive(c.durationDays)
    ? (knowledge.rates || []).find(row => matchingProvider(row) && row.flow === flow && row.unit === 'unit_day' &&
      typeof row.taxIncluded === 'boolean' && present(row.scope) && CURRENCIES.has(row.currency) &&
      (c.budget?.status !== 'specified' || row.currency === c.budget.currency) && positive(row.amountMinor) &&
      positive(row.amountMinor * c.quantity * c.durationDays))
    : null;
  return { skill, coverage, schedule, rate };
}

module.exports = { matchEvidence, dateOnly, validZone, between, evidenceError };
