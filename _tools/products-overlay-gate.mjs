#!/usr/bin/env node
/* _tools/products-overlay-gate.mjs
   base + overrides 合并门禁：官网编辑不被同步覆盖，坏覆盖回退 base。 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { normalizeCatalog, loadFixture } = require(path.join(ROOT, 'server', 'product-source.js'));
const { merge, diffCatalogs } = require(path.join(ROOT, 'server', 'products-overlay.js'));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}

const valid = loadFixture(path.join(ROOT, '_tools', 'fixtures', 'main-catalog.valid.json'));
const base = normalizeCatalog(valid).catalog;
const siteOnly = {
  id: 'P-site-1',
  sourceSkuId: 'site-only-1',
  name: { zh: '官网专属机型', en: 'Website-only model', ja: 'サイト限定モデル' },
  scenarios: ['官网', 'website'],
  qty: '×1',
  scene: { zh: '官网首屏', en: 'Website hero', ja: 'サイトヒーロー' },
  deploy: { zh: '线上展示', en: 'Online display', ja: 'オンライン展示' },
  delivery: { zh: '即时', en: 'Instant', ja: '即時' },
  dailyRate: null,
};

const merged = merge(base, {
  version: 'ov-1',
  items: {
    'sku-reception': {
      name: { zh: '迎宾机器人（官网版）' },
      qty: '×4',
      dailyRate: 2000,
      visible: false,
      sort: 1,
      internalField: 'must-not-leak',
    },
    'orphan-sku': { name: { zh: '孤儿覆盖' } },
  },
  siteOnly: [siteOnly],
});

check('merge：base 2 + siteOnly 1 = all 3', merged.all.length === 3, 'all=' + merged.all.length);
check('merge：隐藏后 visible 2 条', merged.products.length === 2, 'visible=' + merged.products.length);
const rec = merged.all.find((p) => p.sourceSkuId === 'sku-reception');
check('override：官网中文名生效', rec && rec.name.zh === '迎宾机器人（官网版）', rec ? rec.name.zh : 'null');
check('override：英文名保留 base', rec && rec.name.en === 'Reception service robot', rec ? rec.name.en : 'null');
check('override：qty 生效', rec && rec.qty === '×4', rec ? rec.qty : 'null');
check('override：dailyRate 生效', rec && rec.dailyRate === 2000, rec ? String(rec.dailyRate) : 'null');
check('override：未知字段不进入结果', rec && rec.internalField === undefined, rec ? JSON.stringify(rec.internalField) : 'null');
check('override：visible=false 被过滤', !merged.products.some((p) => p.sourceSkuId === 'sku-reception'));
check('orphan：未匹配的 override 被报告', merged.orphans.includes('orphan-sku'), JSON.stringify(merged.orphans));
check('siteOnly：进入 visible', merged.products.some((p) => p.sourceSkuId === 'site-only-1'));

const bad = merge(base, { items: { 'sku-hotel': { qty: '' } } });
const hotel = bad.all.find((p) => p.sourceSkuId === 'sku-hotel');
check('坏 override：回退 base qty', hotel && hotel.qty === '×3', hotel ? hotel.qty : 'null');
check('坏 override：记录 issue', bad.issues.length === 1 && bad.issues[0].code === 'OVERRIDE_INVALID',
  JSON.stringify(bad.issues));

const diff = diffCatalogs(base, { products: merged.all });
check('diff：新增 siteOnly', diff.added.includes('site-only-1'), JSON.stringify(diff.added));
check('diff：更新 reception', diff.updated.includes('sku-reception'), JSON.stringify(diff.updated));
check('diff：没有误删', diff.removed.length === 0, JSON.stringify(diff.removed));

const empty = merge(base, null);
check('无 overrides：仍返回 base 2 条', empty.all.length === 2 && empty.products.length === 2,
  'all=' + empty.all.length + ' visible=' + empty.products.length);

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ base/overrides 合并门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ base/overrides 合并门禁通过（' + results.length + ' 项）');
