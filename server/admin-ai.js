/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-ai.js
   AI 配置、通知 Webhook、前端报错日志与站内图片列表路由。
   从 admin-config.js 拆出以保持域模块体积受控（admin-route-gate）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const recommend = require('./recommend');
const notifySvc = require('./notify');
const aiConfig = require('./ai-config');
const { send, logAct, readBody } = require('./admin-shared');

async function handle(req, res, pathname, ip) {
  /* AI 模型与接口配置（独立私有文件 data/ai.json，绝不泄露明文密钥到前台/日志） */
  if (pathname === '/api/admin/ai' && req.method === 'GET') {
    return send(res, 200, Object.assign(aiConfig.publicView(), { engine: recommend.status() }));
  }
  if (pathname === '/api/admin/ai' && req.method === 'PUT') {
    const body = await readBody(req, res, 32 * 1024); if (body === null) return true;
    const err = aiConfig.validate(body);
    if (err) return send(res, 400, { error: err });
    try {
      const view = aiConfig.save(body);
      recommend.resetAiState();
      logAct(ip, 'ai.save', JSON.stringify({ provider: view.provider, advisorMode: view.advisorMode, model: view.llmModel, hasApiKey: view.hasApiKey, hasMain: !!view.mainUrl }));
      return send(res, 200, { ok: true, config: view, engine: recommend.status() });
    } catch (e) {
      return send(res, e.code === 'AI_CONFIG_INVALID' ? 400 : 500, { error: e.message || 'save failed' });
    }
  }
  if (pathname === '/api/admin/ai/reset' && req.method === 'POST') {
    try {
      const view = aiConfig.reset();
      recommend.resetAiState();
      logAct(ip, 'ai.reset');
      return send(res, 200, { ok: true, config: view, engine: recommend.status() });
    } catch (e) {
      return send(res, 500, { error: e.message || 'reset failed' });
    }
  }
  if (pathname === '/api/admin/ai/test' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    const need = String(body.need || '上海展会需要两台人形机器人迎宾讲解').trim().slice(0, 300);
    const lang = ['zh', 'en', 'ja'].indexOf(body.lang) >= 0 ? body.lang : 'zh';
    const target = ['auto', 'openai', 'main', 'local'].indexOf(body.target) >= 0 ? body.target : 'auto';
    if (!need) return send(res, 400, { error: '请输入测试需求' });
    const r = await recommend.testAi(need, lang, target);
    logAct(ip, 'ai.test', JSON.stringify({ target: target, provider: r.provider, ok: r.ok, code: r.code || '', ms: r.latencyMs }));
    return send(res, 200, r);
  }

  /* 站内图片资产列表（供场景方案/机型卡片下拉选择，过滤 logo*） */
  if (pathname === '/api/admin/assets/images' && req.method === 'GET') {
    let images = [];
    try {
      const imgDir = path.join(__dirname, '..', 'assets', 'img');
      images = fs.readdirSync(imgDir)
        .filter(function (f) { return /\.(webp|jpe?g|png)$/i.test(f) && !/^logo/i.test(f); })
        .sort()
        .map(function (f) { return 'assets/img/' + f; });
    } catch (e) { images = []; }
    return send(res, 200, { images: images });
  }

  /* 线索通知 Webhook 状态 / 连通性测试 / 失败日志清理 */
  if (pathname === '/api/admin/notify/status' && req.method === 'GET') {
    return send(res, 200, notifySvc.status());
  }
  if (pathname === '/api/admin/notify/test' && req.method === 'POST') {
    const r = await notifySvc.sendTest();
    logAct(ip, 'notify.test', r.ok ? 'ok' : (r.error || 'fail'));
    if (!r.configured) return send(res, 400, r);
    return send(res, r.ok ? 200 : 502, r);
  }
  if (pathname === '/api/admin/notify/failures/clear' && req.method === 'POST') {
    if (!notifySvc.clearFailures()) return send(res, 500, { error: 'clear failed' });
    logAct(ip, 'notify.clear');
    return send(res, 200, { ok: true });
  }

  /* 前端报错日志（与 POST /api/log 及看板 errors24h 互通） */
  if (pathname === '/api/admin/errors' && req.method === 'GET') {
    let rows = [];
    try {
      const f = path.join(store.DATA_DIR, 'errors.jsonl');
      rows = fs.readFileSync(f, 'utf8').trim().split('\n').slice(-100).reverse()
        .map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } })
        .filter(Boolean);
    } catch (e) { /* 还没有任何前端报错 */ }
    return send(res, 200, { errors: rows });
  }
  if (pathname === '/api/admin/errors/clear' && req.method === 'POST') {
    try {
      const f = path.join(store.DATA_DIR, 'errors.jsonl');
      if (fs.existsSync(f)) fs.writeFileSync(f, '', 'utf8');
    } catch (e) { return send(res, 500, { error: 'clear failed' }); }
    logAct(ip, 'errors.clear');
    return send(res, 200, { ok: true });
  }

  return false;
}

module.exports = { handle };
