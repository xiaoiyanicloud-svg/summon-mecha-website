/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/auth.js
   管理后台鉴权：口令 → 内存会话令牌（重启即失效，够用且无状态依赖）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');

/* 口令：环境变量 ADMIN_PASSWORD；未配置时用默认值并在启动时打警告（index.js 负责） */
const PASSWORD = process.env.ADMIN_PASSWORD || 'summon2026';

/* 内存会话表：token → 过期时间。默认 12 小时。 */
const TTL = 12 * 3600 * 1000;
const sessions = new Map();

function mintToken() {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + TTL);
  sweep();
  return token;
}

function verifyToken(token) {
  if (typeof token !== 'string' || !sessions.has(token)) return false;
  const exp = sessions.get(token);
  if (Date.now() > exp) { sessions.delete(token); return false; }
  return true;
}

function revoke(token) { sessions.delete(token); }

/* 计时安全比较，避免逐字节试探 */
function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) {
    /* 长度不同也要耗一次比较，抹平时序 */
    crypto.timingSafeEqual(ab, ab);
    return false;
  }
  return crypto.timingSafeEqual(ab, bb);
}

function checkPassword(input) { return safeEqual(input, PASSWORD); }

function sweep() {
  const now = Date.now();
  for (const [t, exp] of sessions) if (now > exp) sessions.delete(t);
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  raw.split(';').forEach(function (pair) {
    const i = pair.indexOf('=');
    if (i > 0) out[pair.slice(0, i).trim()] = decodeURIComponent(pair.slice(i + 1).trim());
  });
  return out;
}

function tokenOf(req) { return parseCookies(req).sm_admin || ''; }

module.exports = { mintToken, verifyToken, revoke, checkPassword, tokenOf };
