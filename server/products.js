/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/products.js
   商品库加载器：data/products.json（小程序同步或手动放置）。
   契约：
     - 文件不存在 / null / { products: [] } → 视为「无商品库」，
       上层（recommend.js）跳过知识注入，行为与从前一致。
     - 文件存在但 JSON 损坏 / schema 不符 → 启动日志明确警告；
       load() 抛错，/api/recommend 返回 500，静态页与线索提交不受影响。
     - mtime 缓存：文件更新即生效，无需重启。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const schema = require('./product-schema');

const FILE = path.join(store.DATA_DIR, 'products.json');

let cache = { sig: '', mtimeMs: 0, data: null };

function statSignature(st) {
  /* mtime 单独不够：手工替换可以把 mtime 改回去；ctime + size 一起参与，
     同一时间戳、同一大小的替换仍能失效缓存。 */
  return st.mtimeMs + ':' + st.ctimeMs + ':' + st.size;
}

/* 读取 + 严格校验。文件不存在返回 null；存在但不合法则抛错：
   启动时由 index.js 记录明确警告，请求时由 /api/recommend 返回 500。 */
function readCatalog() {
  let st;
  try { st = fs.statSync(FILE); }
  catch (e) {
    if (e.code === 'ENOENT') return null;
    const err = new Error('products.json 读取失败：' + e.message);
    err.code = 'PRODUCTS_IO';
    throw err;
  }
  if (st.size > schema.MAX_PRODUCTS_BYTES) {
    const err = new Error('products.json 超过 ' + Math.round(schema.MAX_PRODUCTS_BYTES / 1024 / 1024) + 'MB');
    err.code = 'PRODUCTS_TOO_LARGE';
    throw err;
  }
  let text;
  try {
    text = fs.readFileSync(FILE, 'utf8');
  } catch (e) {
    const err = new Error('products.json 读取失败：' + e.message);
    err.code = 'PRODUCTS_IO';
    throw err;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    const err = new Error('products.json JSON 损坏：' + e.message);
    err.code = 'PRODUCTS_BAD_JSON';
    throw err;
  }
  if (data === null) return null;
  const bad = schema.validateProducts(data);
  if (bad) {
    const err = new Error('products.json 字段无效：' + bad);
    err.code = 'PRODUCTS_INVALID';
    throw err;
  }
  return data;
}

function assertValid() {
  readCatalog();
}

function load() {
  let st;
  try {
    st = fs.statSync(FILE);
  } catch (e) {
    if (e.code === 'ENOENT') {
      cache = { sig: '', mtimeMs: 0, data: null };
      return null;
    }
    const err = new Error('products.json 读取失败：' + e.message);
    err.code = 'PRODUCTS_IO';
    throw err;
  }
  const sig = statSignature(st);
  if (sig !== cache.sig) {
    const data = readCatalog();
    cache = { sig: sig, mtimeMs: st.mtimeMs, data: data };
  }
  return cache.data;
}

/* 缓存 key 用的版本号：文件 version 字段 + 文件签名。
   只用 mtime 会让“同 mtime 但 ctime/size 已变”的商品库在 recommend
   的 10 分钟缓存里继续命中旧结果。 */
function version() {
  load();
  return cache.data ? String((cache.data.version || cache.mtimeMs) + '|' + cache.sig) : '0';
}

function all() {
  const d = load();
  return (d && d.products) || [];
}

/* 导入/恢复共用的结构校验：字段完整性由 product-schema 统一负责。
   null 与空数组仍表示后台清空商品库；同步工具自行拒绝空源。 */
function validateProducts(payload) {
  return schema.validateProducts(payload);
}

/* 纯函数（可单测）：从商品列表构造 LLM 知识上下文。
   匹配：需求文本命中 scenarios/keywords 的商品优先；未命中且库小（≤6）时全量给出。
   输出紧凑文本块，空库/无匹配返回 ''（上层据此跳过注入）。 */
function buildContext(list, need) {
  if (!Array.isArray(list) || !list.length) return '';
  /* 坏条目（null / 标量 / 数组）不能进入匹配和取字段；
     手工放置的 products.json 或旧同步源可能带这种条目。 */
  const items = list.filter(function (p) { return p && typeof p === 'object' && !Array.isArray(p); });
  if (!items.length) return '';
  const s = String(need || '').toLowerCase();
  const hit = items.filter(function (p) {
    const keys = [].concat(p.scenarios || [], p.keywords || []);
    return keys.some(function (k) { return s.indexOf(String(k).toLowerCase()) >= 0; });
  });
  const chosen = hit.length ? hit.slice(0, 4) : (items.length <= 6 ? items.slice(0, 6) : []);
  if (!chosen.length) return '';
  const lines = chosen.map(function (p) {
    function seg(v) { return v && (typeof v === 'string' ? v : (v.zh || v.en || '')) || ''; }
    return ['- ' + seg(p.name) + (p.qty ? ' ' + p.qty : '')
      + ' | 场景: ' + seg(p.scene)
      + ' | 部署: ' + seg(p.deploy)
      + ' | 服务: ' + seg(p.delivery)
      + (p.dailyRate != null ? ' | 日租参考价: ' + p.dailyRate : '')].join('');
  });
  const out = lines.join('\n');
  return out.length > 2600 ? out.slice(0, 2600) : out;
}

function contextFor(need) { return buildContext(all(), need); }

module.exports = { load, version, all, contextFor, buildContext, validateProducts, assertValid, readCatalog, FILE };
