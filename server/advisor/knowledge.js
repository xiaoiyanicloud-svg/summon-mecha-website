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
const store = require('../store');
const { createDurable } = require('../store/durable');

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
  const out = { version: raw.version || 'empty', updatedAt: raw.updatedAt || '' };
  COLLECTIONS.forEach(function (key) {
    out[key] = (raw[key] || []).filter(function (it) {
      if (!it || it.status !== 'published') return false;
      if (it.validUntil) {
        const exp = Date.parse(it.validUntil);
        if (Number.isFinite(exp) && exp < now) return false;
      }
      return true;
    }).map(stripPrivate);
  });
  return out;
}

function save(doc) {
  const err = validateKnowledge(doc);
  if (err) {
    const e = new Error(err);
    e.code = 'KNOWLEDGE_INVALID';
    throw e;
  }
  const normalized = emptyDoc();
  normalized.version = 'kb-' + new Date().toISOString();
  normalized.updatedAt = new Date().toISOString();
  COLLECTIONS.forEach(function (k) {
    normalized[k] = Array.isArray(doc[k]) ? doc[k].map(function (it) {
      const c = JSON.parse(JSON.stringify(it));
      c.status = STATUSES.indexOf(c.status) >= 0 ? c.status : 'draft';
      return c;
    }) : [];
  });
  fs.mkdirSync(store.DATA_DIR, { recursive: true });
  createDurable(true).writeFileDurable(FILE, JSON.stringify(normalized, null, 2));
  cache = { sig: '', data: null };
  readRaw();
  return normalized;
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
};
