#!/usr/bin/env node
/* _tools/product-schema-regress.mjs — 商品库 schema 单一真相回归 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validateProducts } = require('../server/product-schema.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sample = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools', 'products.sample.json'), 'utf8'));
const base = sample.products[0];
const copy = (patch) => Object.assign(JSON.parse(JSON.stringify(base)), patch || {});

const results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: !!ok, detail: detail || '' });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok ? '' : '  ' + detail));
}

check('样例商品库通过', validateProducts(sample) === null, String(validateProducts(sample)));
check('null 仍表示清空', validateProducts(null) === null);
check('空数组仍表示清空', validateProducts({ products: [] }) === null);
check('坏元素被拒绝', /不是对象/.test(validateProducts({ products: [null] })));
check('缺 id 被拒绝', /id 为空/.test(validateProducts({ products: [copy({ id: '' })] })));
check('重复 id 被拒绝', /id 重复/.test(validateProducts({ products: [base, base] })));
check('name 非对象被拒绝', /name 不是对象/.test(validateProducts({ products: [copy({ name: 'x' })] })));
check('name.en 为空被拒绝', /name\.en 为空/.test(validateProducts({ products: [copy({ name: { zh: '中', en: '', ja: '日' } })] })));
check('scenarios 为空被拒绝', /scenarios 为空/.test(validateProducts({ products: [copy({ scenarios: [] })] })));
check('scenarios 含空值被拒绝', /scenarios 含空值/.test(validateProducts({ products: [copy({ scenarios: ['ok', ''] })] })));
check('qty 为空被拒绝', /qty 为空/.test(validateProducts({ products: [copy({ qty: '' })] })));
check('scene.ja 为空被拒绝', /scene\.ja 为空/.test(validateProducts({ products: [copy({ scene: { zh: '中', en: 'en', ja: '' } })] })));
check('dailyRate 字符串被拒绝', /dailyRate 必须是数字或 null/.test(validateProducts({ products: [copy({ dailyRate: '1000' })] })));
check('dailyRate NaN 被拒绝', /dailyRate 必须是数字或 null/.test(validateProducts({ products: [copy({ dailyRate: NaN })] })));
check('额外字段被允许', validateProducts({ products: [copy({ internalNote: 'x' })] }) === null);
check('两个完整商品通过', validateProducts({ products: [base, sample.products[1]] }) === null);
check('商品条数超过 1000 被拒绝', /1000/.test(validateProducts({
  products: Array.from({ length: 1001 }, (_, i) => copy({ id: 'P-count-' + i })),
})));
check('id 超过 128 字符被拒绝', /id 超过 128/.test(validateProducts({ products: [copy({ id: 'P-' + 'x'.repeat(128) })] })));
check('name 超过 200 字符被拒绝', /name\.zh 超过 200/.test(validateProducts({ products: [copy({ name: { zh: '机'.repeat(201), en: 'x', ja: 'x' } })] })));
check('scenarios 超过 50 项被拒绝', /scenarios 超过 50/.test(validateProducts({ products: [copy({ scenarios: Array(51).fill('x') })] })));
check('scenario 单条超过 2000 字符被拒绝', /scenarios 单条超过 2000/.test(validateProducts({ products: [copy({ scenarios: ['x'.repeat(2001)] })] })));
check('qty 超过 100 字符被拒绝', /qty 超过 100/.test(validateProducts({ products: [copy({ qty: 'x'.repeat(101) })] })));
const heavy = copy({
  id: 'P-heavy',
  name: { zh: '机'.repeat(200), en: 'x'.repeat(200), ja: 'x'.repeat(200) },
  scene: { zh: '机'.repeat(2000), en: 'x'.repeat(2000), ja: 'x'.repeat(2000) },
  deploy: { zh: '机'.repeat(2000), en: 'x'.repeat(2000), ja: 'x'.repeat(2000) },
  delivery: { zh: '机'.repeat(2000), en: 'x'.repeat(2000), ja: 'x'.repeat(2000) },
});
check('商品库超过 4MB 被拒绝', /4MB/.test(validateProducts({
  products: Array.from({ length: 140 }, (_, i) => Object.assign({}, heavy, { id: 'P-heavy-' + i })),
})));

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 商品 schema 回归失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 商品 schema 回归通过（' + results.length + ' 项）');
