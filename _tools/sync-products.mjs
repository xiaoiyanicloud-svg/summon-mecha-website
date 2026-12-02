#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   _tools/sync-products.mjs — 小程序商品库 → 官网商品库 同步
   ─────────────────────────────────────────────────────────────
   用法（配置 .env 后）：
     PRODUCTS_SYNC_URL=https://小程序后端/api/products
     PRODUCTS_SYNC_TOKEN=你的接口令牌
     node _tools/sync-products.mjs
     node _tools/sync-products.mjs --self-test   # 不联网，校验映射/校验/原子写

   流程：拉取 → normalizeSource → mapItem 字段映射
        → validateCatalog 整包校验 → 备份旧文件 → 原子替换
   边界：这是同步工具，不是服务端导入事务；运行时应确保没有并发写
        products.json，且服务端不需要重启（products.load 按 mtime 失效）。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createDurable } = require('../server/store/durable.js');
const durable = createDurable(true);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = process.env.PRODUCTS_SYNC_URL || '';
const TOKEN = process.env.PRODUCTS_SYNC_TOKEN || '';
/* 必须和 server/config.js 的 DATA_DIR 默认值一致；显式 DATA_DIR 优先，
   否则从仓库根定位，不能依赖调用者当前目录。 */
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'server', 'data'));
const OUT = path.join(DATA_DIR, 'products.json');

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function i18n(value, raw, fallbackKey) {
  if (isObject(value)) {
    return {
      zh: String(value.zh || ''),
      en: String(value.en || ''),
      ja: String(value.ja || ''),
    };
  }
  return {
    zh: String((raw && (raw[fallbackKey] || raw.title || raw.name)) || ''),
    en: String((raw && (raw[fallbackKey + 'En'] || raw.nameEn)) || ''),
    ja: String((raw && (raw[fallbackKey + 'Ja'] || raw.nameJa)) || ''),
  };
}

function normalizeSource(raw) {
  if (Array.isArray(raw)) return raw;
  if (!isObject(raw)) return null;
  for (const key of ['products', 'data', 'list']) {
    if (Array.isArray(raw[key])) return raw[key];
  }
  return null;
}

function toRate(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : value;
}

/* 小程序 SKU → 商品库 schema。
   源已是 schema 形状时保持 en/ja 与四字段；只有标题时只填 name.zh，
   由 validateCatalog 拒绝，不再把空字段静默写进线上。 */
function mapItem(raw, idx) {
  if (!isObject(raw)) throw new Error('第 ' + (idx + 1) + ' 个源商品不是对象');
  const rawId = raw.id !== undefined && raw.id !== null && String(raw.id).trim()
    ? String(raw.id)
    : String(raw.skuId !== undefined && raw.skuId !== null ? raw.skuId : idx);
  const id = rawId.startsWith('P-') ? rawId : 'P-' + rawId;
  return {
    id: id,
    name: i18n(raw.name, raw, 'name'),
    scenarios: Array.isArray(raw.scenarios)
      ? raw.scenarios.map(String)
      : (Array.isArray(raw.keywords) ? raw.keywords.map(String) : []),
    qty: String(raw.qty !== undefined ? raw.qty : (raw.quantity !== undefined ? raw.quantity : '')),
    scene: i18n(raw.scene, raw, 'scene'),
    deploy: i18n(raw.deploy, raw, 'deploy'),
    delivery: i18n(raw.delivery, raw, 'delivery'),
    dailyRate: toRate(raw.dailyRate !== undefined ? raw.dailyRate : raw.price),
    sourceSkuId: raw.sourceSkuId !== undefined ? raw.sourceSkuId : (raw.id !== undefined ? raw.id : (raw.skuId !== undefined ? raw.skuId : null)),
  };
}

function validateCatalog(payload) {
  if (!isObject(payload) || !Array.isArray(payload.products) || !payload.products.length) {
    return 'products 必须是非空数组';
  }
  const ids = new Set();
  for (let i = 0; i < payload.products.length; i++) {
    const p = payload.products[i];
    const where = '第 ' + (i + 1) + ' 个商品';
    if (!isObject(p)) return where + '不是对象';
    if (!nonEmptyString(p.id)) return where + ' id 为空';
    if (ids.has(p.id)) return where + ' id 重复：' + p.id;
    ids.add(p.id);
    if (!isObject(p.name)) return where + ' name 不是对象';
    for (const lg of ['zh', 'en', 'ja']) {
      if (!nonEmptyString(p.name[lg])) return where + ' name.' + lg + ' 为空';
    }
    if (!Array.isArray(p.scenarios) || !p.scenarios.length) return where + ' scenarios 为空';
    for (const s of p.scenarios) if (!nonEmptyString(s)) return where + ' scenarios 含空值';
    if (!nonEmptyString(p.qty)) return where + ' qty 为空';
    for (const f of ['scene', 'deploy', 'delivery']) {
      if (!isObject(p[f])) return where + ' ' + f + ' 不是对象';
      for (const lg of ['zh', 'en', 'ja']) {
        if (!nonEmptyString(p[f][lg])) return where + ' ' + f + '.' + lg + ' 为空';
      }
    }
    if (p.dailyRate !== null && p.dailyRate !== undefined &&
        (typeof p.dailyRate !== 'number' || !Number.isFinite(p.dailyRate))) {
      return where + ' dailyRate 必须是数字或 null';
    }
  }
  return null;
}

function buildCatalog(raw, now) {
  const list = normalizeSource(raw);
  if (!list) throw new Error('接口返回不是数组，也没有 products/data/list 数组');
  if (!list.length) throw new Error('接口返回空列表');
  const products = list.map(mapItem);
  const out = {
    version: (now || new Date()).toISOString().slice(0, 10),
    source: 'miniprogram',
    products: products,
  };
  const err = validateCatalog(out);
  if (err) throw new Error('商品库校验失败：' + err);
  return out;
}

/* 旧文件先备份，再用 tmp + fsync + rename 原子替换；校验失败时旧文件完全不动。 */
function writeCatalog(payload, file) {
  const target = file || OUT;
  const err = validateCatalog(payload);
  if (err) throw new Error('拒绝写入：' + err);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target)) fs.copyFileSync(target, target + '.bak');
  durable.writeFileDurable(target, JSON.stringify(payload, null, 2));
  return { file: target, count: payload.products.length };
}

function assert(name, ok, detail) {
  if (!ok) throw new Error(name + (detail ? '：' + detail : ''));
}

function runSelfTest() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-sync-selftest-'));
  const file = path.join(dir, 'products.json');
  try {
    const raw = {
      id: 'sku-1', title: '迎宾机器人', nameEn: 'Reception robot', nameJa: '受付ロボット',
      scenarios: ['展厅', 'mall'], qty: '×2',
      scene: { zh: '大堂', en: 'Lobby', ja: 'ロビー' },
      deploy: { zh: '提前一天', en: 'One day before', ja: '前日' },
      delivery: { zh: '含操作员', en: 'Operator included', ja: 'オペレーター込み' },
      price: 1000,
    };
    const mapped = mapItem(raw, 0);
    assert('mapItem 保留多语言与四字段', mapped.name.en === 'Reception robot' &&
      mapped.scene.ja === 'ロビー' && mapped.qty === '×2' && mapped.dailyRate === 1000);
    assert('mapItem 分配稳定 id', mapped.id === 'P-sku-1' && mapped.sourceSkuId === 'sku-1');
    assert('合法商品通过校验', validateCatalog({ products: [mapped] }) === null);
    let throwNull = false;
    try { mapItem(null, 0); } catch (e) { throwNull = /不是对象/.test(e.message); }
    assert('源 null 条目被明确拒绝', throwNull);
    assert('缺英文名被拒绝', /name\.en/.test(validateCatalog({ products: [Object.assign({}, mapped, { name: { zh: 'a', en: '', ja: 'c' } })] })));
    assert('缺 qty 被拒绝', /qty/.test(validateCatalog({ products: [Object.assign({}, mapped, { qty: '' })] })));
    assert('重复 id 被拒绝', /id 重复/.test(validateCatalog({ products: [mapped, mapped] })));
    assert('空 scenarios 被拒绝', /scenarios/.test(validateCatalog({ products: [Object.assign({}, mapped, { scenarios: [] })] })));

    fs.writeFileSync(file, JSON.stringify({ old: true }));
    const r = writeCatalog({ version: 'test', source: 'test', products: [mapped] }, file);
    assert('原子写保留旧 .bak', r.count === 1 && JSON.parse(fs.readFileSync(file, 'utf8')).products.length === 1 &&
      JSON.parse(fs.readFileSync(file + '.bak', 'utf8')).old === true && !fs.existsSync(file + '.tmp'));
    let badWrite = false;
    try { writeCatalog({ products: [Object.assign({}, mapped, { qty: '' })] }, file); } catch (e) { badWrite = /拒绝写入/.test(e.message); }
    assert('校验失败不写文件', badWrite && JSON.parse(fs.readFileSync(file, 'utf8')).products.length === 1);
    console.log('✅ sync-products 自检通过：映射 / 整包校验 / 原子写 / 失败不落盘');
    return true;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
  }
}

async function main() {
  if (!URL_) {
    console.error('未配置 PRODUCTS_SYNC_URL（.env）。拿到小程序接口后填入再执行。');
    process.exit(1);
  }
  let raw;
  try {
    const res = await fetch(URL_, { headers: TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {} });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    raw = await res.json();
  } catch (e) {
    console.error('拉取或解析失败：' + e.message + '，未写入。');
    process.exit(1);
  }
  let out;
  try {
    out = buildCatalog(raw);
  } catch (e) {
    console.error(e.message + '，未写入。');
    process.exit(1);
  }
  try {
    const r = writeCatalog(out);
    console.log('已写入', r.file, '·', r.count, '个商品 · 旧文件已备份为 .bak');
    console.log('提醒：AI 召唤缓存 10 分钟，最长 10 分钟后全网生效。');
  } catch (e) {
    console.error('写入失败：' + e.message);
    process.exit(1);
  }
}

if (process.argv.includes('--self-test')) {
  try { runSelfTest(); process.exit(0); }
  catch (e) { console.error('✗ sync-products 自检失败：' + e.message); process.exit(1); }
} else {
  main().catch(function (e) { console.error('同步失败：' + e.message); process.exit(1); });
}
