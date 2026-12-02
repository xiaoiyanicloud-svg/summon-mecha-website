#!/usr/bin/env node
/* _tools/rules-gate.mjs — rules.json 缓存与显式失败门禁
   - 同 mtime / 同 size 替换规则文件，必须按 ctime 签名重新加载
   - 损坏规则必须显式记录 rulesError，而不是静默当“没有自定义规则”
   - 修复后必须能恢复自定义规则
*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sm-rules-gate-'));
}

function rule(test, marker) {
  return {
    test: test,
    result: {
      robot: { zh: '机器人' + marker, en: 'Robot ' + marker, ja: 'ロボット' + marker },
      scene: { zh: '测试场景', en: 'Test scene', ja: 'テスト現場' },
      deploy: { zh: '测试部署', en: 'Test deploy', ja: 'テスト導入' },
      delivery: { zh: '测试交付', en: 'Test delivery', ja: 'テスト提供' },
    },
  };
}

const dir = tempDir();
process.env.DATA_DIR = dir;
process.env.NODE_ENV = 'development';
process.env.ADMIN_PASSWORD = 'rules-gate-pass';
process.env.LLM_API_KEY = '';
const recommend = require(path.join(ROOT, 'server', 'recommend.js'));
const file = path.join(dir, 'rules.json');

const firstRule = rule('alpha', 'A');
fs.writeFileSync(file, JSON.stringify([firstRule]));
fs.utimesSync(file, 1700000000, 1700000000);
const before = fs.statSync(file);
const r1 = recommend.testNeed('alpha');
check('自定义规则首次生效', r1.custom === true && r1.result.robot.zh === '机器人A',
  'custom=' + r1.custom + ' robot=' + r1.result.robot.zh);
check('有效规则没有错误标记', !recommend.status().rulesError,
  'rulesError=' + JSON.stringify(recommend.status().rulesError || null));

const changedRule = rule('bravo', 'B');
fs.writeFileSync(file, JSON.stringify([changedRule]));
fs.utimesSync(file, 1700000000, 1700000000);
const after = fs.statSync(file);
const r2 = recommend.testNeed('bravo');
check('同 mtime / 同 size 替换仍按新规则匹配',
  after.mtimeMs === before.mtimeMs && after.size === before.size &&
    r2.custom === true && r2.result.robot.zh === '机器人B',
  'mtimeSame=' + (after.mtimeMs === before.mtimeMs) + ' sizeSame=' + (after.size === before.size) +
    ' custom=' + r2.custom + ' robot=' + r2.result.robot.zh);

fs.writeFileSync(file, '{"rules":[');
const r3 = recommend.testNeed('alpha');
const err = recommend.status().rulesError || '';
check('损坏规则显式记录错误并回落内置规则',
  r3.result.robot.zh === '定制机器人（按需配置）' && /JSON|规则/.test(err),
  'robot=' + r3.result.robot.zh + ' rulesError=' + JSON.stringify(err));

fs.writeFileSync(file, JSON.stringify({ rules: [] }));
const r5 = recommend.testNeed('alpha');
check('非数组规则显式报错', r5.result.robot.zh === '定制机器人（按需配置）' &&
  /数组/.test(recommend.status().rulesError || ''),
  'robot=' + r5.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([{ test: 'alpha' }]));
const r6 = recommend.testNeed('alpha');
check('缺 result 的规则条目显式报错', r6.result.robot.zh === '定制机器人（按需配置）' &&
  /第 1 条/.test(recommend.status().rulesError || ''),
  'robot=' + r6.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([{ test: ' ', result: firstRule.result }]));
const r7 = recommend.testNeed('alpha');
check('空 test 的规则条目显式报错', r7.result.robot.zh === '定制机器人（按需配置）' &&
  /test 为空/.test(recommend.status().rulesError || ''),
  'robot=' + r7.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([firstRule]));
const r4 = recommend.testNeed('alpha');
check('规则修复后恢复自定义匹配',
  r4.custom === true && r4.result.robot.zh === '机器人A' && !recommend.status().rulesError,
  'custom=' + r4.custom + ' robot=' + r4.result.robot.zh + ' rulesError=' +
    JSON.stringify(recommend.status().rulesError || null));

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 规则缓存门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 规则缓存门禁通过（' + results.length + ' 项）');
