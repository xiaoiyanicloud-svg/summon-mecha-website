/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/config.js
   环境变量的唯一读取入口：类型转换 + 范围校验。
   ─────────────────────────────────────────────────────────────
   旧实现散落着 `parseInt(process.env.X || '5', 10)`：
   CONTACT_RATE_MAX=abc → NaN → 限流永远放行；
   FATAL_LIMIT=abc → NaN → 60 秒主动退出的保护失效。
   这里把“配置错误”变成启动失败（exit 1），不再静默 fail-open。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const path = require('path');

const errors = [];

function raw(name) {
  const v = process.env[name];
  return v === undefined ? '' : String(v);
}

function text(name, def) {
  const v = raw(name).trim();
  return v || (def || '');
}

function integer(name, def, min, max) {
  const s = raw(name).trim();
  if (!s) return def;
  if (!/^-?\d+$/.test(s)) {
    errors.push(name + ' 必须是整数');
    return def;
  }
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    errors.push(name + ' 必须在 ' + min + '..' + max + ' 之间');
    return def;
  }
  return n;
}

function bool(name, def) {
  const s = raw(name).trim().toLowerCase();
  if (!s) return def;
  if (['1', 'true', 'yes', 'on'].indexOf(s) >= 0) return true;
  if (['0', 'false', 'no', 'off'].indexOf(s) >= 0) return false;
  errors.push(name + ' 必须是 0/1/true/false');
  return def;
}

function oneOf(name, def, values) {
  const s = raw(name).trim().toLowerCase();
  if (!s) return def;
  if (values.indexOf(s) >= 0) return s;
  errors.push(name + ' 必须是 ' + values.join('/'));
  return def;
}

const PORT = integer('PORT', 8788, 1, 65535);
const NODE_ENV = text('NODE_ENV', 'development').toLowerCase();
const PRODUCTION = NODE_ENV === 'production';
const DATA_DIR = path.resolve(text('DATA_DIR', path.join(__dirname, 'data')));
const LEADS_MAX_BYTES = integer('LEADS_MAX_BYTES', 64 * 1024 * 1024, 1, 2 * 1024 * 1024 * 1024);
const LEADS_FSYNC = bool('LEADS_FSYNC', true);
const FATAL_LIMIT = integer('FATAL_LIMIT', 5, 1, 1000);

const CONTACT_RATE_MAX = integer('CONTACT_RATE_MAX', 5, 1, 1000000000);
const CONTACT_GLOBAL_MAX = integer('CONTACT_GLOBAL_MAX', 600, 1, 1000000000);
const RECOMMEND_RATE_MAX = integer('RECOMMEND_RATE_MAX', 30, 1, 1000000000);
const RECOMMEND_GLOBAL_MAX = integer('RECOMMEND_GLOBAL_MAX', 900, 1, 1000000000);
const LOG_GLOBAL_MAX = integer('LOG_GLOBAL_MAX', 300, 1, 1000000000);
const ADVISOR_METRICS_ENABLED = bool('ADVISOR_METRICS_ENABLED', false);

const ADMIN_LOGIN_RATE_MAX = integer('ADMIN_LOGIN_RATE_MAX', 8, 1, 1000000000);
const ADMIN_LOGIN_GLOBAL_MAX = integer('ADMIN_LOGIN_GLOBAL_MAX', 200, 1, 1000000000);
const ADMIN_IMPORT_MAX_BYTES = integer('ADMIN_IMPORT_MAX_BYTES', 128 * 1024 * 1024, 1024, 1024 * 1024 * 1024);
const ADMIN_ARCHIVE_INLINE_MAX = integer('ADMIN_ARCHIVE_INLINE_MAX', 4 * 1024 * 1024, 0, 1024 * 1024 * 1024);

const TRUST_PROXY = bool('TRUST_PROXY', false);
const TRUST_PROXY_HOPS = integer('TRUST_PROXY_HOPS', 1, 1, 10);
const TRUST_PROXY_HEADER = oneOf('TRUST_PROXY_HEADER', 'xff', ['xff', 'cf', 'real']);

const LLM_API_KEY = text('LLM_API_KEY', '');
const LLM_BASE_URL = text('LLM_BASE_URL', 'https://api.openai.com/v1').replace(/\/$/, '');
const LLM_MODEL = text('LLM_MODEL', 'gpt-4o-mini');

/* 商品库覆盖层：开启后 products.js 读 products.base.json（主库快照，只读）+
   products.overrides.json（官网差异），合并后给前台/AI。默认关闭，行为与从前一致。 */
const PRODUCTS_OVERLAY = bool('PRODUCTS_OVERLAY', false);
/* 后台触发“真正写 base / 回滚”的闸门：默认关，后台只能 dry-run。
   MAIN_CATALOG_* 只给服务端同步用；绝不下发到前端。 */
const PRODUCTS_SYNC_ALLOW_APPLY = bool('PRODUCTS_SYNC_ALLOW_APPLY', false);
const MAIN_CATALOG_URL = text('MAIN_CATALOG_URL', '');
const MAIN_CATALOG_TOKEN = text('MAIN_CATALOG_TOKEN', '');

/* AI 召唤的 provider 链（server/ai-provider.js）：auto = main（配了才用）→ LLM（配了才用）→ 本地规则。
   什么都不配时链路就是本地规则，行为与从前一致；local 是一键停用所有远端 AI 的开关。 */
const RECOMMEND_PROVIDER = oneOf('RECOMMEND_PROVIDER', 'auto', ['local', 'openai', 'main', 'auto']);
const MAIN_AI_URL = text('MAIN_AI_URL', '');
const MAIN_AI_TOKEN = text('MAIN_AI_TOKEN', '');
/* 前台 AI 召唤的整体预算是 8 秒（SUMMON_TIMEOUT_MS），主库 AI 必须在预算内留出
   回落本地规则的时间，所以默认 6 秒而不是用满 8 秒。 */
const MAIN_AI_TIMEOUT_MS = integer('MAIN_AI_TIMEOUT_MS', 6000, 200, 30000);
if (MAIN_AI_URL && !/^https?:\/\//i.test(MAIN_AI_URL)) errors.push('MAIN_AI_URL 必须是 http(s) 地址');

/* 主库图片代理（server/media-proxy.js）：留空 = 关闭，前台 <img> 不会走代理。
   MAIN_MEDIA_BASE 形如 https://main.example.com/storage/ —— host 与路径前缀同时作为白名单，
   代理只转发这个前缀下的位图，不能当通用代理用。 */
const MAIN_MEDIA_BASE = text('MAIN_MEDIA_BASE', '');
const MAIN_MEDIA_TIMEOUT_MS = integer('MAIN_MEDIA_TIMEOUT_MS', 5000, 200, 15000);
const MAIN_MEDIA_MAX_BYTES = integer('MAIN_MEDIA_MAX_BYTES', 8 * 1024 * 1024, 1024, 32 * 1024 * 1024);
const MEDIA_PROXY_CACHE_BYTES = integer('MEDIA_PROXY_CACHE_BYTES', 48 * 1024 * 1024, 0, 512 * 1024 * 1024);
if (MAIN_MEDIA_BASE && !/^https?:\/\/[^\s/]+/i.test(MAIN_MEDIA_BASE)) {
  errors.push('MAIN_MEDIA_BASE 必须是 http(s) 地址');
}

const ADMIN_PASSWORD = raw('ADMIN_PASSWORD');
const IP_SALT = raw('IP_SALT');
const NOTIFY_WEBHOOK_URL = text('NOTIFY_WEBHOOK_URL', '');
const OFFSITE_DIR = text('OFFSITE_DIR', '') ? path.resolve(text('OFFSITE_DIR', '')) : '';

/* 代码实际读取的服务端变量；_tools/config-gate.mjs 用它对齐 .env.example 与 compose。
   PRODUCTS_SYNC_* 只被同步工具读取，显式标成工具专用，不要求进入容器。 */
const ENV_KEYS = [
  'PORT', 'NODE_ENV', 'DATA_DIR', 'LEADS_MAX_BYTES', 'LEADS_FSYNC', 'OFFSITE_DIR', 'FATAL_LIMIT',
  'CONTACT_RATE_MAX', 'CONTACT_GLOBAL_MAX', 'RECOMMEND_RATE_MAX', 'RECOMMEND_GLOBAL_MAX',
  'LOG_GLOBAL_MAX', 'ADVISOR_METRICS_ENABLED', 'ADMIN_LOGIN_RATE_MAX', 'ADMIN_LOGIN_GLOBAL_MAX',
  'ADMIN_IMPORT_MAX_BYTES', 'ADMIN_ARCHIVE_INLINE_MAX',
  'TRUST_PROXY', 'TRUST_PROXY_HOPS', 'TRUST_PROXY_HEADER',
  'ADMIN_PASSWORD', 'IP_SALT', 'NOTIFY_WEBHOOK_URL',
  'LLM_API_KEY', 'LLM_BASE_URL', 'LLM_MODEL',
  'PRODUCTS_OVERLAY', 'PRODUCTS_SYNC_ALLOW_APPLY', 'MAIN_CATALOG_URL', 'MAIN_CATALOG_TOKEN',
  'RECOMMEND_PROVIDER', 'MAIN_AI_URL', 'MAIN_AI_TOKEN', 'MAIN_AI_TIMEOUT_MS',
  'MAIN_MEDIA_BASE', 'MAIN_MEDIA_TIMEOUT_MS', 'MAIN_MEDIA_MAX_BYTES', 'MEDIA_PROXY_CACHE_BYTES',
];
const TOOL_ENV_KEYS = ['PRODUCTS_SYNC_URL', 'PRODUCTS_SYNC_TOKEN'];

if (errors.length) {
  const e = new Error('配置无效（服务不启动）：\n- ' + errors.join('\n- '));
  e.code = 'CONFIG_INVALID';
  throw e;
}

module.exports = Object.freeze({
  PORT, NODE_ENV, PRODUCTION, DATA_DIR, LEADS_MAX_BYTES, LEADS_FSYNC, OFFSITE_DIR, FATAL_LIMIT,
  CONTACT_RATE_MAX, CONTACT_GLOBAL_MAX, RECOMMEND_RATE_MAX, RECOMMEND_GLOBAL_MAX,
  LOG_GLOBAL_MAX, ADVISOR_METRICS_ENABLED, ADMIN_LOGIN_RATE_MAX, ADMIN_LOGIN_GLOBAL_MAX,
  ADMIN_IMPORT_MAX_BYTES, ADMIN_ARCHIVE_INLINE_MAX,
  TRUST_PROXY, TRUST_PROXY_HOPS, TRUST_PROXY_HEADER,
  ADMIN_PASSWORD, IP_SALT, NOTIFY_WEBHOOK_URL,
  LLM_API_KEY, LLM_BASE_URL, LLM_MODEL, PRODUCTS_OVERLAY,
  PRODUCTS_SYNC_ALLOW_APPLY, MAIN_CATALOG_URL, MAIN_CATALOG_TOKEN,
  RECOMMEND_PROVIDER, MAIN_AI_URL, MAIN_AI_TOKEN, MAIN_AI_TIMEOUT_MS,
  MAIN_MEDIA_BASE, MAIN_MEDIA_TIMEOUT_MS, MAIN_MEDIA_MAX_BYTES, MEDIA_PROXY_CACHE_BYTES,
  ENV_KEYS, TOOL_ENV_KEYS,
});
