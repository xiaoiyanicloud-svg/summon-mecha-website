/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/knowledge.js
   P3 可核验资料库（skills 技能证据 / coverage 地区覆盖 / rates 费率 / schedules 档期 / scenes 场景模板）。
   原则：
     - 持久化至 DATA_DIR/advisor-knowledge.json（签名缓存，免重启）；
     - 严格区分 draft / published / revoked 与 validUntil 有效期；
     - publishedActive() 只返回已发布且未过期项，并剥离 internalNote / providerContact / cost。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const store = require('../store');
const { createDurable } = require('../store/durable');
const { FLOW_ORDER, Q_BANK } = require('./questions');
const { evidenceError } = require('./evidence');

const FILE = path.join(store.DATA_DIR, 'advisor-knowledge.json');
const STATUSES = ['draft', 'published', 'revoked'];
const CURRENCIES = ['USD', 'CNY', 'JPY', 'EUR', 'SGD', 'AED', 'SAR'];
const COLLECTIONS = ['skills', 'coverage', 'rates', 'schedules', 'scenes'];
const PRIVATE_KEYS = ['internalNote', 'providerContact', 'costMinor', 'cost', 'margin'];
const MAX_ITEMS = 200;

let cache = { sig: '', data: null };

function emptyDoc() {
  return {
    version: 'empty',
    updatedAt: '',
    skills: [],
    coverage: [],
    rates: [],
    schedules: [],
    scenes: [],
  };
}

function statSig() {
  try {
    const st = fs.statSync(FILE);
    return st.mtimeMs + ':' + st.ctimeMs + ':' + st.size;
  } catch (e) {
    return 'none';
  }
}

function readRaw() {
  const sig = statSig();
  if (sig === 'none') {
    cache = { sig: 'none', data: emptyDoc() };
    return cache.data;
  }
  if (sig === cache.sig && cache.data) return cache.data;
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyDoc();
    const doc = Object.assign(emptyDoc(), parsed);
    COLLECTIONS.forEach(function (k) { if (!Array.isArray(doc[k])) doc[k] = []; });
    cache = { sig, data: doc };
    return doc;
  } catch (e) {
    return emptyDoc();
  }
}

function version() {
  const doc = readRaw();
  return String(doc.version || 'empty') + '|' + statSig();
}

function textOk(v, max) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= (max || 200);
}

function validDateStr(v) {
  if (v === undefined || v === null || v === '') return true;
  if (typeof v !== 'string') return false;
  return Number.isFinite(Date.parse(v));
}

function sceneError(scene, catalogIds, cardIds) {
  const safeList = (values, validator) => Array.isArray(values) && values.length <= 20 && values.every(validator);
  const localized = (value, validator) => !!value && ['zh', 'en', 'ja'].every(lang => validator(value[lang]));
  const key = value => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
  const localizedItems = value => localized(value, items => safeList(items, item => textOk(item, 240)));
  if (!Object.prototype.hasOwnProperty.call(FLOW_ORDER, scene.flow)) return 'flow 无效';
  if (!key(scene.cardId) || (cardIds && !cardIds.has(scene.cardId))) return 'cardId 无效或未找到';
  if (!localized(scene.goal, text => textOk(text, 240))) return 'goal 需要三语说明';
  if (!safeList(scene.candidateIds, key) || (!scene.candidateIds.length && scene.assessmentOnly !== true) ||
      (catalogIds && scene.candidateIds.some(id => !catalogIds.has(id)))) return 'candidateIds 需要有效设备或显式选择仅评估';
  if (!safeList(scene.tasks, key)) return 'tasks 需要稳定任务编号';
  if (!safeList(scene.questions, q => Object.prototype.hasOwnProperty.call(Q_BANK, q))) return 'questions 含未知字段';
  if (!localizedItems(scene.steps) || ['zh', 'en', 'ja'].some(lang => !scene.steps[lang].length)) return 'steps 需要三语执行步骤';
  for (const field of ['exclusions', 'costItems', 'acceptance']) {
    if (!localizedItems(scene[field])) return field + ' 需要三语列表';
  }
  return null;
}

function validateKnowledge(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return '资料包必须是对象';
  for (let c = 0; c < COLLECTIONS.length; c++) {
    const key = COLLECTIONS[c];
    const arr = doc[key];
    if (arr === undefined) continue;
    if (!Array.isArray(arr)) return key + ' 必须是数组';
    if (arr.length > MAX_ITEMS) return key + ' 最多 ' + MAX_ITEMS + ' 条';
    const seen = new Set();
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      const where = key + '[' + i + ']';
      if (!it || typeof it !== 'object' || Array.isArray(it)) return where + ' 必须是对象';
      if (!textOk(it.id, 80)) return where + '.id 必填且 ≤80 字符';
      if (seen.has(it.id)) return where + '.id 重复：' + it.id;
      seen.add(it.id);
      const st = it.status || 'draft';
      if (STATUSES.indexOf(st) < 0) return where + '.status 必须是 ' + STATUSES.join('/');
      if (!validDateStr(it.validUntil)) return where + '.validUntil 日期无效';
      if (key !== 'scenes' && it.schema === 1 && st === 'published') {
        const error = evidenceError(key, it);
        if (error) return where + '.' + error;
      }

      if (key === 'skills') {
        if (!textOk(it.model, 80)) return where + '.model 必填';
        if (!textOk(it.task, 120)) return where + '.task 必填';
      } else if (key === 'coverage') {
        if (!textOk(it.city, 80)) return where + '.city 必填';
        if (!textOk(it.providerName, 120)) return where + '.providerName 必填';
      } else if (key === 'rates') {
        if (!textOk(it.label, 120)) return where + '.label 必填';
        if (CURRENCIES.indexOf(it.currency) < 0) return where + '.currency 必须是 ' + CURRENCIES.join('/');
        if (!Number.isInteger(it.amountMinor) || it.amountMinor < 0) return where + '.amountMinor 必须是 >=0 整数';
        if (!textOk(it.unit, 40)) return where + '.unit 必填（如 day / project / unit）';
      } else if (key === 'schedules') {
        if (!textOk(it.city, 80)) return where + '.city 必填';
        if (!Number.isInteger(it.availableUnits) || it.availableUnits < 0) return where + '.availableUnits 必须是 >=0 整数';
      } else if (key === 'scenes') {
        if (!textOk(it.flow, 40)) return where + '.flow 必填';
        if (it.schema === 1 && st === 'published') {
          const error = sceneError(it);
          if (error) return where + '.' + error;
        }
      }
    }
  }
  return null;
}

function stripPrivate(it) {
  const copy = JSON.parse(JSON.stringify(it));
  PRIVATE_KEYS.forEach(function (k) { delete copy[k]; });
  return copy;
}

function publishedActive(nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const raw = readRaw();
  const published = raw.active && typeof raw.active === 'object' ? raw.active : raw;
  const out = { version: published.version || 'empty', updatedAt: published.updatedAt || '' };
  COLLECTIONS.forEach(function (key) {
    out[key] = (Array.isArray(published[key]) ? published[key] : []).filter(function (it) {
      if (!it || it.status !== 'published') return false;
      if (key === 'scenes' && (it.schema !== 1 || sceneError(it))) return false;
      if (it.validUntil) {
        const exp = Date.parse(it.validUntil);
        if (!Number.isFinite(exp) || exp <= now) return false;
      }
      return true;
    }).map(stripPrivate);
  });
  return out;
}

function save(doc, { active } = {}) {
  const err = validateKnowledge(doc);
  if (err) {
    const e = new Error(err);
    e.code = 'KNOWLEDGE_INVALID';
    throw e;
  }
  const normalized = emptyDoc();
  normalized.version = 'kb-' + randomUUID();
  normalized.updatedAt = new Date().toISOString();
  COLLECTIONS.forEach(function (k) {
    normalized[k] = Array.isArray(doc[k]) ? doc[k].map(function (it) {
      const c = JSON.parse(JSON.stringify(it));
      c.status = STATUSES.indexOf(c.status) >= 0 ? c.status : 'draft';
      return c;
    }) : [];
  });
  if (active !== undefined) normalized.active = active;
  fs.mkdirSync(store.DATA_DIR, { recursive: true });
  createDurable(true).writeFileDurable(FILE, JSON.stringify(normalized, null, 2));
  cache = { sig: '', data: null };
  readRaw();
  return normalized;
}

function activeDocument(doc) {
  if (doc.active) return doc.active;
  const active = { version: doc.version || 'empty', updatedAt: doc.updatedAt || '' };
  for (const key of COLLECTIONS) active[key] = (doc[key] || []).filter(row => row && row.status === 'published');
  return active;
}

function backupError(doc, catalog, cards) {
  const bad = validateKnowledge(doc);
  if (bad) return bad;
  if (!textOk(doc.version, 128)) return 'version 无效';
  if (doc.active !== undefined) {
    const activeBad = validateKnowledge(doc.active);
    if (activeBad) return 'active.' + activeBad;
    if (!textOk(doc.active.version, 128)) return 'active.version 无效';
  }
  if (catalog && cards) return publishError(activeDocument(doc), catalog, cards);
  return null;
}

function publishError(doc, catalog, content) {
  const invalid = validateKnowledge(doc);
  if (invalid) return invalid;
  const products = new Set(catalog.map(product => product.id));
  const cards = new Set(Object.keys(FLOW_ORDER).concat(content.map(card => card.id)));
  for (const scene of (doc.scenes || [])) {
    if (scene.status !== 'published') continue;
    if (scene.schema !== 1) return scene.id + '：旧场景请先补齐结构化资料';
    const error = sceneError(scene, products, cards);
    if (error) return scene.id + '：' + error;
  }
  for (const kind of COLLECTIONS.filter(key => key !== 'scenes')) {
    for (const row of (doc[kind] || [])) {
      if (row.schema !== 1 || row.status !== 'published') continue;
      if (!products.has(row.productId)) return kind + '.' + row.id + ' 关联设备不存在';
      if (kind === 'rates' && !Object.prototype.hasOwnProperty.call(FLOW_ORDER, row.flow)) return kind + '.' + row.id + ' flow 无效';
      if (['rates', 'schedules'].includes(kind) && !(doc.coverage || []).some(provider => provider.status === 'published' &&
        provider.providerId === row.providerId && provider.productId === row.productId && provider.task === row.task &&
        provider.market === row.market && provider.country === row.country && provider.state === row.state &&
        provider.city === row.city && provider.timeZone === row.timeZone)) return kind + '.' + row.id + ' 缺对应覆盖记录';
    }
  }
  return null;
}

module.exports = {
  FILE,
  STATUSES,
  CURRENCIES,
  COLLECTIONS,
  emptyDoc,
  readRaw,
  version,
  validateKnowledge,
  publishedActive,
  save,
  activeDocument,
  publishError,
  backupError,
};
