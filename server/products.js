/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/products.js
   商品库加载器：data/products.json（小程序同步或手动放置）。
   契约：
     - 文件不存在 / JSON 损坏 / 结构不对 → 一律视为「无商品库」，
       上层（recommend.js）据此跳过知识注入，行为与从前完全一致。
     - mtime 缓存：文件更新即生效，无需重启。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');

const FILE = path.join(store.DATA_DIR, 'products.json');

let cache = { mtimeMs: 0, data: null };

function load() {
  let mtimeMs = 0;
  try { mtimeMs = fs.statSync(FILE).mtimeMs; } catch (e) { cache = { mtimeMs: 0, data: null }; return null; }
  if (mtimeMs !== cache.mtimeMs) {
    let data = null;
    try {
      const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      if (j && Array.isArray(j.products) && j.products.length) data = j;
    } catch (e) { data = null; }   // 坏文件不当有库
    cache = { mtimeMs: mtimeMs, data: data };
  }
  return cache.data;
}

/* 缓存 key 用的版本号：文件 version 字段或 mtime */
function version() {
  load();
  return cache.data ? String(cache.data.version || cache.mtimeMs) : '0';
}

function all() {
  const d = load();
  return (d && d.products) || [];
}

/* 导入/恢复共用的结构校验：只要求外层是 { products: [...] }，且数组元素是对象。
   具体字段允许各来源不同，但 null / 标量 / 数组会在 buildContext 里解引用时炸掉。 */
function validateProducts(payload) {
  if (payload === null) return null;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Array.isArray(payload.products)) {
    return '必须是 { products: [...] } 或 null';
  }
  for (let i = 0; i < payload.products.length; i++) {
    const p = payload.products[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) return '第 ' + (i + 1) + ' 个商品不是对象';
  }
  return null;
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

module.exports = { load, version, all, contextFor, buildContext, validateProducts, FILE };
