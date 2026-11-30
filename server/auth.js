/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/auth.js
   管理后台鉴权：口令 → 内存会话令牌（重启即失效，够用且无状态依赖）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');

/* 口令：三级来源——data/admin.json（后台改密写入，sha256+盐）优先，
   其次环境变量 ADMIN_PASSWORD，最后默认值（index.js 启动时打警告） */
const fs = require('fs');
const path = require('path');
/* 口令文件必须跟着 DATA_DIR 走。
   原来写死 __dirname/data/admin.json：Docker 里把 ./server/data 挂成卷时，
   后台改的密码会写进镜像里的临时目录，一重新部署就回到默认口令 —— 而且没有任何报错。 */
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PW_FILE = path.join(DATA_DIR, 'admin.json');
let pwCache = null;
function customPw() {
  if (pwCache) return pwCache;
  try {
    const j = JSON.parse(fs.readFileSync(PW_FILE, 'utf8'));
    /* 兼容两种形态：新 {algo:'scrypt',salt,hash} 与旧 {salt,passwordHash} */
    if (j && j.salt && (j.hash || j.passwordHash)) pwCache = j;
  } catch (e) { /* 未改过密 */ }
  return pwCache;
}
function sha(s) { return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex'); }

/* 口令哈希：scrypt（内存硬，抗 GPU 暴力破解）。
   旧格式是 sha256(密码+盐) —— 一次 SHA256 在 GPU 上每秒能算几十亿次，8 位口令几分钟就爆破。
   老数据仍能登录，校验通过时自动升级成 scrypt，不需要用户改密、也不需要手工迁移。 */
const SCRYPT_KEYLEN = 32;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };

function scryptHash(password, salt) {
  return crypto.scryptSync(String(password), String(salt), SCRYPT_KEYLEN, SCRYPT_OPTS).toString('hex');
}

function writeScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  fs.mkdirSync(path.dirname(PW_FILE), { recursive: true });
  fs.writeFileSync(PW_FILE, JSON.stringify({
    algo: 'scrypt', salt: salt, hash: scryptHash(password, salt),
    updatedAt: new Date().toISOString(),
  }, null, 2));
  pwCache = null;
}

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

function hashEqual(hexA, hexB) {
  const a = Buffer.from(String(hexA), 'hex');
  const b = Buffer.from(String(hexB), 'hex');
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function checkPassword(input) {
  const c = customPw();
  if (c && c.algo === 'scrypt') {
    return hashEqual(scryptHash(input, c.salt), c.hash);
  }
  if (c) {
    /* 旧格式：sha256(密码 + 盐)。校验通过就地升级，用户无感。 */
    const ok = safeEqual(sha(String(input) + c.salt), c.passwordHash);
    if (ok) {
      try { writeScrypt(input); } catch (e) { console.error('[auth] 口令升级失败（不影响本次登录）', e.message); }
    }
    return ok;
  }
  return safeEqual(String(input), process.env.ADMIN_PASSWORD || 'summon2026');
}

/* 后台改密：校验旧口令 → 写 admin.json（scrypt）→ 清缓存 + 全会话失效（强制重新登录） */
function setPassword(oldPw, newPw) {
  if (!checkPassword(String(oldPw || ''))) return false;
  writeScrypt(String(newPw));
  sessions.clear();
  return true;
}

function revokeAll() { sessions.clear(); }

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
    if (i <= 0) return;
    const key = pair.slice(0, i).trim();
    const val = pair.slice(i + 1).trim();
    /* decodeURIComponent 遇到 "%"、"%zz" 这种畸形转义会抛 URIError。
       这里在请求主链路上，一抛就是整进程退出 —— 随便发个坏 Cookie 就能打挂站点。
       解不开就原样保留，交给后面的令牌校验去拒绝。 */
    try { out[key] = decodeURIComponent(val); }
    catch (e) { out[key] = val; }
  });
  return out;
}

function tokenOf(req) { return parseCookies(req).sm_admin || ''; }

module.exports = { mintToken, verifyToken, revoke, revokeAll, checkPassword, setPassword, tokenOf };
