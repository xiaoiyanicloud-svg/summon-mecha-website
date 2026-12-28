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
  env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: PASSWORD, TRUST_PROXY: '',
    NODE_ENV: 'test', CONTACT_RATE_MAX: '30', NOTIFY_WEBHOOK_URL: '', OFFSITE_DIR: '' },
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
    {
      const { version, solutions } = it.body;
      const publish = card => json('/api/admin/solutions', 'PUT', { version, solutions: [card] }, cookie);
      const card = { ...solutions[0], alt: { zh: '测试用图片' } };
      const missing = { ...card, img: 'assets/img/not-a-real-scene-987.webp' };
      const invalid = await publish({ ...card, alt: { zh: '测'.repeat(161) } });
      const noFile = await publish(missing);
      const badPath = await publish({ ...card, img: 'assets/../assets/img/scene-retail.webp' });
      const badImport = await json('/api/admin/import', 'POST', { solutions: [missing] }, cookie);
      check('图片说明、文件存在性和路径校验覆盖发布和导入', [invalid, noFile, badPath, badImport].every(x => x.r.status === 400));
      const ok = await publish(card);
      const stale = await json('/api/admin/solutions', 'PUT', { version, solutions: [] }, cookie);
      const rollback = await json('/api/admin/solutions/rollback', 'POST', { version, name: 'missing' }, cookie);
      const current = await req('/api/admin/solutions', { headers: { cookie } });
      check('过期页面无法覆盖或回滚其他管理员保存的图片说明', version && ok.r.ok && stale.r.status === 409 &&
        rollback.r.status === 409 && current.body.version !== version && current.body.solutions[0].alt.zh === card.alt.zh);
    }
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

    const samples = [
      ['zh', '=展示 "甲"\n次日继续'],
      ['en', '@Demo "beta"\nSecond day'],
      ['ja', '+展示会 "東京"\n翌日も使用'],
    ];
    for (const [lang, original] of samples) {
      const post = await json('/api/contact', 'POST', {
        name: 'CSV test', email: 'project-' + lang + '@example.test', lang, kind: 'client', elapsedMs: 9500,
        source: 'advisor:rent:US', submissionId: 'routes-project-' + lang,
        project: { v: 1, flow: 'rent', market: 'US', revision: 0, original,
          facts: { quantity: 3, city: 'Chicago' }, customerConfirmed: true },
      });
      const byId = await req('/api/admin/leads?filter=project&q=' + encodeURIComponent(post.body?.id), { headers: { cookie } });
      const record = byId.body?.leads?.[0];
      check('项目编号可查 ' + lang, post.r.status === 202 && byId.body?.total === 1 &&
        record?.project.original === original && record?.project.facts.quantity === 3);
      const exported = await fetch(BASE + '/api/admin/leads/export?q=' + encodeURIComponent(post.body?.id), { headers: { cookie } });
      const csv = await exported.text();
      check('项目 CSV 安全导出 ' + lang, exported.ok && csv.includes('submissionId,dupCount,projectMarket,projectFlow,projectOriginal,projectFacts,projectPending,projectSelectedIds') &&
        csv.includes('"\'' + original.replace(/"/g, '""') + '"') && csv.includes('"[""rawDate"",""ownership"",""budget""]"'));
    }
    const partner = await json('/api/contact', 'POST', { name: 'Partner', kind: 'partner',
      email: 'partner@example.test', message: 'Workshop', elapsedMs: 9200 });
    const oldCsv = await (await fetch(BASE + '/api/admin/leads/export?filter=partner', { headers: { cookie } })).text();
    check('旧伙伴线索和旧 CSV 列可用', partner.r.status === 202 && oldCsv.includes('partner@example.test'));
    const createFollowup = (suffix, flow, market, facts) => json('/api/contact', 'POST', {
      name: 'Followup test', email: 'followup@example.test', lang: 'en', kind: 'client', elapsedMs: 9600,
      source: 'advisor:' + flow + ':' + market, submissionId: 'routes-followup-' + suffix,
      project: { v: 1, flow, market, revision: 0, original: 'Followup fixture ' + suffix, facts, customerConfirmed: true },
    });
    const tradeShow = await createFollowup('trade-show', 'events', 'US', { city: 'Chicago', state: 'IL', ownership: 'rent' });
    const skillUpgrade = await createFollowup('skill-upgrade', 'skills', 'global', { city: 'Tokyo', ownership: 'owned' });
    const firstProject = tradeShow.body?.id;
    const secondProject = skillUpgrade.body?.id;
    const updateLead = (id, patch) => json('/api/admin/leads/update', 'POST', { id, ...patch }, cookie);
    const leadList = (query) => req('/api/admin/leads?' + query, { headers: { cookie } });
    check('同邮箱的展会和技能项目分别建单', tradeShow.r.status === 202 && skillUpgrade.r.status === 202 &&
      firstProject && secondProject && firstProject !== secondProject,
      'HTTP ' + tradeShow.r.status + '/' + skillUpgrade.r.status);
    const quoted = (await updateLead(firstProject, { status: 'contacted', projectStage: 'quoted' })).body?.lead;
    const duplicate = (await updateLead(firstProject, { status: 'contacted', projectStage: 'quoted' })).body?.lead;
    check('重复保存只保留一次阶段、联系与报价时间', Number.isFinite(Date.parse(quoted?.firstFollowUpAt)) &&
      Number.isFinite(Date.parse(quoted?.firstQuotedAt)) && duplicate?.firstFollowUpAt === quoted.firstFollowUpAt &&
      duplicate?.firstQuotedAt === quoted.firstQuotedAt && duplicate?.projectStageChangedAt === quoted.projectStageChangedAt &&
      duplicate?.projectStageHistory?.length === 1 && duplicate?.history?.length === 1);
    await json('/api/admin/leads/batch', 'POST', { ids: [secondProject], action: 'status', value: 'contacted' }, cookie);
    const lost = (await updateLead(firstProject, { projectStage: 'lost', closeReason: 'budget' })).body?.lead;
    const beforeArchiveCsv = await (await fetch(BASE + '/api/admin/leads/export?q=' + firstProject, { headers: { cookie } })).text();
    check('CSV 追加里程碑、原因和阶段历史', lost?.closeReason === 'budget' &&
      beforeArchiveCsv.includes('projectStageChangedAt,firstFollowUpAt,firstQuotedAt,closeReason,projectStageHistory') &&
      beforeArchiveCsv.includes(lost.firstFollowUpAt) && beforeArchiveCsv.includes(lost.firstQuotedAt) &&
      beforeArchiveCsv.includes(',budget,') && beforeArchiveCsv.includes('""to"":""lost""'));
    const reopened = (await updateLead(firstProject, { projectStage: 'quotable' })).body?.lead;
    const other = (await leadList('q=' + secondProject)).body?.leads?.[0];
    check('回退阶段保留历史且不影响同邮箱项目', reopened?.projectStage === 'quotable' &&
      reopened?.closeReason === '' && reopened?.firstQuotedAt === quoted?.firstQuotedAt &&
      reopened?.projectStageHistory?.map(step => step.to).join(',') === 'quoted,lost,quotable' &&
      reopened?.projectStageHistory[1].closeReason === 'budget' &&
      other?.id === secondProject && other?.status === 'contacted' && !other.firstQuotedAt &&
      !other.projectStageHistory && Number.isFinite(Date.parse(other.firstFollowUpAt)));
    const ordinary = await json('/api/contact', 'POST', { name: 'Ordinary', kind: 'client', lang: 'en',
      email: 'ordinary-follow@example.test', message: 'Workshop', elapsedMs: 9500 });
    const verifiedOld = await Promise.all([ordinary.body?.id, partner.body?.id].map(id =>
      updateLead(id, { status: 'contacted', projectStage: 'lost', closeReason: 'budget' })));
    check('普通客户和伙伴继续只维护旧状态', verifiedOld.every(({ body, r }) => r.status === 200 &&
      body?.lead?.status === 'contacted' && body.lead.history?.length === 1 &&
      !body.lead.projectStage && !body.lead.closeReason && !body.lead.firstFollowUpAt));
    await updateLead(secondProject, { projectStage: 'needs_info', owner: 'Test operator', nextFollowUpAt: '2027-01-02' });
    const chicagoQuery = 'filter=project&q=followup%40example.test&projectRegion=Chicago&projectFlow=events' +
      '&projectOwnership=rent&projectStage=quotable&projectBlocker=rawDate&projectAssignment=unassigned';
    const tokyoQuery = 'filter=project&q=followup%40example.test&projectRegion=Tokyo&projectFlow=skills' +
      '&projectOwnership=owned&projectStage=needs_info&projectBlocker=model&projectAssignment=assigned';
    const [chicago, tokyo, empty, reset, partnerSearch] = await Promise.all([
      leadList(chicagoQuery), leadList(tokyoQuery), leadList(tokyoQuery.replace('Tokyo', 'Osaka')),
      leadList('filter=project&q=followup%40example.test'), leadList('filter=partner&q=partner%40example.test'),
    ]);
    const chicagoCsv = await (await fetch(BASE + '/api/admin/leads/export?' + chicagoQuery, { headers: { cookie } })).text();
    check('组合筛选分别列出同邮箱两个项目且 CSV 同步', chicago.body?.total === 1 && chicago.body.leads[0].id === firstProject &&
      tokyo.body?.total === 1 && tokyo.body.leads[0].id === secondProject &&
      tokyo.body.leads[0].nextFollowUpAt === '2027-01-02' && chicagoCsv.includes(firstProject) && !chicagoCsv.includes(secondProject));
    check('项目筛选空结果、重置和伙伴列表兼容', empty.body?.total === 0 && reset.body?.total === 2 &&
      partnerSearch.body?.total === 1 && partnerSearch.body.leads[0].kind === 'partner');
    {
      const auth = { headers: { cookie } };
      const list = async query => (await req('/api/admin/leads?' + query, auth)).body;
      const ids = [];
      for (const role of ['hardware', 'tech', 'channel', 'venue', 'events', 'ops']) {
        const result = await json('/api/contact', 'POST', { name: 'Demo', kind: 'partner', source: 'partner:' + role,
          email: 'directions@example.test', message: 'Test collaboration', elapsedMs: 9200 });
        ids.push(result.body.id);
        const rows = await list('filter=unassigned&role=' + role + '&status=new&page=99');
        check('按合作方向筛选及分页 ' + role, result.r.status === 202 && rows.total === 1 && rows.page === 1 &&
          rows.leads[0].id === result.body.id && rows.leads[0].partnerRole === rows.partnerRoles[role]);
      }
      const general = await list('role=other');
      check('不同方向独立去重，历史线索归入通用合作', new Set(ids).size === ids.length &&
        general.leads.some(l => l.id === partner.body.id && l.partnerRole === '通用合作'));
      const batch = (action, value, keys = ids) => json('/api/admin/leads/batch', 'POST', { ids: keys, action, value }, cookie);
      const edit = patch => json('/api/admin/leads/update', 'POST', { id: ids[0], ...patch }, cookie);
      const invalid = await Promise.all([batch('owner', ' '), batch('spam', 'false'), batch('followUp', '2026-02-30'),
        batch('status', 'new', Array.from({ length: 201 }, (_, i) => 'item' + i)),
        edit({ status: 'wrong', note: 'must not save' }), edit({ nextFollowUpAt: '2026-02-30' })]);
      check('拒绝错误日期、状态、空指派、非布尔垃圾标记和超量批处理', invalid.every(x => x.r.status === 400));
      const now = new Date();
      const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, '0')).join('-');
      const follow = await batch('followUp', today);
      const due = await list('filter=due&role=tech');
      const late = await list('filter=overdue&role=tech');
      const before = await req('/api/admin/summary', auth);
      await edit({ nextFollowUpAt: '2001-01-01' });
      const after = await req('/api/admin/summary', auth);
      check('跟进日当天与逾期区分，汇总与列表一致', follow.body.updated === ids.length && due.total === 1 &&
        late.total === 0 && after.body.overdue === before.body.overdue + 1 && (await list('filter=overdue&role=hardware')).total === 1);
      await edit({ status: 'won', note: '重点合作' });
      await batch('spam', true, [ids[1]]);
      const filter = 'role=hardware&status=won&q=' + encodeURIComponent('重点合作');
      const csv = await (await fetch(BASE + '/api/admin/leads/export?' + filter, auth)).text();
      const stats = (await req('/api/admin/analytics', auth)).body.byPartnerRole;
      check('列表与 CSV 按方向、状态和备注联合查询', (await list(filter)).total === 1 && csv.includes('partnerRole') &&
        csv.includes(ids[0]) && csv.includes('机器人厂商与设备商') && !csv.includes(ids[1]));
      check('合作方向看板统计成交并排除垃圾', stats.some(x => x.key === '机器人厂商与设备商' && x.winRate === 100) &&
        !stats.some(x => x.key === '开发者与系统集成商') && (await list('filter=overdue&role=hardware')).total === 0);
    }
    const archiveDir = path.join(DATA_DIR, 'archive');
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.renameSync(path.join(DATA_DIR, 'leads.jsonl'), path.join(archiveDir, 'leads-2026-01-02T00-00-00.jsonl'));
    await sleep(1100);
    const archived = await req('/api/admin/leads?filter=project&q=routes-project-en', { headers: { cookie } });
    const update = await json('/api/admin/leads/update', 'POST', { id: archived.body?.leads?.[0]?.id, note: 'test' }, cookie);
    check('已归档项目可查询且修改返回只读提示', archived.body?.leads?.[0]?.archived === true &&
      update.r.status === 409 && update.body?.archived === true);
    const archivedFollowup = (await leadList('q=' + firstProject)).body?.leads?.[0];
    check('归档保留项目时间和历史并禁止推进', archivedFollowup?.archived && archivedFollowup?.projectStageHistory?.length === 3 &&
      (await updateLead(firstProject, { projectStage: 'won' })).r.status === 409);
    check('归档项目仍匹配相同筛选条件', (await leadList(chicagoQuery)).body?.leads?.[0]?.archived === true);
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools', 'products.sample.json'), 'utf8')).products[0];
    const cleaningProduct = { ...fixture, id: 'SCRUB-1' };
    const importedCatalog = await json('/api/admin/import', 'POST', { products: { products: [cleaningProduct] } }, cookie);
    check('资料测试设备可用', importedCatalog.r.status === 200);
    const knowPath = '/api/admin/advisor/knowledge';
    const current = () => req(knowPath, { headers: { cookie } });
    const langText = value => ({ zh: value, en: value, ja: value });
    const draftScene = { id: 'test-cleaning', schema: 1, flow: 'cleaning', cardId: 'cleaning', status: 'published',
      goal: langText('Cleaning fixture'), candidateIds: ['SCRUB-1'], questions: ['venueArea'], tasks: ['clean-floor'],
      steps: langText(['Inspect floor']), exclusions: langText([]), costItems: langText([]), acceptance: langText(['Trial area']) };
    const initial = await current();
    const publish = await json(knowPath, 'PUT', { expectedVersion: initial.body.knowledge.version, publish: true,
      knowledge: { scenes: [draftScene] } }, cookie);
    check('发布三语模板 A', publish.r.status === 200 && (await current()).body.active.scenes[0]?.steps.en[0] === 'Inspect floor');
    const draftB = { ...draftScene, steps: langText(['Review obstacles']) };
    const saveDraft = await json(knowPath, 'PUT', { expectedVersion: publish.body.knowledge.version,
      knowledge: { scenes: [draftB] } }, cookie);
    const draftOnly = await current();
    check('只保存 B 草稿时继续使用 A', saveDraft.r.status === 200 &&
      draftOnly.body.knowledge.scenes[0]?.steps.en[0] === 'Review obstacles' &&
      draftOnly.body.active.scenes[0]?.steps.en[0] === 'Inspect floor');
    const stale = await json(knowPath, 'PUT', { expectedVersion: publish.body.knowledge.version,
      publish: true, knowledge: { scenes: [draftB] } }, cookie);
    check('旧窗口不能覆盖资料', stale.r.status === 409);
    for (const [name, invalid] of [
      ['重复编号', [draftScene, draftScene]],
      ['未知设备', [{ ...draftScene, candidateIds: ['UNKNOWN'] }]],
      ['未知场景', [{ ...draftScene, flow: 'unknown' }]],
      ['缺少日文', [{ ...draftScene, steps: { zh: ['中文'], en: ['English'] } }]],
    ]) {
      const r = await json(knowPath, 'PUT', { expectedVersion: saveDraft.body.knowledge.version,
        knowledge: { scenes: invalid }, publish: true }, cookie);
      check('拒绝发布 ' + name, [400, 422].includes(r.r.status));
    }
    const publishB = await json(knowPath, 'PUT', { expectedVersion: saveDraft.body.knowledge.version,
      knowledge: { scenes: [draftB] }, publish: true }, cookie);
    check('显式发布 B 后在线版本变化', publishB.r.status === 200 &&
      (await current()).body.active.scenes[0]?.steps.en[0] === 'Review obstacles');
    const history = await req(knowPath + '/history', { headers: { cookie } });
    const rollback = await json(knowPath + '/rollback', 'POST', { expectedVersion: publishB.body.knowledge.version,
      name: history.body.history[0].name }, cookie);
    check('回滚到 A 产生新活跃版本', rollback.r.status === 200 &&
      (await current()).body.active.scenes[0]?.steps.en[0] === 'Inspect floor');
    const evidence = { schema: 1, status: 'published', productId: 'SCRUB-1', task: 'clean-floor',
      evidence: 'SYNTHETIC_PRIVATE', validUntil: '2099-12-31',
      providerId: 'vendor-test', city: 'Chicago', market: 'US', state: 'IL', country: 'US', timeZone: 'America/Chicago' };
    const skill = { ...evidence, id: 'skill-1', model: 'SCRUB-1', firmwareMin: '1.0', firmwareMax: '1.9',
      verifiedBy: 'Test', testEnvironment: 'Lab', interfaceAuthorized: true };
    const coverage = { ...evidence, id: 'coverage-1', providerName: 'Vendor Fixture', serviceMode: 'onsite' };
    async function updateEvidence(group, records) {
      const previous = (await current()).body.knowledge;
      return json(knowPath, 'PUT', { expectedVersion: previous.version, publish: true, collection: group,
        recordIds: records.map(row => row.id), knowledge: { ...previous, [group]: records } }, cookie);
    }
    const skillsSaved = await updateEvidence('skills', [skill]);
    const coverageSaved = await updateEvidence('coverage', [coverage]);
    const modelFacts = { lang: 'en', flow: 'cleaning', market: 'US', facts: { model: 'SCRUB-1', taskGoal: 'clean-floor',
      firmware: '1.1', sdkAccess: 'yes', hardwareTest: 'available', city: 'Chicago', state: 'IL' } };
    const both = await json('/api/advisor/turn', 'POST', modelFacts);
    check('独立发布技能与供方覆盖，公开不含私有证据', skillsSaved.r.status === 200 && coverageSaved.r.status === 200 &&
      both.body.verification.skillVerified && both.body.verification.coverageVerified && !JSON.stringify(both.body).includes('SYNTHETIC_PRIVATE'));
    const oneRate = { ...evidence, id: 'rate-1', label: 'Rate Test', flow: 'cleaning', amountMinor: 30000,
      unit: 'unit_day', currency: 'USD', scope: 'Device only', taxIncluded: false };
    const currentDoc = (await current()).body.knowledge;
    const wrongRates = [oneRate, { ...oneRate, id: 'rate-2' }, { ...oneRate, id: 'rate-3', currency: 'XYZ' }];
    const badPreview = await json(knowPath + '/preview', 'POST', { knowledge: { ...currentDoc, rates: wrongRates } }, cookie);
    const goodPreview = await json(knowPath + '/preview', 'POST', { knowledge: { ...currentDoc,
      rates: wrongRates.map(r => ({ ...r, currency: 'USD' })) } }, cookie);
    check('费率批量预演阻止错币种，修正通过并且不写入', badPreview.r.status === 422 && goodPreview.r.status === 200 &&
      (await current()).body.knowledge.version === currentDoc.version);
    const withdrawSkill = await updateEvidence('skills', [{ ...skill, status: 'revoked' }]);
    const withdrawCoverage = await updateEvidence('coverage', [{ ...coverage, status: 'revoked' }]);
    const none = await json('/api/advisor/turn', 'POST', modelFacts);
    check('技能与覆盖各自撤回，复算显示待核实', withdrawSkill.r.status === 200 && withdrawCoverage.r.status === 200 &&
      !none.body.verification.skillVerified && !none.body.verification.coverageVerified);
    const aiTestKey = 'fixture-independent-key-not-a-production-secret';
    const ai = await json('/api/admin/ai', 'PUT', { advisorMode: 'assisted',
      advisorBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      advisorModel: 'fixture-config-model', advisorApiKey: aiTestKey, advisorPublic: false }, cookie);
    const publicSettings = await req('/api/settings');
    const backupWithAi = await req('/api/admin/export', { headers: { cookie } });
    const adminLogs = await req('/api/admin/logs', { headers: { cookie } });
    const adminAi = await req('/api/admin/ai', { headers: { cookie } });
    check('小召密钥独立且只在后台显示掩码，公开配置、备份与日志不泄漏',
      ai.r.status === 200 && adminAi.r.status === 200 && publicSettings.body.capabilities.advisor === null &&
      backupWithAi.r.status === 200 && adminLogs.r.status === 200 &&
      !JSON.stringify([publicSettings.body, backupWithAi.body, adminLogs.body, adminAi.body]).includes(aiTestKey) &&
      JSON.stringify(adminAi.body).includes('…'));
    const unauthSim = await json('/api/admin/advisor/simulate', 'POST', { original: 'Synthetic only' });
    const offlineSim = await json('/api/admin/advisor/simulate', 'POST', { original: 'Synthetic only', remoteAllowed: false }, cookie);
    check('调试需登录，明确保留本地模式零出站', unauthSim.r.status === 401 && offlineSim.r.status === 200 &&
      offlineSim.body.modelDiagnostics.calls === 0 && offlineSim.body.modelDiagnostics.environment === 'local');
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
