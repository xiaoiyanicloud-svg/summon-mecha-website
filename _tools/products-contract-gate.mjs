#!/usr/bin/env node
/* _tools/products-contract-gate.mjs
   main 商品契约 → 官网 catalog 的适配门禁。不联网，只跑 fixture。 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { normalizeCatalog, loadFixture } = require(path.join(ROOT, 'server', 'product-source.js'));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}

const valid = loadFixture(path.join(ROOT, '_tools', 'fixtures', 'main-catalog.valid.json'));
const v = normalizeCatalog(valid);
check('valid：2 条商品、无隔离', v.catalog && v.catalog.products.length === 2 && v.issues.length === 0,
  'products=' + (v.catalog ? v.catalog.products.length : 'null') + ' issues=' + v.issues.length);
check('valid：sourceSkuId 保留', v.catalog && v.catalog.products[0].sourceSkuId === 'sku-reception',
  v.catalog ? v.catalog.products[0].sourceSkuId : 'null');
check('valid：三语名称保留', v.catalog && v.catalog.products[0].name.ja === '受付サービスロボット',
  v.catalog ? v.catalog.products[0].name.ja : 'null');
check('valid：dailyRate 是数字', v.catalog && v.catalog.products[0].dailyRate === 1800,
  v.catalog ? String(v.catalog.products[0].dailyRate) : 'null');

const partial = loadFixture(path.join(ROOT, '_tools', 'fixtures', 'main-catalog.partial.json'));
const p = normalizeCatalog(partial);
check('partial：只保留 1 条合法商品', p.catalog && p.catalog.products.length === 1,
  'products=' + (p.catalog ? p.catalog.products.length : 'null'));
check('partial：2 条坏数据被隔离', p.issues.length === 2, 'issues=' + p.issues.length);
check('partial：隔离原因包含 name.en', p.issues.some((x) => /name\.en/.test(x.message)),
  JSON.stringify(p.issues.map((x) => x.message)));
check('partial：隔离原因包含 qty', p.issues.some((x) => /qty/.test(x.message)),
  JSON.stringify(p.issues.map((x) => x.message)));
check('partial：deletedIds 保留', p.deletedIds.includes('sku-old'), JSON.stringify(p.deletedIds));

const dup = normalizeCatalog({
  version: 'dup',
  products: [
    { sourceSkuId: 'same', sku: 'A', name: { zh: '甲', en: 'A', ja: '甲' }, scenarios: ['x'], qty: '×1', scene: { zh: '场', en: 'S', ja: '場' }, deploy: { zh: '部', en: 'D', ja: '部' }, delivery: { zh: '交', en: 'L', ja: '交' }, dailyRate: null },
    { sourceSkuId: 'same', sku: 'B', name: { zh: '乙', en: 'B', ja: '乙' }, scenarios: ['x'], qty: '×1', scene: { zh: '场', en: 'S', ja: '場' }, deploy: { zh: '部', en: 'D', ja: '部' }, delivery: { zh: '交', en: 'L', ja: '交' }, dailyRate: null },
  ],
});
check('duplicate：重复 sourceSkuId 只留 1 条', dup.catalog.products.length === 1 && dup.issues.length === 1,
  'products=' + dup.catalog.products.length + ' issues=' + dup.issues.length);

const badPrice = normalizeCatalog({
  version: 'bad-price',
  products: [{ sourceSkuId: 'p1', sku: 'P1', name: { zh: '价', en: 'Price', ja: '価格' }, scenarios: ['x'], qty: '×1', scene: { zh: '场', en: 'S', ja: '場' }, deploy: { zh: '部', en: 'D', ja: '部' }, delivery: { zh: '交', en: 'L', ja: '交' }, dailyRate: '¥1,800/天' }],
});
check('bad price：字符串价格被隔离，不当日租', badPrice.catalog.products.length === 0 && /dailyRate/.test(badPrice.issues[0].message),
  JSON.stringify(badPrice.issues));

const badPayload = normalizeCatalog({ foo: 'bar' });
check('bad payload：明确返回错误', badPayload.catalog === null && badPayload.issues[0].code === 'BAD_PAYLOAD',
  JSON.stringify(badPayload.issues));

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ main 商品契约门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ main 商品契约门禁通过（' + results.length + ' 项）');
