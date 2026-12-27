/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/project.js
   P1 独立项目询盘契约：校验、规范化、幂等指纹与服务端快照。
   规则：
     - 顶层 project 与 submissionId 必须成对出现（单边出现直接 400）；
     - 拒绝未知版本、危险键（__proto__/constructor/prototype）与伪造服务端字段；
     - 幂等指纹仅基于规范化客户业务字段（忽略 elapsedMs/UA/referrer/timestamp）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const { validateFacts } = require('./facts');
const { selectQuestions } = require('./questions');
const { planSolution } = require('./planner');

const SUBMISSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/;
const CONTACT_KEYS = new Set([
  'name', 'email', 'company', 'message', 'kind', 'lang', 'source', 'referrer',
  'website', 'elapsedMs', 'project', 'submissionId',
]);
const PROJECT_KEYS = new Set([
  'v', 'market', 'flow', 'cardId', 'revision', 'original', 'facts',
  'selectedIds', 'pending', 'customerConfirmed', 'catalogVersion', 'knowledgeVersion',
]);
const VALID_MARKETS = new Set(['US', 'global']);
const VALID_FLOWS = new Set([
  'rent', 'buy', 'skills', 'develop', 'parts', 'support', 'events', 'enterprise',
  'education', 'cleaning', 'retail', 'warehouse', 'hospitality', 'restaurant',
  'automation', 'healthcare', 'other',
]);
const MAX_ORIGINAL_BYTES = 6000;

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function boundedText(value, max) {
  return typeof value === 'string' && value.length <= max && !value.includes('\0');
}

function validList(items, maxItems, maxLength) {
  return Array.isArray(items) && items.length <= maxItems &&
    items.every(s => boundedText(s, maxLength) && !!s.trim());
}

function invalid(field, error) {
  return { isProject: true, field, error: error || field + ' invalid' };
}

function validateProjectPayload(body) {
  const hasProject = body.project !== undefined;
  const hasSubId = body.submissionId !== undefined;
  if (!hasProject && !hasSubId) return { isProject: false };
  if (hasProject !== hasSubId) {
    return invalid(hasProject ? 'submissionId' : 'project', 'project and submissionId must be provided together');
  }
  if (typeof body.submissionId !== 'string' || !SUBMISSION_ID_RE.test(body.submissionId.trim())) {
    return invalid('submissionId');
  }
  if (body.kind !== 'client') return invalid('kind', 'project kind must be client');
  if (Object.keys(body).some(k => !CONTACT_KEYS.has(k))) return invalid('contact', 'unknown contact field');

  const p = body.project;
  if (!isPlainObject(p)) return invalid('project', 'project must be an object');
  if (Object.keys(p).some(k => !PROJECT_KEYS.has(k))) return invalid('project', 'unknown project field');
  if (p.v !== 1) return invalid('project.v', 'project.v must be 1');
  if (!VALID_MARKETS.has(p.market)) return invalid('project.market');
  if (!VALID_FLOWS.has(p.flow)) return invalid('project.flow');
  if (!Number.isInteger(p.revision) || p.revision < 0 || p.revision > 1000) {
    return invalid('project.revision');
  }
  if (!boundedText(p.original, 2000) || Buffer.byteLength(p.original, 'utf8') > MAX_ORIGINAL_BYTES) {
    return invalid('project.original', 'project.original must be text of at most 2000 characters and 6000 UTF-8 bytes');
  }
  if (p.cardId !== undefined && !boundedText(p.cardId, 64)) return invalid('project.cardId');
  if (p.customerConfirmed !== true) return invalid('project.customerConfirmed', 'project.customerConfirmed must be true');
  try {
    validateFacts(p.facts);
  } catch (error) {
    if (error.status !== 400 || !error.field) throw error;
    return invalid(error.field === 'facts' ? 'project.facts' : 'project.facts.' + error.field);
  }
  const original = p.original.trim();
  if (!original && !p.facts.taskGoal) return invalid('project.original', 'project requires original text or confirmed taskGoal');
  if (p.selectedIds !== undefined && !validList(p.selectedIds, 20, 128)) return invalid('project.selectedIds');
  if (p.pending !== undefined && !validList(p.pending, 30, 512)) return invalid('project.pending');
  for (const k of ['catalogVersion', 'knowledgeVersion']) {
    if (p[k] !== undefined && !boundedText(p[k], 512)) return invalid('project.' + k);
  }
  // 浏览器的 pending 仅用于兼容旧表单。待补字段从本次校验后的事实重算。
  const { missing: pending } = selectQuestions({ flow: p.flow, confirmed: p.facts });
  return {
    isProject: true,
    error: null,
    submissionId: body.submissionId.trim(),
    project: {
      v: 1,
      market: p.market,
      flow: p.flow,
      cardId: (p.cardId || '').trim(),
      revision: p.revision,
      original,
      facts: JSON.parse(JSON.stringify(p.facts)),
      selectedIds: (p.selectedIds || []).slice(),
      pending,
      customerConfirmed: true,
      ...(p.catalogVersion !== undefined ? { catalogVersion: p.catalogVersion } : {}),
      ...(p.knowledgeVersion !== undefined ? { knowledgeVersion: p.knowledgeVersion } : {}),
    },
  };
}

function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  const keys = Object.keys(v).sort();
  return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + stableStringify(v[k]); }).join(',') + '}';
}

function projectFingerprint({ name, email, company, message, lang, project }) {
  const canonical = {
    name: String(name || '').trim(),
    email: String(email || '').trim().toLowerCase(),
    company: String(company || '').trim(),
    message: String(message || '').trim(),
    lang: String(lang || 'zh'),
    project: {
      v: project.v,
      market: project.market,
      flow: project.flow,
      revision: project.revision,
      original: project.original,
      facts: project.facts,
      selectedIds: project.selectedIds,
    },
  };
  return crypto.createHash('sha256').update(stableStringify(canonical)).digest('hex');
}

function buildServerSnapshot(project, { catalogVersion, catalog, knowledge, lang }) {
  const inputs = { flow: project.flow, market: project.market, lang, confirmed: project.facts, catalog, knowledge };
  let assessment = planSolution(inputs);
  const knowledgeVersion = knowledge.version || 'empty';
  const validOptions = new Set(assessment.draft.options.map(option => option.id));
  const changed = project.selectedIds.length > 1 || project.selectedIds.some(id => !validOptions.has(id)) ||
    (project.catalogVersion !== undefined && project.catalogVersion !== catalogVersion) ||
    (project.knowledgeVersion !== undefined && project.knowledgeVersion !== knowledgeVersion);
  if (changed) {
    return { review: true, catalogVersion, knowledgeVersion,
      options: assessment.draft.options.map(({ id, label, kind, reason }) => ({ id, label, kind, reason })),
      referenceEstimate: assessment.draft.referenceEstimate };
  }
  if (project.selectedIds.length && !project.facts.model) {
    assessment = planSolution({ ...inputs, confirmed: { ...project.facts, model: project.selectedIds[0] } });
  }
  const evidence = assessment.trace.filter(item => ['verified', 'estimated'].includes(item.status))
    .map(({ step, id, rateId }) => ({ step, id: id || rateId }));
  return {
    at: new Date().toISOString(),
    catalogVersion: String(catalogVersion || '0'),
    knowledgeVersion: String(knowledgeVersion || 'empty'),
    serverVerified: false,
    quoteMode: 'manual',
    flow: project.flow,
    market: project.market,
    verification: assessment.verification,
    evidence,
    optionIds: assessment.draft.options.map(option => option.id),
    pending: assessment.draft.pending,
    referenceEstimate: assessment.draft.referenceEstimate,
  };
}

module.exports = {
  SUBMISSION_ID_RE,
  validateProjectPayload,
  projectFingerprint,
  buildServerSnapshot,
  stableStringify,
};
