/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/ai-config.js
   AI 提供商与模型运行时配置（仅后台读写，绝不进入公开 /api/settings）：
     - 持久化文件：DATA_DIR/ai.json（0600，原子写入）
     - 未配置或字段为空时回落 server/config.js 环境变量默认值
     - 文件签名缓存（mtimeMs:ctimeMs:size），保存即生效免重启
     - 脱敏视图仅暴露 hasApiKey/apiKeyHint/source，永不返回明文密钥
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const config = require('./config');
const { createDurable } = require('./store/durable');

const FILE = path.join(store.DATA_DIR, 'ai.json');
const PROVIDERS = ['auto', 'openai', 'main', 'local'];
const ADVISOR_MODES = ['local', 'assisted'];
const MAX_URL_CHARS = 300;
const MAX_MODEL_CHARS = 120;
const MAX_KEY_CHARS = 512;
const MAX_PROMPT_CHARS = 2000;
const ADVISOR_HOSTS = new Set(['generativelanguage.googleapis.com', 'api.openai.com', 'api.deepseek.com']);

let cache = { sig: '', data: null, exists: false };

function statSignature(st) {
  return st.mtimeMs + ':' + st.ctimeMs + ':' + st.size;
}

function readRaw() {
  let st;
  try {
    st = fs.statSync(FILE);
  } catch (e) {
    if (e.code === 'ENOENT') {
      cache = { sig: '', data: {}, exists: false };
      return {};
    }
    return {};
  }
  const sig = statSignature(st);
  if (sig === cache.sig && cache.data) return cache.data;
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const data = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    cache = { sig: sig, data: data, exists: true };
    return data;
  } catch (e) {
    cache = { sig: sig, data: {}, exists: true };
    return {};
  }
}

function exists() {
  readRaw();
  return !!cache.exists;
}

function version() {
  readRaw();
  return cache.sig || 'env';
}

function text(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function hasControl(v) {
  return /[\r\n\0]/.test(String(v || ''));
}

function cleanUrl(v) {
  return text(v).replace(/\/+$/, '');
}

function intOr(v, def, min, max) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) return def;
  return n;
}

function maskKey(s) {
  const v = text(s);
  if (!v) return '';
  if (v.length <= 8) return '****';
  return v.slice(0, 4) + '…' + v.slice(-4);
}

function effective() {
  const raw = readRaw();
  const provider = PROVIDERS.indexOf(text(raw.provider).toLowerCase()) >= 0
    ? text(raw.provider).toLowerCase()
    : config.RECOMMEND_PROVIDER;

  const llmBaseUrl = cleanUrl(raw.llmBaseUrl) || config.LLM_BASE_URL;
  const llmModel = text(raw.llmModel) || config.LLM_MODEL;
  const adminKey = text(raw.llmApiKey);
  const envKey = text(config.LLM_API_KEY);
  const llmApiKey = adminKey || envKey;
  const apiKeySource = adminKey ? 'admin' : (envKey ? 'env' : 'none');
  const llmTimeoutMs = intOr(raw.llmTimeoutMs, 10000, 500, 60000);
  const systemPrompt = text(raw.systemPrompt);

  const mainUrl = raw.mainUrl !== undefined ? cleanUrl(raw.mainUrl) : config.MAIN_AI_URL;
  const adminToken = text(raw.mainToken);
  const envToken = text(config.MAIN_AI_TOKEN);
  const mainToken = adminToken || envToken;
  const mainTokenSource = adminToken ? 'admin' : (envToken ? 'env' : 'none');
  const mainTimeoutMs = intOr(raw.mainTimeoutMs, config.MAIN_AI_TIMEOUT_MS, 200, 30000);
  const advisorMode = ADVISOR_MODES.indexOf(text(raw.advisorMode).toLowerCase()) >= 0
    ? text(raw.advisorMode).toLowerCase()
    : 'local';
  const advisorBaseUrl = cleanUrl(raw.advisorBaseUrl);
  const advisorApiKey = text(raw.advisorApiKey);
  const advisorModel = text(raw.advisorModel);
  const advisorReady = advisorMode === 'assisted' && !!advisorApiKey && !!advisorModel && validAdvisorAddress(advisorBaseUrl);

  return {
    provider,
    advisorMode,
    advisorBaseUrl,
    advisorApiKey,
    advisorModel,
    advisorReady,
    advisorPublic: advisorReady && raw.advisorPublic === true,
    advisorRequested: raw.advisorPublic === true,
    llmBaseUrl,
    llmModel,
    llmApiKey,
    apiKeySource,
    llmTimeoutMs,
    systemPrompt,
    mainUrl,
    mainToken,
    mainTokenSource,
    mainTimeoutMs,
    isCustom: exists(),
    updatedAt: text(raw.updatedAt),
  };
}

function publicView() {
  const eff = effective();
  const raw = readRaw();
  return {
    provider: eff.provider,
    advisorMode: eff.advisorMode,
    advisorBaseUrl: eff.advisorBaseUrl,
    advisorModel: eff.advisorModel,
    advisorPublic: eff.advisorRequested,
    advisorReady: eff.advisorReady,
    hasAdvisorKey: !!eff.advisorApiKey,
    advisorKeyHint: maskKey(eff.advisorApiKey),
    llmBaseUrl: eff.llmBaseUrl,
    llmModel: eff.llmModel,
    llmTimeoutMs: eff.llmTimeoutMs,
    systemPrompt: eff.systemPrompt,
    hasApiKey: !!eff.llmApiKey,
    apiKeyHint: maskKey(eff.llmApiKey),
    apiKeySource: eff.apiKeySource,
    hasAdminApiKey: !!text(raw.llmApiKey),
    mainUrl: eff.mainUrl,
    mainTimeoutMs: eff.mainTimeoutMs,
    hasMainToken: !!eff.mainToken,
    mainTokenHint: maskKey(eff.mainToken),
    mainTokenSource: eff.mainTokenSource,
    hasAdminMainToken: !!text(raw.mainToken),
    isCustom: eff.isCustom,
    updatedAt: eff.updatedAt,
    envDefaults: {
      provider: config.RECOMMEND_PROVIDER,
      llmBaseUrl: config.LLM_BASE_URL,
      llmModel: config.LLM_MODEL,
      hasApiKey: !!config.LLM_API_KEY,
      mainUrl: config.MAIN_AI_URL,
      hasMainToken: !!config.MAIN_AI_TOKEN,
      mainTimeoutMs: config.MAIN_AI_TIMEOUT_MS,
    },
  };
}

function isHttpUrl(s) {
  if (!/^https?:\/\/[^\s/]+/i.test(s)) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch (e) {
    return false;
  }
}

function validAdvisorAddress(value) {
  if (typeof value !== 'string' || !value || value.length > MAX_URL_CHARS || hasControl(value)) return false;
  try {
    const u = new URL(value);
    if (u.username || u.password || u.search || u.hash || /\/chat\/completions\/?$/.test(u.pathname)) return false;
    if (config.NODE_ENV === 'test' && u.protocol === 'http:' && u.hostname === '127.0.0.1') return true;
    if (u.protocol !== 'https:' || u.port || !ADVISOR_HOSTS.has(u.hostname)) return false;
    if (u.hostname === 'generativelanguage.googleapis.com') return u.pathname === '/v1beta/openai';
    return /^\/v1\/?$|^\/$/.test(u.pathname);
  } catch { return false; }
}

function validate(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return '配置必须是对象';
  if (patch.provider !== undefined) {
    const p = text(patch.provider).toLowerCase();
    if (PROVIDERS.indexOf(p) < 0) return 'provider 必须是 ' + PROVIDERS.join(' / ');
  }
  if (patch.advisorMode !== undefined) {
    const am = text(patch.advisorMode).toLowerCase();
    if (ADVISOR_MODES.indexOf(am) < 0) return 'advisorMode 必须是 ' + ADVISOR_MODES.join(' / ');
  }
  if (patch.advisorBaseUrl !== undefined && (typeof patch.advisorBaseUrl !== 'string' ||
      (patch.advisorBaseUrl.trim() && !validAdvisorAddress(cleanUrl(patch.advisorBaseUrl))))) return '小召兼容 API 地址无效';
  if (patch.advisorApiKey !== undefined && (typeof patch.advisorApiKey !== 'string' ||
      patch.advisorApiKey.length > MAX_KEY_CHARS || hasControl(patch.advisorApiKey))) return '小召 API Key 无效';
  if (patch.advisorModel !== undefined && (typeof patch.advisorModel !== 'string' ||
      patch.advisorModel.length > MAX_MODEL_CHARS || hasControl(patch.advisorModel))) return '小召模型标识无效';
  if (patch.advisorPublic !== undefined && typeof patch.advisorPublic !== 'boolean') return '小召公开增强开关无效';
  if (patch.llmBaseUrl !== undefined) {
    if (typeof patch.llmBaseUrl !== 'string') return 'llmBaseUrl 必须是字符串';
    const u = cleanUrl(patch.llmBaseUrl);
    if (u) {
      if (u.length > MAX_URL_CHARS) return 'llmBaseUrl 超过 ' + MAX_URL_CHARS + ' 字符';
      if (hasControl(u) || !isHttpUrl(u)) return 'llmBaseUrl 必须是有效的 http(s) 地址';
    }
  }
  if (patch.llmModel !== undefined) {
    if (typeof patch.llmModel !== 'string') return 'llmModel 必须是字符串';
    if (patch.llmModel.trim().length > MAX_MODEL_CHARS) return 'llmModel 超过 ' + MAX_MODEL_CHARS + ' 字符';
    if (hasControl(patch.llmModel)) return 'llmModel 含非法字符';
  }
  if (patch.llmApiKey !== undefined) {
    if (typeof patch.llmApiKey !== 'string') return 'llmApiKey 必须是字符串';
    if (patch.llmApiKey.length > MAX_KEY_CHARS) return 'llmApiKey 超过 ' + MAX_KEY_CHARS + ' 字符';
    if (hasControl(patch.llmApiKey)) return 'llmApiKey 含非法字符';
  }
  if (patch.llmTimeoutMs !== undefined && patch.llmTimeoutMs !== '' && patch.llmTimeoutMs !== null) {
    const n = Number(patch.llmTimeoutMs);
    if (!Number.isInteger(n) || n < 500 || n > 60000) return 'llmTimeoutMs 必须是 500–60000 之间的整数';
  }
  if (patch.systemPrompt !== undefined) {
    if (typeof patch.systemPrompt !== 'string') return 'systemPrompt 必须是字符串';
    if (patch.systemPrompt.length > MAX_PROMPT_CHARS) return 'systemPrompt 超过 ' + MAX_PROMPT_CHARS + ' 字符';
  }
  if (patch.mainUrl !== undefined) {
    if (typeof patch.mainUrl !== 'string') return 'mainUrl 必须是字符串';
    const u = cleanUrl(patch.mainUrl);
    if (u) {
      if (u.length > MAX_URL_CHARS) return 'mainUrl 超过 ' + MAX_URL_CHARS + ' 字符';
      if (hasControl(u) || !isHttpUrl(u)) return 'mainUrl 必须是有效的 http(s) 地址';
    }
  }
  if (patch.mainToken !== undefined) {
    if (typeof patch.mainToken !== 'string') return 'mainToken 必须是字符串';
    if (patch.mainToken.length > MAX_KEY_CHARS) return 'mainToken 超过 ' + MAX_KEY_CHARS + ' 字符';
    if (hasControl(patch.mainToken)) return 'mainToken 含非法字符';
  }
  if (patch.mainTimeoutMs !== undefined && patch.mainTimeoutMs !== '' && patch.mainTimeoutMs !== null) {
    const n = Number(patch.mainTimeoutMs);
    if (!Number.isInteger(n) || n < 200 || n > 30000) return 'mainTimeoutMs 必须是 200–30000 之间的整数';
  }
  return null;
}

function save(patch) {
  const err = validate(patch);
  if (err) {
    const e = new Error(err);
    e.code = 'AI_CONFIG_INVALID';
    throw e;
  }
  const cur = Object.assign({}, readRaw());
  if (patch.provider !== undefined) cur.provider = text(patch.provider).toLowerCase();
  if (patch.advisorMode !== undefined) cur.advisorMode = text(patch.advisorMode).toLowerCase();
  if (patch.advisorBaseUrl !== undefined) cur.advisorBaseUrl = cleanUrl(patch.advisorBaseUrl);
  if (patch.advisorModel !== undefined) cur.advisorModel = text(patch.advisorModel);
  if (patch.advisorPublic !== undefined) cur.advisorPublic = patch.advisorPublic;
  if (patch.clearAdvisorKey === true) delete cur.advisorApiKey;
  else if (text(patch.advisorApiKey)) cur.advisorApiKey = text(patch.advisorApiKey);
  if (patch.llmBaseUrl !== undefined) {
    const u = cleanUrl(patch.llmBaseUrl);
    if (u) cur.llmBaseUrl = u; else delete cur.llmBaseUrl;
  }
  if (patch.llmModel !== undefined) {
    const m = text(patch.llmModel);
    if (m) cur.llmModel = m; else delete cur.llmModel;
  }
  if (patch.clearApiKey === true) {
    delete cur.llmApiKey;
  } else if (typeof patch.llmApiKey === 'string' && patch.llmApiKey.trim()) {
    cur.llmApiKey = patch.llmApiKey.trim();
  }
  if (patch.llmTimeoutMs !== undefined && patch.llmTimeoutMs !== '' && patch.llmTimeoutMs !== null) {
    cur.llmTimeoutMs = Number(patch.llmTimeoutMs);
  }
  if (patch.systemPrompt !== undefined) {
    const sp = patch.systemPrompt.trim();
    if (sp) cur.systemPrompt = sp; else delete cur.systemPrompt;
  }
  if (patch.mainUrl !== undefined) {
    cur.mainUrl = cleanUrl(patch.mainUrl);
  }
  if (patch.clearMainToken === true) {
    delete cur.mainToken;
  } else if (typeof patch.mainToken === 'string' && patch.mainToken.trim()) {
    cur.mainToken = patch.mainToken.trim();
  }
  if (patch.mainTimeoutMs !== undefined && patch.mainTimeoutMs !== '' && patch.mainTimeoutMs !== null) {
    cur.mainTimeoutMs = Number(patch.mainTimeoutMs);
  }
  cur.updatedAt = new Date().toISOString();

  fs.mkdirSync(store.DATA_DIR, { recursive: true });
  createDurable(true).writeFileDurable(FILE, JSON.stringify(cur, null, 2));
  try { fs.chmodSync(FILE, 0o600); } catch (e) { /* Windows 等平台忽略 */ }
  cache = { sig: '', data: null, exists: false };
  readRaw();
  return publicView();
}

function reset() {
  try {
    if (fs.existsSync(FILE)) fs.unlinkSync(FILE);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  cache = { sig: '', data: {}, exists: false };
  return publicView();
}

module.exports = {
  FILE,
  PROVIDERS,
  readRaw,
  exists,
  version,
  maskKey,
  effective,
  publicView,
  validate,
  save,
  reset,
};
