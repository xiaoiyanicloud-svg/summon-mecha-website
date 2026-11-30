/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/contact.js
   POST /api/contact  线索收集
   校验 → 蜜罐/速度反垃圾 → JSONL 落盘 → 可选 Webhook 通知
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const NOTIFY_WEBHOOK_URL = process.env.NOTIFY_WEBHOOK_URL || '';
const IP_SALT = process.env.IP_SALT || 'summon-mecha-default-salt';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* 保守收紧：只做必要收集（合规红线，见 TEAM.md） */
function clean(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function hashIp(ip) {
  return crypto.createHash('sha256').update(IP_SALT + ip).digest('hex').slice(0, 16);
}

function appendLead(lead) {
  store.appendLead(lead);
}

/* 可选通知：fire-and-forget，失败只记日志，绝不影响提交结果 */
function notify(lead) {
  if (!NOTIFY_WEBHOOK_URL) return;
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 5000);
  fetch(NOTIFY_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'lead', lead: { id: lead.id, name: lead.name, email: lead.email, company: lead.company, kind: lead.kind, lang: lead.lang, message: lead.message } }),
    signal: ctrl.signal,
  }).catch(function (e) { console.error('[notify]', e.message); })
    .finally(function () { clearTimeout(timer); });
}

module.exports = async function handleContact(body, req) {
  if (typeof body !== 'object' || body === null) return { status: 400, body: { error: 'bad request' } };

  const name = clean(body.name, 80);
  const email = clean(body.email, 254);
  const company = clean(body.company, 120);
  const message = clean(body.message, 2000);
  const kind = body.kind === 'partner' ? 'partner' : 'client';
  const lang = ['zh', 'en', 'ja'].indexOf(body.lang) >= 0 ? body.lang : 'zh';

  if (!name) return { status: 400, body: { error: 'name required' } };
  if (!EMAIL_RE.test(email)) return { status: 400, body: { error: 'email invalid' } };

  /* 反垃圾：蜜罐字段被填 / 提交过快（<2.5s）→ 假成功，仅落盘标记不通知 */
  const hp = clean(body.website, 200);
  const elapsed = parseInt(body.elapsedMs, 10) || 0;
  const spam = !!hp || (elapsed > 0 && elapsed < 2500);

  /* B2 去重：同邮箱 24h 内重复提交 → 合并到原记录（计数+1，需求追加），不新增行 */
  const leads = store.readLeads();
  const emailLc = email.toLowerCase();
  const dupIdx = leads.findIndex(function (l) {
    /* 历史数据里可能有缺 email 的老记录（早期 schema），要对 undefined 免疫：
       原实现直接 l.email.toLowerCase()，一条脏记录就能让所有新提交 500。 */
    return !l.spam && typeof l.email === 'string' &&
      l.email.toLowerCase() === emailLc &&
      (Date.now() - new Date(l.receivedAt).getTime()) < 86400000;
  });
  if (dupIdx >= 0) {
    const d = leads[dupIdx];
    store.updateLead(d.id, {
      dupCount: (d.dupCount || 0) + 1,
      lastAt: new Date().toISOString(),
      message: (message && d.message !== message) ? ((d.message || '') + ' | ' + message).slice(0, 2000) : d.message,
    });
    return { status: 202, body: { ok: true, id: d.id, merged: true } };
  }

  const lead = {
    id: 'LD-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
    receivedAt: new Date().toISOString(),
    name, email, company, message, kind, lang,
    status: 'new',
    source: clean(body.source, 120) || 'contact',
    referrer: clean(body.referrer, 200),
    spam,
    ipHash: hashIp(req.socket.remoteAddress || 'unknown'),
    ua: clean(req.headers['user-agent'], 200),
  };

  try { appendLead(lead); } catch (e) { console.error('[store]', e); return { status: 500, body: { error: 'storage failed' } }; }

  if (!spam) notify(lead);
  else console.log('[contact] spam dropped silently:', lead.id);

  /* 统一 202：不给垃圾提交方任何可探测信号 */
  return { status: 202, body: { ok: true, id: lead.id } };
};
