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
import { Worker } from 'node:worker_threads';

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

let workerSeq = 0;
function workerCall(w, body) {
  return new Promise(function (resolve, reject) {
    const id = ++workerSeq;
    const timer = setTimeout(function () { cleanup(); reject(new Error('worker gate timeout')); }, 3000);
    function cleanup() {
      clearTimeout(timer);
      w.off('message', onMessage);
      w.off('error', onError);
    }
    function onMessage(msg) {
      if (!msg || msg.id !== id) return;
      cleanup();
      resolve(msg);
    }
    function onError(e) { cleanup(); reject(e); }
    w.on('message', onMessage);
    w.on('error', onError);
    w.postMessage(Object.assign({ id: id }, body));
  });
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
process.env.MAIN_AI_URL = '';
process.env.RECOMMEND_PROVIDER = 'local';
const recommend = require(path.join(ROOT, 'server', 'recommend.js'));
const file = path.join(dir, 'rules.json');

const firstRule = rule('alpha', 'A');
fs.writeFileSync(file, JSON.stringify([firstRule]));
fs.utimesSync(file, 1700000000, 1700000000);
const before = fs.statSync(file);
const coldStart = Date.now();
const r1 = await recommend.testNeed('alpha');
const coldMs = Date.now() - coldStart;
check('自定义规则首次生效', r1.custom === true && r1.result.robot.zh === '机器人A',
  'custom=' + r1.custom + ' robot=' + r1.result.robot.zh + ' cold=' + coldMs + 'ms');
check('有效规则没有错误标记', !recommend.status().rulesError,
  'rulesError=' + JSON.stringify(recommend.status().rulesError || null));

const rawA = await recommend.preview({ need: 'alpha', lang: 'zh' });
const pubA = await recommend({ need: 'alpha', lang: 'zh' });
const sameTestB = rule('alpha', 'B');
fs.writeFileSync(file, JSON.stringify([sameTestB]));
fs.utimesSync(file, 1700000000, 1700000000);
const pubB = await recommend({ need: 'alpha', lang: 'zh' });
const rawB = await recommend.preview({ need: 'alpha', lang: 'zh' });
check('规则内容变化使推荐缓存失效',
  rawA.robot.zh === '机器人A' && rawB.robot.zh === '机器人B',
  'before=' + rawA.robot.zh + ' after=' + rawB.robot.zh);
check('自定义规则原文不会当成核验结果', [pubA, pubB].every(x =>
  x.mode === 'assessment' && x.robot.zh === '待确认设备需求' && !/机器人[AB]/.test(JSON.stringify(x))));

const changedRule = rule('bravo', 'B');
fs.writeFileSync(file, JSON.stringify([changedRule]));
fs.utimesSync(file, 1700000000, 1700000000);
const after = fs.statSync(file);
const r2 = await recommend.testNeed('bravo');
check('同 mtime / 同 size 替换仍按新规则匹配',
  after.mtimeMs === before.mtimeMs && after.size === before.size &&
    r2.custom === true && r2.result.robot.zh === '机器人B',
  'mtimeSame=' + (after.mtimeMs === before.mtimeMs) + ' sizeSame=' + (after.size === before.size) +
    ' custom=' + r2.custom + ' robot=' + r2.result.robot.zh);

fs.writeFileSync(file, '{"rules":[');
const r3 = await recommend.testNeed('alpha');
const err = recommend.status().rulesError || '';
check('损坏规则显式记录错误并回落内置规则',
  r3.result.robot.zh === '定制机器人（按需配置）' && /JSON|规则/.test(err),
  'robot=' + r3.result.robot.zh + ' rulesError=' + JSON.stringify(err));

fs.writeFileSync(file, JSON.stringify({ rules: [] }));
const r5 = await recommend.testNeed('alpha');
check('非数组规则显式报错', r5.result.robot.zh === '定制机器人（按需配置）' &&
  /数组/.test(recommend.status().rulesError || ''),
  'robot=' + r5.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([{ test: 'alpha' }]));
const r6 = await recommend.testNeed('alpha');
check('缺 result 的规则条目显式报错', r6.result.robot.zh === '定制机器人（按需配置）' &&
  /第 1 条/.test(recommend.status().rulesError || ''),
  'robot=' + r6.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([{ test: 'alpha', result: { robot: firstRule.result.robot } }]));
const r6b = await recommend.testNeed('alpha');
check('result 缺 scene / deploy / delivery 显式报错', r6b.result.robot.zh === '定制机器人（按需配置）' &&
  /result\.scene/.test(recommend.status().rulesError || ''),
  'robot=' + r6b.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

const longResult = rule('alpha', 'L').result;
longResult.robot.zh = '机'.repeat(2001);
fs.writeFileSync(file, JSON.stringify([{ test: 'alpha', result: longResult }]));
const r6c = await recommend.testNeed('alpha');
check('result 单字段超过 2000 字符被拒绝', r6c.result.robot.zh === '定制机器人（按需配置）' &&
  /result\.robot\.zh 超过 2000/.test(recommend.status().rulesError || ''),
  'robot=' + r6c.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([{ test: ' ', result: firstRule.result }]));
const r7 = await recommend.testNeed('alpha');
check('空 test 的规则条目显式报错', r7.result.robot.zh === '定制机器人（按需配置）' &&
  /test 为空/.test(recommend.status().rulesError || ''),
  'robot=' + r7.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([firstRule]));
const r4 = await recommend.testNeed('alpha');
check('规则修复后恢复自定义匹配',
  r4.custom === true && r4.result.robot.zh === '机器人A' && !recommend.status().rulesError,
  'custom=' + r4.custom + ' robot=' + r4.result.robot.zh + ' rulesError=' +
    JSON.stringify(recommend.status().rulesError || null));

const redosRule = { test: '^(a+)+$', result: rule('R', 'R').result };
fs.writeFileSync(file, JSON.stringify([redosRule]));
let maxGap = 0, lastTick = Date.now();
const ticker = setInterval(function () {
  const now = Date.now();
  maxGap = Math.max(maxGap, now - lastTick);
  lastTick = now;
}, 20);
const started = Date.now();
const r8 = await recommend.testNeed('a'.repeat(30) + '!');
const elapsed = Date.now() - started;
clearInterval(ticker);
check('灾难性回溯规则被超时隔离',
  r8.timeout === true && elapsed < 2000 && maxGap < 200 && r8.result.robot.zh === '定制机器人（按需配置）',
  'timeout=' + r8.timeout + ' elapsed=' + elapsed + 'ms maxGap=' + maxGap + 'ms robot=' + r8.result.robot.zh);

const pubStart = Date.now();
const pub1 = await recommend({ need: 'a'.repeat(30) + '!', lang: 'zh' });
const pubMs = Date.now() - pubStart;
const pub2Start = Date.now();
const pub2 = await recommend({ need: 'a'.repeat(30) + '!', lang: 'zh' });
const pub2Ms = Date.now() - pub2Start;
check('公开推荐路径也隔离 ReDoS，且同 key 二次命中缓存',
  pub1.robot && pub1.robot.zh === '待确认设备需求' && pub1.mode === 'assessment' &&
    pub1.source === 'rules' && pubMs < 2000 && pub2Ms < 100,
  'first=' + pubMs + 'ms second=' + pub2Ms + 'ms robot=' + (pub1.robot && pub1.robot.zh));

const realNow = Date.now;
let pub3, pub3Ms;
try {
  Date.now = function () { return realNow() + 31 * 1000; };
  const pub3Start = Date.now();
  pub3 = await recommend({ need: 'a'.repeat(30) + '!', lang: 'zh' });
  pub3Ms = Date.now() - pub3Start;
} finally {
  Date.now = realNow;
}
check('超时降级结果只缓存 30 秒', pub3.robot && pub3.robot.zh === '待确认设备需求' &&
  pub3Ms > 300 && pub3Ms < 2000,
  'after31s=' + pub3Ms + 'ms robot=' + (pub3.robot && pub3.robot.zh));

fs.writeFileSync(file, JSON.stringify([firstRule]));
const r9 = await recommend.testNeed('alpha');
check('超时终止 worker 后仍能恢复自定义匹配',
  r9.custom === true && r9.result.robot.zh === '机器人A',
  'custom=' + r9.custom + ' robot=' + r9.result.robot.zh);

fs.writeFileSync(file, JSON.stringify([{ test: 'a'.repeat(501), result: firstRule.result }]));
const r10 = await recommend.testNeed('alpha');
check('超长 test 被拒绝', r10.result.robot.zh === '定制机器人（按需配置）' &&
  /500/.test(recommend.status().rulesError || ''),
  'robot=' + r10.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

const manyRules = Array.from({ length: 51 }, function (_, i) {
  return { test: 'x' + i, result: firstRule.result };
});
fs.writeFileSync(file, JSON.stringify(manyRules));
const r11 = await recommend.testNeed('alpha');
check('规则条数超过 50 被拒绝', r11.result.robot.zh === '定制机器人（按需配置）' &&
  /50/.test(recommend.status().rulesError || ''),
  'robot=' + r11.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, 'x'.repeat(256 * 1024 + 1));
const r12 = await recommend.testNeed('alpha');
check('超过 256KB 的 rules.json 在解析前被拒绝', r12.result.robot.zh === '定制机器人（按需配置）' &&
  /256KB/.test(recommend.status().rulesError || ''),
  'robot=' + r12.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([{ test: '(', result: firstRule.result }]));
const r12b = await recommend.testNeed('alpha');
check('非法正则由 worker 编译报错并显式回落', r12b.result.robot.zh === '定制机器人（按需配置）' &&
  /Invalid regular expression|正则/.test(recommend.status().rulesError || ''),
  'robot=' + r12b.result.robot.zh + ' rulesError=' + JSON.stringify(recommend.status().rulesError || null));

const probeRule = rule('probe', 'P');
const RealRegExp = global.RegExp;
let r12c;
global.RegExp = function (pattern, flags) {
  if (pattern === 'probe') throw new Error('main thread compile');
  return new RealRegExp(pattern, flags);
};
try {
  fs.writeFileSync(file, JSON.stringify([probeRule]));
  r12c = await recommend.testNeed('probe');
} finally {
  global.RegExp = RealRegExp;
}
check('自定义正则不在主线程编译', r12c.custom === true && r12c.result.robot.zh === '机器人P' &&
  !recommend.status().rulesError,
  'custom=' + r12c.custom + ' robot=' + r12c.result.robot.zh + ' rulesError=' +
    JSON.stringify(recommend.status().rulesError || null));

fs.writeFileSync(file, JSON.stringify([firstRule]));
fs.utimesSync(file, 1700000100, 1700000100);
const r13 = await recommend.testNeed('alpha');
check('规则规模修复后恢复自定义匹配', r13.custom === true && r13.result.robot.zh === '机器人A',
  'custom=' + r13.custom + ' robot=' + r13.result.robot.zh);

const adminSource = fs.readFileSync(path.join(ROOT, 'server', 'admin.js'), 'utf8');
check('后台规则校验源码不在主线程编译正则', !/new RegExp\s*\(/.test(adminSource),
  'admin.js new RegExp=' + /new RegExp\s*\(/.test(adminSource));

const compile = typeof recommend.compileRules === 'function' ? recommend.compileRules.bind(recommend) : null;
const c1 = compile ? await compile([firstRule]) : null;
check('后台规则编译 worker 接受合法正则', !!(c1 && c1.ok === true && c1.valid === true),
  'compile=' + JSON.stringify(c1 && { ok: c1.ok, valid: c1.valid, error: c1.error }));

const c2 = compile ? await compile([{ test: '(' }]) : null;
check('后台规则编译 worker 拒绝非法正则', !!(c2 && c2.ok === false && c2.index === 0 &&
  /Invalid regular expression/.test(c2.error || '')),
  'compile=' + JSON.stringify(c2 && { ok: c2.ok, index: c2.index, error: c2.error }));

const cacheWorker = new Worker(path.join(ROOT, 'server', 'rule-worker.js'));
let cacheFirst = null;
let cacheSecond = null;
try {
  cacheFirst = await workerCall(cacheWorker, {
    op: 'match', sig: 'gate-cache-sig', need: 'alpha', rules: [{ test: 'alpha' }],
  });
  cacheSecond = await workerCall(cacheWorker, {
    op: 'match', sig: 'gate-cache-sig', need: 'alpha', rules: [{ test: 'alpha' }],
  });
} finally {
  await cacheWorker.terminate();
}
check('worker 同签名复用编译结果', !!(cacheFirst && cacheSecond &&
  cacheFirst.ok === true && cacheSecond.ok === true &&
  cacheFirst.cached === false && cacheSecond.cached === true),
  'first.cached=' + (cacheFirst && cacheFirst.cached) + ' second.cached=' + (cacheSecond && cacheSecond.cached));

await recommend.shutdown();
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 规则缓存门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 规则缓存门禁通过（' + results.length + ' 项）');
