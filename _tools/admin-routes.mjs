#!/usr/bin/env node
/* admin-routes.mjs — 后台低频高风险路由的直接回归
   ─────────────────────────────────────────────────────────────
   覆盖 P2-10 点名的盲区：
     settings GET/PUT、solutions GET/PUT、rules GET/PUT/test、
     import 整包、logs 审计。
   smoke 只间接覆盖 settings/solutions；这里在独立临时 DATA_DIR 上
   真登录、真写、真读，避免把“页面能打开”当成“路由语义正确”。
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const products = require('../server/products');
const PORT = 8970 + Math.floor(Math.random() * 20);
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-admin-routes-'));
const PASSWORD = 'admin-routes-test-pw';
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: PASSWORD, TRUST_PROXY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });

async function waitUp() {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return true; } catch (e) { /* 还没起 */ }
    await sleep(100);
  }
  return false;
}

async function req(p, opt) {
  const r = await fetch(BASE + p, opt);
  let body = null;
  try { body = await r.json(); } catch (e) { /* 非 JSON */ }
  return { r, body };
}
const json = (p, method, body, cookie) => req(p, {
  method,
  headers: Object.assign({ 'Content-Type': 'application/json' }, cookie ? { cookie } : {}),
  body: JSON.stringify(body),
});

try {
  if (!(await waitUp())) {
    console.error('✗ 服务没起来\n' + log);
    process.exitCode = 1;
  } else {
    const login = await json('/api/admin/login', 'POST', { password: PASSWORD });
    const cookie = (login.r.headers.get('set-cookie') || '').split(';')[0];
    check('后台登录', login.r.status === 200 && !!cookie, 'HTTP ' + login.r.status);

    let it = await req('/api/admin/settings', { headers: { cookie } });
    check('settings GET 初始为对象', it.r.status === 200 && it.body && it.body.settings && typeof it.body.settings === 'object',
      'HTTP ' + it.r.status);
    it = await json('/api/admin/settings', 'PUT', { settings: { featureFlag: true } }, cookie);
    check('settings PUT 写入', it.r.status === 200 && it.body && it.body.ok === true, 'HTTP ' + it.r.status);
    it = await req('/api/admin/settings', { headers: { cookie } });
    check('settings PUT 后可读', it.r.status === 200 && it.body.settings.featureFlag === true,
      JSON.stringify(it.body && it.body.settings));
    it = await json('/api/admin/settings', 'PUT', { settings: [] }, cookie);
    check('settings 非对象被拒 400', it.r.status === 400, 'HTTP ' + it.r.status);

    /* P2-30：settings 的 PUT body、落盘字节、导入和公开读取必须共用 256KB 上限。 */
    function manyKeySettings(count) {
      const s = {};
      for (let i = 0; i < count; i++) s['k' + i] = 'x'.repeat(100);
      return s;
    }
    const legalSettings = manyKeySettings(2280);
    const legalSettingsPretty = Buffer.byteLength(JSON.stringify(legalSettings, null, 2));
    const legalSettingsCompactBody = JSON.stringify({ settings: legalSettings });
    const legalSettingsBody = ' '.repeat(Math.max(0, 262145 - Buffer.byteLength(legalSettingsCompactBody))) + legalSettingsCompactBody;
    const legalSettingsBodyBytes = Buffer.byteLength(legalSettingsBody);
    it = await req('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: legalSettingsBody,
    });
    const settingsFile = path.join(DATA_DIR, 'settings.json');
    const legalSettingsFileBytes = fs.existsSync(settingsFile) ? fs.statSync(settingsFile).size : 0;
    check('settings pretty 文件接近 256KB 可保存（body 超过旧 256KB）',
      it.r.status === 200 && legalSettingsPretty <= 262144 && legalSettingsBodyBytes > 262144 &&
      legalSettingsFileBytes === legalSettingsPretty,
      'HTTP ' + it.r.status + ' prettyBytes=' + legalSettingsPretty + ' bodyBytes=' + legalSettingsBodyBytes + ' fileBytes=' + legalSettingsFileBytes);

    const overSettings = manyKeySettings(2300);
    const overSettingsCompact = Buffer.byteLength(JSON.stringify(overSettings));
    const overSettingsPretty = Buffer.byteLength(JSON.stringify(overSettings, null, 2));
    it = await json('/api/admin/settings', 'PUT', { settings: overSettings }, cookie);
    const afterOverSettingsBytes = fs.existsSync(settingsFile) ? fs.statSync(settingsFile).size : 0;
    check('settings compact 合法但 pretty 落盘超 256KB 被拒 400',
      it.r.status === 400 && /256KB/.test(String(it.body && it.body.error)) &&
      overSettingsCompact <= 262144 && overSettingsPretty > 262144 && afterOverSettingsBytes === legalSettingsPretty,
      'HTTP ' + it.r.status + ' compactBytes=' + overSettingsCompact + ' prettyBytes=' + overSettingsPretty + ' fileBytes=' + afterOverSettingsBytes);

    it = await json('/api/admin/import', 'POST', { settings: overSettings }, cookie);
    const afterImportOverBytes = fs.existsSync(settingsFile) ? fs.statSync(settingsFile).size : 0;
    check('import settings 落盘超 256KB 被拒 400',
      it.r.status === 400 && /settings/.test(String(it.body && it.body.error)) &&
      afterImportOverBytes === legalSettingsPretty,
      'HTTP ' + it.r.status + ' prettyBytes=' + overSettingsPretty + ' fileBytes=' + afterImportOverBytes);

    fs.writeFileSync(settingsFile, JSON.stringify(overSettings, null, 2));
    it = await req('/api/settings');
    check('公开 GET /api/settings 对超大文件返回 500',
      it.r.status === 500 && it.body && /settings/.test(String(it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    fs.rmSync(settingsFile, { force: true });

    it = await req('/api/admin/solutions', { headers: { cookie } });
    check('solutions GET 返回卡列表', it.r.status === 200 && Array.isArray(it.body.solutions) && it.body.solutions.length > 0,
      'count=' + (it.body && it.body.solutions ? it.body.solutions.length : 'n/a'));
    it = await json('/api/admin/solutions', 'PUT', { solutions: [] }, cookie);
    check('solutions 清空走 cleared', it.r.status === 200 && it.body && it.body.cleared === true, 'HTTP ' + it.r.status);

    it = await req('/api/admin/rules', { headers: { cookie } });
    check('rules GET 含 defaults', it.r.status === 200 && Array.isArray(it.body.defaults) && it.body.defaults.length > 0,
      'defaults=' + (it.body && it.body.defaults ? it.body.defaults.length : 'n/a'));
    const sampleRuleResult = it.body.defaults[0].result;
    it = await json('/api/admin/rules/test', 'POST', { need: '酒店接待机器人' }, cookie);
    check('rules/test 干跑返回结果', it.r.status === 200 && it.body && typeof it.body === 'object', 'HTTP ' + it.r.status);
    it = await json('/api/admin/rules/test', 'POST', { need: '' }, cookie);
    check('rules/test 空需求被拒 400', it.r.status === 400, 'HTTP ' + it.r.status);
    it = await json('/api/admin/rules', 'PUT', { rules: [{ test: '', result: sampleRuleResult }] }, cookie);
    check('rules 空 test 被拒 400', it.r.status === 400 && /test/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    it = await json('/api/admin/rules', 'PUT', { rules: [{ test: '  ', result: sampleRuleResult }] }, cookie);
    check('rules 空白 test 被拒 400', it.r.status === 400 && /test/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    it = await json('/api/admin/rules', 'PUT', { rules: [{ test: '(', result: sampleRuleResult }] }, cookie);
    check('rules 非法正则被 worker 拒绝 400', it.r.status === 400 &&
      /不是合法正则|Invalid regular expression/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    const manyRules = Array.from({ length: 51 }, function (_, i) {
      return { test: 'x' + i, result: sampleRuleResult };
    });
    it = await json('/api/admin/rules', 'PUT', { rules: manyRules }, cookie);
    check('rules 超过 50 条被拒 400', it.r.status === 400 && /50/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    it = await json('/api/admin/rules', 'PUT', { rules: [{ test: 'a'.repeat(501), result: sampleRuleResult }] }, cookie);
    check('rules 单条 test 超过 500 字符被拒 400', it.r.status === 400 && /500/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    it = await json('/api/admin/rules', 'PUT', { rules: [{ test: 'alpha', result: { robot: sampleRuleResult.robot } }] }, cookie);
    check('rules result 缺字段被拒 400', it.r.status === 400 && /result\.scene/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    const longFieldResult = JSON.parse(JSON.stringify(sampleRuleResult));
    longFieldResult.robot.zh = 'x'.repeat(2001);
    it = await json('/api/admin/rules', 'PUT', { rules: [{ test: 'alpha', result: longFieldResult }] }, cookie);
    check('rules result 单字段超过 2000 字符被拒 400',
      it.r.status === 400 && /result\.robot\.zh 超过 2000/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));

    const longText = 'x'.repeat(400);
    function nearRuleSet(targetBytes, mode) {
      const rules = Array.from({ length: 50 }, function (_, i) {
        return {
          test: 'near' + i,
          result: {
            robot: { zh: 'r' + i, en: 'r' + i, ja: 'r' + i },
            scene: { zh: longText, en: longText, ja: longText },
            deploy: { zh: longText, en: longText, ja: longText },
            delivery: { zh: longText, en: longText, ja: longText },
          },
        };
      });
      const measure = mode === 'compact'
        ? function (v) { return Buffer.byteLength(JSON.stringify(v)); }
        : function (v) { return Buffer.byteLength(JSON.stringify(v, null, 2)); };
      const base = measure(rules);
      const pad = targetBytes - base;
      if (pad < 0) throw new Error('nearRuleSet 目标小于基础字节：' + targetBytes + ' < ' + base);
      const slots = [];
      for (const r of rules) {
        for (const f of ['robot', 'scene', 'deploy', 'delivery']) {
          for (const lg of ['zh', 'en', 'ja']) {
            slots.push(function (extra) { r.result[f][lg] += extra; });
          }
        }
      }
      const each = Math.floor(pad / slots.length);
      const rem = pad - each * slots.length;
      slots.forEach(function (set, i) {
        set('x'.repeat(each + (i < rem ? 1 : 0)));
      });
      if (measure(rules) !== targetBytes) throw new Error('nearRuleSet 字节未对齐');
      return rules;
    }

    /* P2-29：validateRules 必须量 pretty 落盘字节。先构造一份 pretty 合法、
       但 HTTP body 因排版空白超过旧 256KB 的规则，验证 320KB body 余量。
       P2-32 后所有 result 单字段都必须 ≤2000 字符，因此把填充分散到 600 个
       result 文本槽，而不是把 robot.zh 拉成 60KB。 */
    const legalRules = nearRuleSet(260000, 'pretty');
    const legalPrettyBytes = Buffer.byteLength(JSON.stringify(legalRules, null, 2));
    const legalCompactBody = JSON.stringify({ rules: legalRules });
    const legalPaddedBody = ' '.repeat(Math.max(0, 262145 - Buffer.byteLength(legalCompactBody))) + legalCompactBody;
    const legalBodyBytes = Buffer.byteLength(legalPaddedBody);
    it = await req('/api/admin/rules', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', cookie },
      body: legalPaddedBody,
    });
    const legalFile = path.join(DATA_DIR, 'rules.json');
    const legalFileBytes = fs.existsSync(legalFile) ? fs.statSync(legalFile).size : 0;
    check('rules pretty 文件接近 256KB 可保存（body 超过旧 256KB）',
      it.r.status === 200 && it.body && it.body.count === 50 &&
      legalPrettyBytes <= 262144 && legalBodyBytes > 262144 && legalFileBytes === legalPrettyBytes,
      'HTTP ' + it.r.status + ' prettyBytes=' + legalPrettyBytes + ' bodyBytes=' + legalBodyBytes + ' fileBytes=' + legalFileBytes);

    /* compact 262140B 但 pretty 落盘 272291B：旧实现只看 compact 会 200，
       实际文件超出运行时 256KB 上限；新实现必须 400 且不覆盖上一份合法文件。
       填充同样分散到 600 个 result 文本槽，确保不是先被 P2-32 的字段长度拦下。 */
    const overRules = nearRuleSet(262140, 'compact');
    const overCompactBytes = Buffer.byteLength(JSON.stringify(overRules));
    const overPrettyBytes = Buffer.byteLength(JSON.stringify(overRules, null, 2));
    it = await json('/api/admin/rules', 'PUT', { rules: overRules }, cookie);
    const afterOverBytes = fs.existsSync(legalFile) ? fs.statSync(legalFile).size : 0;
    check('rules compact 合法但 pretty 落盘超 256KB 被拒 400',
      it.r.status === 400 && /256KB/.test(String(it.body && it.body.error)) &&
      overCompactBytes <= 262144 && overPrettyBytes > 262144 && afterOverBytes === legalPrettyBytes,
      'HTTP ' + it.r.status + ' compactBytes=' + overCompactBytes + ' prettyBytes=' + overPrettyBytes + ' fileBytes=' + afterOverBytes);
    it = await json('/api/admin/rules', 'PUT', { rules: [] }, cookie);
    check('rules 清空走 cleared', it.r.status === 200 && it.body && it.body.cleared === true, 'HTTP ' + it.r.status);
    it = await req('/api/admin/rules', { headers: { cookie } });
    check('rules 清空后 GET 为 null', it.r.status === 200 && it.body.rules === null, 'rules=' + JSON.stringify(it.body.rules));

    let safeProducts = '';
    let safeProductsErr = null;
    try {
      safeProducts = products.buildContext([null, { name: '正常商品', scenarios: ['x'] }], 'x');
    } catch (e) { safeProductsErr = e; }
    check('商品库坏条目被过滤而不是抛错', !safeProductsErr && safeProducts.indexOf('正常商品') >= 0,
      safeProductsErr ? safeProductsErr.name + ': ' + safeProductsErr.message : JSON.stringify(safeProducts));

    it = await json('/api/admin/import', 'POST', { products: { products: [null] } }, cookie);
    check('import products 坏条目被拒 400', it.r.status === 400 && /products/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    check('坏 products 未落盘', !fs.existsSync(path.join(DATA_DIR, 'products.json')));

    it = await json('/api/admin/import', 'POST', {
      products: {
        products: [{
          id: 'P-half',
          name: { zh: '半成品', en: '', ja: '半製品' },
          scenarios: ['展厅'],
          qty: '×1',
          scene: { zh: '大堂', en: 'Lobby', ja: 'ロビー' },
          deploy: { zh: '提前一天', en: 'One day before', ja: '前日' },
          delivery: { zh: '含操作员', en: 'Operator included', ja: 'オペレーター込み' },
        }],
      },
    }, cookie);
    check('import products 字段不完整被拒 400', it.r.status === 400 && /name\.en/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    check('字段不完整 products 未落盘', !fs.existsSync(path.join(DATA_DIR, 'products.json')));

    function limitProduct(i) {
      return {
        id: 'P-limit-' + i,
        name: { zh: '机器人' + i, en: 'Robot ' + i, ja: 'ロボット' + i },
        scenarios: ['展厅'],
        qty: '×1',
        scene: { zh: '大堂', en: 'Lobby', ja: 'ロビー' },
        deploy: { zh: '提前一天', en: 'One day before', ja: '前日' },
        delivery: { zh: '含操作员', en: 'Operator included', ja: 'オペレーター込み' },
      };
    }
    it = await json('/api/admin/import', 'POST', {
      products: { products: Array.from({ length: 1001 }, (_, i) => limitProduct(i)) },
    }, cookie);
    check('import products 超过 1000 条被拒 400',
      it.r.status === 400 && /1000/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    check('超条数 products 未落盘', !fs.existsSync(path.join(DATA_DIR, 'products.json')));

    function heavyProduct(i) {
      const text = '机'.repeat(2000);
      const name = '机'.repeat(200);
      return {
        id: 'P-heavy-' + i,
        name: { zh: name, en: 'x'.repeat(200), ja: 'x'.repeat(200) },
        scenarios: ['展厅'],
        qty: '×1',
        scene: { zh: text, en: 'x'.repeat(2000), ja: 'x'.repeat(2000) },
        deploy: { zh: text, en: 'x'.repeat(2000), ja: 'x'.repeat(2000) },
        delivery: { zh: text, en: 'x'.repeat(2000), ja: 'x'.repeat(2000) },
      };
    }
    it = await json('/api/admin/import', 'POST', {
      products: { products: Array.from({ length: 140 }, (_, i) => heavyProduct(i)) },
    }, cookie);
    check('import products 超过 4MB 被拒 400',
      it.r.status === 400 && /4MB/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    check('超字节 products 未落盘', !fs.existsSync(path.join(DATA_DIR, 'products.json')));

    it = await json('/api/admin/import', 'POST', { settings: [] }, cookie);
    check('import settings 非对象被拒 400', it.r.status === 400, 'HTTP ' + it.r.status);

    it = await json('/api/admin/import', 'POST', {
      settings: { leaked: true },
      rules: [{ test: '(', result: {} }],
      leads: [{ id: 'LD-admin-bad', email: 'bad@example.com', name: 'bad' }],
    }, cookie);
    check('import 非法 rules 被拒 400 且不写入 settings', it.r.status === 400 &&
      /rules/.test(String(it.body && it.body.error)) &&
      it.body && !it.body.counts, 'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    const bigText = '机'.repeat(6000);
    const bigResult = {
      robot: { zh: bigText, en: bigText, ja: bigText },
      scene: { zh: bigText, en: bigText, ja: bigText },
      deploy: { zh: bigText, en: bigText, ja: bigText },
      delivery: { zh: bigText, en: bigText, ja: bigText },
    };
    const bigRules = Array.from({ length: 5 }, function (_, i) {
      return { test: 'big' + i, result: bigResult };
    });
    it = await json('/api/admin/import', 'POST', { settings: { leaked: true }, rules: bigRules }, cookie);
    check('import rules 超过 256KB 被拒 400', it.r.status === 400 &&
      /rules/.test(String(it.body && it.body.error)) && /256KB/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    it = await req('/api/admin/settings', { headers: { cookie } });
    check('import 被拒后 settings 未被部分写入', it.r.status === 200 && it.body.settings.leaked === undefined,
      JSON.stringify(it.body && it.body.settings));
    it = await req('/api/admin/rules', { headers: { cookie } });
    check('import 被拒后 rules 仍为空', it.r.status === 200 && it.body.rules === null,
      'rules=' + JSON.stringify(it.body && it.body.rules));

    it = await json('/api/admin/import', 'POST', {
      settings: { imported: true },
      leads: [{ id: 'LD-admin-route', email: 'route@example.com', name: 'route' }],
      products: { products: [] },
    }, cookie);
    check('import 整包返回 counts', it.r.status === 200 && it.body && it.body.ok === true &&
      it.body.counts && it.body.counts.leads === 1, JSON.stringify(it.body));
    it = await req('/api/admin/settings', { headers: { cookie } });
    check('import 后 settings 生效', it.r.status === 200 && it.body.settings.imported === true, JSON.stringify(it.body.settings));
    const health = await req('/api/health');
    check('import 后 health.leads=1', health.r.status === 200 && health.body.leads === 1, 'leads=' + (health.body && health.body.leads));

    it = await req('/api/admin/logs', { headers: { cookie } });
    check('logs 返回审计记录', it.r.status === 200 && Array.isArray(it.body.logs) && it.body.logs.length >= 2,
      'rows=' + (it.body && it.body.logs ? it.body.logs.length : 'n/a'));

    const productsFile = path.join(DATA_DIR, 'products.json');
    fs.writeFileSync(productsFile, 'x'.repeat(4 * 1024 * 1024 + 1));
    it = await req('/api/admin/export', { headers: { cookie } });
    check('export products 超过 4MB 返回 500',
      it.r.status === 500 && /4MB/.test(String(it.body && it.body.error)),
      'HTTP ' + it.r.status + ' ' + JSON.stringify(it.body));
    fs.rmSync(productsFile, { force: true });

    check('未登录 import 被拒 401', (await req('/api/admin/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).r.status === 401);
  }
} finally {
  if (child.exitCode === null) child.kill('SIGTERM');
  await sleep(400);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ 后台路由回归失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ 后台路由回归通过（' + results.length + ' 项）：settings / solutions / rules / import / logs');
