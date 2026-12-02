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

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 商品 schema 回归失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 商品 schema 回归通过（' + results.length + ' 项）');
