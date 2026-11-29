#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   _tools/sync-products.mjs — 小程序商品库 → 官网商品库 同步骨架
   ═══════════════════════════════════════════════════════════
   用法（配置 .env 后）：
     PRODUCTS_SYNC_URL=https://小程序后端/api/products
     PRODUCTS_SYNC_TOKEN=你的接口令牌
     node _tools/sync-products.mjs

   流程：拉取 → mapItem 字段映射（小程序 SKU → 商品库 schema）
        → 校验 → 备份旧文件 → 写 server/data/products.json
   ⚠ 映射函数 mapItem 目前是透传骨架——拿到小程序真实返回样例后，
     在 TODO 处补齐字段映射即可，其余流程已就绪。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';

const URL_ = process.env.PRODUCTS_SYNC_URL || '';
const TOKEN = process.env.PRODUCTS_SYNC_TOKEN || '';
const OUT = path.resolve('server/data/products.json');

if (!URL_) {
  console.error('未配置 PRODUCTS_SYNC_URL（.env）。拿到小程序接口后填入再执行。');
  process.exit(1);
}

/* ── 小程序 SKU → 商品库条目映射（拿到真实样例后在此补字段映射） ── */
function mapItem(raw, idx) {
  // TODO(等小程序样例): 典型映射如下——按真实字段名替换
  // name:  { zh: raw.title || raw.name, en: raw.nameEn || '', ja: raw.nameJa || '' }
  // scenarios: 从 raw.category / raw.desc 提取场景关键词
  // qty / scene / deploy / delivery: 从详情描述提取或留空人工补
  // sourceSkuId: raw.id || raw.skuId
  return {
    id: 'P-' + (raw.id || raw.skuId || idx),
    name: { zh: raw.title || raw.name || '', en: '', ja: '' },
    scenarios: [],
    qty: '',
    scene: { zh: '', en: '', ja: '' },
    deploy: { zh: '', en: '', ja: '' },
    delivery: { zh: '', en: '', ja: '' },
    dailyRate: raw.price ?? null,
    sourceSkuId: raw.id || raw.skuId || null,
  };
}

const res = await fetch(URL_, { headers: TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {} });
if (!res.ok) { console.error('拉取失败 HTTP ' + res.status); process.exit(1); }
const raw = await res.json();
const list = Array.isArray(raw) ? raw : (raw.products || raw.data || []);
if (!list.length) { console.error('接口返回空列表，未写入。'); process.exit(1); }

const products = list.map(mapItem).filter(function (p) { return p.name.zh; });
if (!products.length) { console.error('映射后无有效条目（name.zh 全空），未写入。检查 mapItem。'); process.exit(1); }

const out = { version: new Date().toISOString().slice(0, 10), source: 'miniprogram', products: products };

/* 备份旧文件再写 */
if (fs.existsSync(OUT)) fs.copyFileSync(OUT, OUT + '.bak');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log('已写入', OUT, '·', products.length, '个商品 · 旧文件已备份为 .bak');
console.log('提醒：AI 召唤缓存 10 分钟，最长 10 分钟后全网生效。');
