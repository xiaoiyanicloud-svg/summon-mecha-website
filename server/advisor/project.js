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

const SUBMISSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{7,127}$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORBIDDEN_PROJECT_KEYS = new Set(['verified', 'status', 'serverSnapshot', 'quoteAmount', 'finalPrice', 'confirmedPrice', 'id']);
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

function hasDangerousKey(obj, depth) {
  if (!obj || typeof obj !== 'object' || depth > 5) return false;
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    if (DANGEROUS_KEYS.has(keys[i])) return true;
    if (hasDangerousKey(obj[keys[i]], depth + 1)) return true;
  }
  return false;
}

function validateProjectPayload(body) {
  const hasProject = body.project !== undefined;
  const hasSubId = body.submissionId !== undefined;
  if (!hasProject && !hasSubId) return { isProject: false };
  if (hasProject !== hasSubId) {
    return { isProject: true, error: 'project and submissionId must be provided together' };
  }
  if (typeof body.submissionId !== 'string' || !SUBMISSION_ID_RE.test(body.submissionId.trim())) {
    return { isProject: true, error: 'submissionId invalid' };
  }
  const p = body.project;
  if (!isPlainObject(p)) return { isProject: true, error: 'project must be an object' };
  if (hasDangerousKey(p, 0)) return { isProject: true, error: 'project contains forbidden key' };

  const keys = Object.keys(p);
  for (let i = 0; i < keys.length; i++) {
    if (FORBIDDEN_PROJECT_KEYS.has(keys[i])) {
      return { isProject: true, error: 'project cannot set server-owned field: ' + keys[i] };
    }
  }
  if (p.v !== 1) return { isProject: true, error: 'project.v must be 1' };
  if (!VALID_MARKETS.has(p.market)) return { isProject: true, error: 'project.market invalid' };
  if (!VALID_FLOWS.has(p.flow)) return { isProject: true, error: 'project.flow invalid' };
  if (!Number.isInteger(p.revision) || p.revision < 0 || p.revision > 1000) {
    return { isProject: true, error: 'project.revision invalid' };
  }
  if (typeof p.original !== 'string') return { isProject: true, error: 'project.original must be a string' };
  if (Buffer.byteLength(p.original, 'utf8') > MAX_ORIGINAL_BYTES) {
    return { isProject: true, error: 'project.original too long' };
  }
  if (!isPlainObject(p.facts)) return { isProject: true, error: 'project.facts must be an object' };
  if (p.customerConfirmed !== true) return { isProject: true, error: 'project.customerConfirmed must be true' };
  if (p.selectedIds !== undefined && (!Array.isArray(p.selectedIds) || p.selectedIds.length > 20)) {
    return { isProject: true, error: 'project.selectedIds invalid' };
  }
  if (p.pending !== undefined && (!Array.isArray(p.pending) || p.pending.length > 30)) {
    return { isProject: true, error: 'project.pending invalid' };
  }
  return {
    isProject: true,
    error: null,
    submissionId: body.submissionId.trim(),
    project: {
      v: 1,
      market: p.market,
      flow: p.flow,
      cardId: typeof p.cardId === 'string' ? p.cardId.trim().slice(0, 64) : '',
      revision: p.revision,
      original: p.original.trim(),
      facts: JSON.parse(JSON.stringify(p.facts)),
      selectedIds: Array.isArray(p.selectedIds) ? p.selectedIds.map(String).slice(0, 20) : [],
      pending: Array.isArray(p.pending) ? p.pending.map(String).slice(0, 30) : [],
      customerConfirmed: true,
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

function buildServerSnapshot(project, catalogVersion, knowledgeVersion) {
  return {
    at: new Date().toISOString(),
    catalogVersion: String(catalogVersion || '0'),
    knowledgeVersion: String(knowledgeVersion || 'empty'),
    serverVerified: false,
    quoteMode: 'manual',
    flow: project.flow,
    market: project.market,
  };
}

module.exports = {
  validateProjectPayload,
  projectFingerprint,
  buildServerSnapshot,
  stableStringify,
};
