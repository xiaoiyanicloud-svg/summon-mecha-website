/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/notify.js
   线索 Webhook 通知：指数退避重试 + 失败记录落盘 + 后台测试发送。
   零外部依赖；不改变 config.js 变量清单（沿用 NOTIFY_WEBHOOK_URL）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const config = require('./config');

const TIMEOUT_MS = 5000;
const RETRY_DELAYS_MS = [500, 1500, 4000];
const FAIL_LOG = path.join(store.DATA_DIR, 'notify-failures.jsonl');
const FAIL_MAX_BYTES = 512 * 1024;

function webhookUrl() {
  return String(config.NOTIFY_WEBHOOK_URL || '').trim();
}

function recordFailure(meta) {
  try {
    fs.mkdirSync(store.DATA_DIR, { recursive: true });
    store.appendFileCapped(FAIL_LOG, JSON.stringify({
      at: new Date().toISOString(),
      id: meta.id || '',
      kind: meta.kind || '',
      lang: meta.lang || '',
      attempts: meta.attempts || 0,
      error: String(meta.error || 'unknown').slice(0, 200),
    }) + '\n', FAIL_MAX_BYTES);
  } catch (e) {
    console.error('[notify] 记录失败日志出错：', e.message);
  }
}

async function postOnce(url, payload) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
  if (typeof timer.unref === 'function') timer.unref();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, error: 'HTTP ' + res.status };
    return { ok: true, status: res.status };
  } catch (e) {
    return { ok: false, status: 0, error: (e && e.name === 'AbortError') ? 'timeout' : String((e && e.message) || e) };
  } finally {
    clearTimeout(timer);
  }
}

function sendLead(lead) {
  const url = webhookUrl();
  if (!url) return;
  const payload = {
    type: 'lead',
    lead: {
      id: lead.id,
      name: lead.name,
      email: lead.email,
      company: lead.company,
      kind: lead.kind,
      lang: lead.lang,
      message: lead.message,
      source: lead.source || '',
    },
  };
  let attempt = 0;
  function run() {
    attempt += 1;
    postOnce(url, payload).then(function (r) {
      if (r.ok) return;
      if (attempt <= RETRY_DELAYS_MS.length) {
        const wait = RETRY_DELAYS_MS[attempt - 1];
        const t = setTimeout(run, wait);
        if (typeof t.unref === 'function') t.unref();
        return;
      }
      console.error('[notify] 推送失败（已重试 ' + (attempt - 1) + ' 次）：', lead.id, r.error);
      recordFailure({ id: lead.id, kind: lead.kind, lang: lead.lang, attempts: attempt, error: r.error });
    });
  }
  run();
}

async function sendTest() {
  const url = webhookUrl();
  if (!url) return { configured: false, ok: false, error: '未配置 NOTIFY_WEBHOOK_URL' };
  const r = await postOnce(url, {
    type: 'test',
    at: new Date().toISOString(),
    message: 'SUMMON MECHA 后台通知连通性测试',
  });
  return Object.assign({ configured: true }, r);
}

function readFailures() {
  try {
    const text = fs.readFileSync(FAIL_LOG, 'utf8').trim();
    if (!text) return [];
    return text.split('\n').slice(-50).reverse().map(function (l) {
      try { return JSON.parse(l); } catch (e) { return null; }
    }).filter(Boolean);
  } catch (e) {
    return [];
  }
}

function clearFailures() {
  try {
    if (fs.existsSync(FAIL_LOG)) fs.writeFileSync(FAIL_LOG, '', 'utf8');
    return true;
  } catch (e) {
    return false;
  }
}

function status() {
  const items = readFailures();
  return { configured: !!webhookUrl(), failures: items.length, items: items };
}

module.exports = { sendLead, sendTest, readFailures, clearFailures, status };
