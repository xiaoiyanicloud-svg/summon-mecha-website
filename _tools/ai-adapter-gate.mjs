#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   _tools/ai-adapter-gate.mjs — AI provider 适配层门禁
   ─────────────────────────────────────────────────────────────
   全程不联网：本进程起一个假的上游（main / LLM），按 need 前缀切换行为。
   1. 纯函数：契约四段式 / main 现有格式 → 四段式，缺字段、版本不符、机型不在目录都拒绝；
   2. 真实服务：main 成功 → source=main；超时/5xx/坏 JSON/缺字段/401/404/429 → 200 + 本地规则；
   3. 熔断：连续 3 次失败后跳过 main，不再白等超时；401/404 开得更久；
   4. 开关：local 时即使配了 MAIN_AI_URL 也绝不调用；什么都不配 = 只有本地规则；
   5. auto：main → LLM → 规则 的顺序；
   6. 不把 main 的 answer/machines/skills/accessories 带给前端。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startProviderHarness, preview } from './ai-provider-harness.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const results = [];
let seq = 0;
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (detail ? '  ' + detail : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── 假上游 ── */
const hits = {};
const UP = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    let need = '';
    try { const b = JSON.parse(body || '{}'); need = b.need || (b.messages && b.messages[1] && b.messages[1].content) || ''; } catch (e) { /* ignore */ }
    const k = (need.match(/^CASE:([a-z0-9-]+)/) || [])[1] || 'other';
    const auth = req.headers.authorization || '';
    hits[k] = (hits[k] || 0) + 1;
    hits[k + ':auth'] = auth;
    const send = (code, obj, headers) => {
      res.writeHead(code, Object.assign({ 'Content-Type': 'application/json' }, headers || {}));
      res.end(typeof obj === 'string' ? obj : JSON.stringify(obj));
    };
    if (req.url.endsWith('/chat/completions')) {
      if (/llmfail/.test(need)) { send(500, {}); return; }
      send(200, { choices: [{ message: { content: '好的，这是结果：{"robot":"LLM 机型","scene":"MISSING-SKU-99","deploy":"保证明天到场","delivery":"USD 1"}' } }] });
      return;
    }
    if (k === 'slow') { setTimeout(() => send(200, { robot: '晚到的结果', scene: 's', deploy: 'd', delivery: 'v' }), 1200); return; }
    if (k === '500') { send(500, { message: 'boom' }); return; }
    if (k === 'badjson') { send(200, '{not json'); return; }
    if (k === '401') { send(401, { message: 'no' }); return; }
    if (k === '404') { send(404, {}); return; }
    if (k === '429') { send(429, {}, { 'Retry-After': '1' }); return; }
    if (k === 'contract') { send(200, { robot: '迎宾服务机器人 ×2', scene: '购物中心中庭主动线', deploy: '开业前 3 天进场调试', delivery: '含操作员 2 名', ref: 'REF MAIN-9999', source: 'main', engine: 'coze', catalogVersion: b0(body).catalogVersion, answer: '不应出现', machines: [{ id: 1 }] }); return; }
    if (k === 'i18n') { send(200, { robot: { zh: '迎宾服务机器人', en: 'Reception robot', ja: '受付ロボット' }, scene: { zh: '中庭', en: 'Atrium', ja: 'アトリウム' }, deploy: '开业前 3 天', delivery: '含操作员' }); return; }
    if (k === 'legacy') { send(200, JSON.parse(fs.readFileSync(path.join(ROOT, '_tools/fixtures/main-ai.valid.json'), 'utf8'))); return; }
    if (k === 'unknown') { send(200, { success: true, answer: 'x', machines: [{ name: '不存在的机型', scene: '月球' }] }); return; }
    if (k === 'stale') { send(200, { robot: 'r', scene: 's', deploy: 'd', delivery: 'v', catalogVersion: '别的版本' }); return; }
    if (k === 'missing') { send(200, { robot: '只有机型', engine: 'coze' }); return; }
    if (k === 'empty') { send(200, { robot: '', scene: 's', deploy: 'd', delivery: 'v' }); return; }
    send(200, {});
  });
});
function b0(body) { try { return JSON.parse(body || '{}'); } catch (e) { return {}; } }
await new Promise((r) => { UP.listen(0, '127.0.0.1', r); });
const UP_PORT = UP.address().port;
const UP_BASE = 'http://127.0.0.1:' + UP_PORT;

/* ── 1. 纯函数 ──
   模块缺失时不要直接崩：记一项红，继续跑后面的真实服务用例，
   这样在旧代码上能看到“链路/开关”层面的红，而不只是一句 Cannot find module。 */
let ai = null;
try { ai = require(path.join(ROOT, 'server/ai-provider.js')); } catch (e) { ai = null; }
check('server/ai-provider.js 可加载', !!ai && typeof ai.mapMainBody === 'function');
const mapMainBody = ai ? ai.mapMainBody : function () { throw Object.assign(new Error('no adapter'), { code: 'NO_ADAPTER' }); };
const field = ai ? ai.field : function () { return null; };
const catalog = [{ sku: 'SM-REC-01', sourceSkuId: 'sku-reception', name: { zh: '迎宾服务机器人', en: 'Reception service robot', ja: '受付サービスロボット' }, scene: { zh: '购物中心中庭主动线' }, deploy: { zh: '开业前 3 天进场调试' }, delivery: { zh: '含操作员 2 名' } }];
const opt = { lang: 'zh', catalogVersion: 'v1', catalog: () => catalog };
let mapped = null, err = null;
try { mapped = mapMainBody({ success: true, engine: 'coze', answer: '模型生成的长文本', machines: [{ id: 101, name: '迎宾服务机器人', scene: '购物中心中庭主动线', price: '¥1,800/天' }], skills: [], accessories: [] }, opt); } catch (e) { err = e; }
check('main-ai.valid.json 映射成四段式且不缺字段', !err && mapped && mapped.robot === '迎宾服务机器人' && mapped.scene === '购物中心中庭主动线'
  && mapped.deploy.zh === '开业前 3 天进场调试' && mapped.delivery.zh === '含操作员 2 名', err ? err.code : JSON.stringify(mapped));
check('四段式以外的字段（answer/price/skills）不进入结果', !!mapped && Object.keys(mapped).sort().join() === 'delivery,deploy,robot,scene'.split(',').sort().join() && !/模型生成/.test(JSON.stringify(mapped)));
function tryMap(d, o) { try { return { ok: mapMainBody(d, o) }; } catch (e) { return { code: e.code }; } }
check('契约四段式：字符串', tryMap({ robot: 'a', scene: 'b', deploy: 'c', delivery: 'd' }, opt).ok && tryMap({ robot: 'a', scene: 'b', deploy: 'c', delivery: 'd' }, opt).ok.robot === 'a');
const i18n = tryMap({ robot: { zh: '迎宾', en: 'Reception' }, scene: { en: 'Atrium' }, deploy: { ja: '構築' }, delivery: { zh: '含操作员' } }, opt);
check('契约四段式：{zh,en,ja} 对象', i18n.ok && i18n.ok.robot.en === 'Reception' && i18n.ok.scene.en === 'Atrium');
check('契约响应缺字段 → MAIN_MISSING_FIELD', tryMap({ robot: 'a', scene: 'b' }, opt).code === 'MAIN_MISSING_FIELD');
check('契约响应 catalogVersion 与请求不一致 → CATALOG_MISMATCH', tryMap({ robot: 'a', scene: 'b', deploy: 'c', delivery: 'd', catalogVersion: '别的版本' }, opt).code === 'CATALOG_MISMATCH');
check('响应 catalogVersion 与请求一致 → 通过', tryMap({ robot: 'a', scene: 'b', deploy: 'c', delivery: 'd', catalogVersion: 'v1' }, opt).ok);
check('success:false → MAIN_UNSUCCESSFUL', tryMap({ success: false, message: 'x' }, opt).code === 'MAIN_UNSUCCESSFUL');
check('机型不在 effective catalog → MACHINE_NOT_IN_CATALOG', tryMap({ machines: [{ name: '不存在的机型' }] }, opt).code === 'MACHINE_NOT_IN_CATALOG');
check('现有格式在非中文页面 → MAIN_LANG_UNSUPPORTED（不给英文访客看中文）', tryMap({ machines: [{ name: '迎宾服务机器人' }] }, { lang: 'en', catalog: () => catalog }).code === 'MAIN_LANG_UNSUPPORTED');
check('没有 machines → MAIN_NO_MACHINES', tryMap({ success: true, answer: '只有一段话' }, opt).code === 'MAIN_NO_MACHINES');
check('字段超 2000 字符被拒绝', field('x'.repeat(2001)) === null && (field({ zh: 'x'.repeat(2001), en: 'ok' }) || {}).en === 'ok');

/* ── 真实服务 ── */
const PASSWORD = 'ai-adapter-gate-pass';
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, '_tools/fixtures/main-catalog.valid.json'), 'utf8'));
const { normalizeCatalog } = require(path.join(ROOT, 'server/product-source.js'));
function dataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-ai-adapter-'));
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(normalizeCatalog(fixture).catalog));
  return dir;
}
async function start(name, extraEnv) {
  seq += 1;
  const port = 8960 + (process.pid % 40) + (seq % 20);
  const dir = dataDir();
  if (name === 'E') fs.writeFileSync(path.join(dir, 'ai.json'), JSON.stringify({ advisorMode: 'assisted' }));
  const child = startProviderHarness(ROOT, Object.assign({}, process.env, {
      DATA_DIR: dir, PORT: String(port), ADMIN_PASSWORD: PASSWORD, NODE_ENV: 'development', LEADS_FSYNC: '0',
      MAIN_AI_URL: '', MAIN_AI_TOKEN: '', RECOMMEND_PROVIDER: 'auto',
      LLM_API_KEY: '', LLM_BASE_URL: '', RECOMMEND_RATE_MAX: '1000', RECOMMEND_GLOBAL_MAX: '100000',
    }, extraEnv || {}));
  let logs = '';
  child.stderr.on('data', (d) => { logs += d.toString(); });
  const base = 'http://127.0.0.1:' + port;
  let alive = false;
  for (let i = 0; i < 60 && !alive; i++) {
    try { alive = (await fetch(base + '/api/health')).ok; } catch (e) { /* retry */ }
    if (!alive) await sleep(120);
  }
  if (!alive) { child.kill(); return { error: '服务没起来：' + logs.slice(-300) }; }
  const login = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  return {
    name, base, child, dir, logs, alive,
    async rec(need, lang) {
      return preview(child, need, lang);
    },
    async status() {
      const r = await fetch(base + '/api/admin/rules', { headers: { Cookie: cookie } });
      return (await r.json()).engine || {};
    },
    async stop() {
      if (child.exitCode === null) child.kill();
      await sleep(150);
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
    },
  };
}
const FOUR = (b) => !!(b && b.robot && b.scene && b.deploy && b.delivery && b.ref);
const mainOnly = { RECOMMEND_PROVIDER: 'main', MAIN_AI_URL: UP_BASE + '/api/platform/website/recommend', MAIN_AI_TOKEN: 'gate-token', MAIN_AI_TIMEOUT_MS: '800' };

const A = await start('A', mainOnly);
check('实例 A 启动（provider=main）', !A.error, A.error);
if (!A.error) {
  const st0 = await A.status();
  check('后台规则页 engine 带 provider 链路', st0.provider && st0.provider.chain.join() === 'main,local' && st0.provider.mainConfigured === true, JSON.stringify(st0.provider && st0.provider.chain));
  const c = await A.rec('CASE:contract 商场开业');
  check('契约响应 → source=main、200', c.status === 200 && c.body.source === 'main' && c.body.robot === '迎宾服务机器人 ×2', 'status=' + c.status + ' ' + JSON.stringify(c.body).slice(0, 120));
  check('返回给前端的只有四段式 + ref/source', Object.keys(c.body).sort().join() === 'delivery,deploy,ref,robot,scene,source' && !/不应出现|machines/.test(JSON.stringify(c.body)), Object.keys(c.body).join());
  check('ref 由官网自己生成，不沿用 main 的 ref', /^REF SM-\d{4}$/.test(c.body.ref || ''), c.body.ref);
  const i = await A.rec('CASE:i18n 酒店接待');
  check('契约 {zh,en,ja} 字段原样保留', i.status === 200 && i.body.source === 'main' && i.body.robot && i.body.robot.en === 'Reception robot', JSON.stringify(i.body).slice(0, 140));
  const l = await A.rec('CASE:legacy 商场开业需要两台迎宾机器人');
  check('main 现有格式 → robot 取机型、deploy/delivery 取目录事实', l.status === 200 && l.body.source === 'main' && l.body.robot === '迎宾服务机器人' && l.body.deploy && l.body.deploy.zh === '开业前 3 天进场调试，活动日全天值守', JSON.stringify(l.body).slice(0, 200));
  check('现有格式的 answer/price 没有透传', !/建议使用迎宾服务机器人|1,800/.test(JSON.stringify(l.body)));
  check('请求带 Bearer token（只在服务端）', hits['contract:auth'] === 'Bearer gate-token', hits['contract:auth']);
  /* 每个失败用例后插一次成功，清零连续失败计数，避免熔断抢在后面用例前打开。 */
  for (const k of ['missing', 'badjson', 'unknown', 'empty', 'stale']) {
    const r = await A.rec('CASE:' + k + ' 每次不同的需求 ' + k);
    check(k + ' → 不抛错，200 + 本地规则四段式', r.status === 200 && r.body.source === 'rules' && FOUR(r.body), 'status=' + r.status + ' source=' + r.body.source);
    await A.rec('CASE:contract 清零熔断计数 ' + k);
  }
  hits['500'] = 0;
  const r5 = await A.rec('CASE:500 主库故障');
  check('5xx → 重试 1 次后仍回落本地规则', r5.status === 200 && r5.body.source === 'rules' && hits['500'] === 2, 'hits=' + hits['500']);
  await A.rec('CASE:contract 清零熔断计数 500');
  const r429 = await A.rec('CASE:429 被限流');
  check('429 → 回落规则，按 Retry-After 短暂熔断', r429.status === 200 && r429.body.source === 'rules' && (await A.status()).provider.main.openMs > 500);
  await sleep(1100);
  await A.rec('CASE:contract 清零熔断计数 429');
  const r404 = await A.rec('CASE:404 接口未部署');
  const s404 = await A.status();
  check('404 → 回落规则，熔断至少 30 分钟（部署问题不值得频繁重试）', r404.status === 200 && r404.body.source === 'rules' && s404.provider.main.openMs > 25 * 60 * 1000, 'openMs=' + (s404.provider.main.openMs));
  await A.stop();
}

const B = await start('B', Object.assign({}, mainOnly, { MAIN_AI_TIMEOUT_MS: '300' }));
check('实例 B 启动（短超时）', !B.error, B.error);
if (!B.error) {
  const s = await B.rec('CASE:slow 主库很慢');
  check('超时 → 200 + 本地规则，耗时不超过超时预算的 2 倍', s.status === 200 && s.body.source === 'rules' && s.ms < 700, 'status=' + s.status + ' ms=' + s.ms);
  hits['slow'] = 0;
  /* 慢请求 1 次 + 坏 JSON 第 2 次失败即达 3 次 → 第 3 个坏 JSON 请求已被熔断跳过，不再打上游。 */
  hits['badjson'] = 0;
  for (let n = 0; n < 3; n++) await B.rec('CASE:badjson 第 ' + n + ' 次坏响应');
  const opened = await B.status();
  check('连续 3 次失败 → 熔断开启，之后的请求不再打上游', opened.provider.main.openMs > 4 * 60 * 1000 && opened.provider.main.fail === 3 && hits['badjson'] === 2, 'fail=' + opened.provider.main.fail + ' openMs=' + opened.provider.main.openMs + ' hits=' + hits['badjson']);
  const skipped = await B.rec('CASE:slow 熔断期间的请求');
  check('熔断期间直接走规则，不再等超时', skipped.status === 200 && skipped.body.source === 'rules' && skipped.ms < 250 && hits['slow'] === 0, 'ms=' + skipped.ms + ' hits=' + hits['slow']);
  const r401 = await B.rec('CASE:401 token 无效');
  const s401 = await B.status();
  check('401 → 回落规则；熔断状态仍为开启', r401.status === 200 && s401.provider.main.openMs > 0);
  await B.stop();
}

const C = await start('C', Object.assign({}, mainOnly, { RECOMMEND_PROVIDER: 'local' }));
check('实例 C 启动（provider=local，但配了 MAIN_AI_URL）', !C.error, C.error);
if (!C.error) {
  const before = hits['contract'] || 0;
  const r = await C.rec('CASE:contract 即使配了主库 AI');
  const st = await C.status();
  check('local → 只走规则，绝不调用主库', r.status === 200 && r.body.source === 'rules' && (hits['contract'] || 0) === before && st.provider.chain.join() === 'local', 'chain=' + st.provider.chain.join());
  await C.stop();
}

const D = await start('D', {});
check('实例 D 启动（什么都不配）', !D.error, D.error);
if (!D.error) {
  const r = await D.rec('工厂产线搬运');
  const st = await D.status();
  check('什么都不配 → 链路只有 local，行为与从前一致', r.status === 200 && r.body.source === 'rules' && st.provider.chain.join() === 'local' && st.provider.mainConfigured === false, JSON.stringify(st.provider));
  const miss = await D.rec('', 'en');
  check('空需求 → 兜底四段式 + source=rules', miss.status === 200 && miss.body.source === 'rules' && FOUR(miss.body));
  await D.stop();
}

const E = await start('E', Object.assign({}, mainOnly, { RECOMMEND_PROVIDER: 'auto', LLM_API_KEY: 'llm-key', LLM_BASE_URL: UP_BASE + '/llm/v1' }));
check('实例 E 启动（auto：main + LLM）', !E.error, E.error);
if (!E.error) {
  const before = JSON.stringify(hits);
  for (const remoteAllowed of [undefined, false, true]) {
    const need = 'CASE:contract 纽约商场 10 台 test@example.com ' + String(remoteAllowed);
    for (const route of ['recommend', 'advisor/turn']) {
      const res = await fetch(E.base + '/api/' + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ need, original: need, lang: 'zh', remoteAllowed }),
      });
      const d = await res.json();
      check(route + ' 公开请求只在本地处理，remoteAllowed=' + remoteAllowed,
        res.status === 200 && (route === 'recommend' ? FOUR(d) && d.source === 'rules' :
          d.mode === 'local' && d.draft && d.confirmed.quantity === 10));
    }
  }
  check('配置 main、模型和 assisted 后两条公共入口均零外发', JSON.stringify(hits) === before);
  const st = await E.status();
  check('auto 链路顺序 = main → openai → local', st.provider.chain.join() === 'main,openai,local', st.provider.chain.join());
  const e1 = await E.rec('CASE:contract 两个远端都配了');
  check('auto：main 成功即用 main', e1.status === 200 && e1.body.source === 'main');
  const e2 = await E.rec('CASE:500 主库挂了');
  const publicRepeat = await (await fetch(E.base + '/api/recommend', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ need: 'CASE:500 主库挂了', lang: 'zh' }),
  })).json();
  check('模型诊断中的虚构承诺不能污染同请求公开结果', e2.body.delivery === 'USD 1' &&
    publicRepeat.mode === 'assessment' && !/MISSING-SKU|USD 1|保证明天|LLM 机型/.test(JSON.stringify(publicRepeat)));
  check('auto：main 5xx 后落到 LLM', e2.status === 200 && e2.body.source === 'llm' && e2.body.robot === 'LLM 机型', 'source=' + e2.body.source);
  const e3 = await E.rec('CASE:llmfail 主库没有这个机型所以 LLM 也挂');
  check('auto：main、LLM 都失败 → 本地规则', e3.status === 200 && e3.body.source === 'rules' && FOUR(e3.body), 'source=' + e3.body.source);
  await E.stop();
}

const F = await start('F', mainOnly);
check('实例 F 启动（现有格式 + 英文页）', !F.error, F.error);
if (!F.error) {
  const r = await F.rec('CASE:legacy 英文页面', 'en');
  check('现有格式在 en 页面不采用（内容是中文）→ 本地规则', r.status === 200 && r.body.source === 'rules' && r.body.robot && r.body.robot.en, 'source=' + r.body.source);
  await F.stop();
}

UP.close();
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ AI provider 适配层门禁失败：' + failed.length + ' 项 — ' + failed.map((r) => r.name).join('；'));
  process.exit(1);
}
console.log('✅ AI provider 适配层门禁通过（' + results.length + ' 项）：契约映射 / 超时 / 5xx 重试 / 坏 JSON / 缺字段 / 401·404·429 / 熔断 / local 开关 / auto 顺序');
