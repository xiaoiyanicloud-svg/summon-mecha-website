/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/auth.js
   管理后台鉴权：口令 → 内存会话令牌（重启即失效，够用且无状态依赖）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./store');
const config = require('./config');

/* 口令：两级来源——data/admin.json（后台改密写入，scrypt+盐）优先，
   其次环境变量 ADMIN_PASSWORD。绝不内置任何固定默认口令：
   development 首次启动若两者都没有，生成一次性随机口令并写入 admin.json，
   只在启动日志打印一次；production 直接拒绝启动。 */
/* 口令文件必须跟着 DATA_DIR 走。
   原来写死 __dirname/data/admin.json：Docker 里把 ./server/data 挂成卷时，
   后台改的密码会写进镜像里的临时目录，一重新部署就回到默认口令 —— 而且没有任何报错。 */
const DATA_DIR = config.DATA_DIR;
const PW_FILE = path.join(DATA_DIR, 'admin.json');
let controlledAuth = false;
let originalFileRequired = false;
let pwCache = null;
let pwLoaded = false;      // 已尝试读过（没文件也算读过）——避免每个请求都 ENOENT 一次
let pwCheckedAt = 0;       // 最多 5 秒回一次盘：外面用 reset 工具换了口令，不必重启也能生效
let pwBroken = false;      // 文件存在但读不懂（被写坏/手工改错）——登录成功后用它自愈
function customPw() {
  const now = Date.now();
  if (!controlledAuth && pwLoaded && now - pwCheckedAt < 5000) return pwCache;
  if (controlledAuth) {
    pwCache = null;
    if (require('./legacy-control').exists(PW_FILE)) {
      const st = fs.lstatSync(PW_FILE);
      if (!st.isFile() || st.nlink !== 1 || fs.realpathSync(PW_FILE) !== PW_FILE) return null;
      originalFileRequired = true;
    }
  }
  pwCheckedAt = now;
  pwLoaded = true;
  let raw;
  try { raw = fs.readFileSync(PW_FILE, 'utf8'); } catch (e) { pwBroken = false; return null; }
  try {
    const j = JSON.parse(raw);
    /* 兼容两种形态：新 {algo:'scrypt',salt,hash} 与旧 {salt,passwordHash} */
    if (j && j.salt && (j.hash || j.passwordHash)) { pwCache = j; pwBroken = false; return pwCache; }
    pwBroken = true;
  } catch (e) { pwBroken = true; }
  return null;
}
function sha(s) { return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex'); }

/* 口令哈希：scrypt（内存硬，抗 GPU 暴力破解）。
   旧格式是 sha256(密码+盐) —— 一次 SHA256 在 GPU 上每秒能算几十亿次，8 位口令几分钟就爆破。
   老数据仍能登录，校验通过时自动升级成 scrypt，不需要用户改密、也不需要手工迁移。

   ★ 必须用异步版本：scryptSync 单次 74ms 会**占住事件循环**，8 个并发登录 ≈ 600ms，
   期间整站（包括 /api/health）全部停摆。crypto.scrypt 走 libuv 线程池，不挡主循环。 */
const SCRYPT_KEYLEN = 32;
/* 参数必须写进 admin.json：只存 hash 不存 N，换档之后旧哈希永远验不过。
   实测（本机 i5-10400，8 并发走 libuv 4 线程）：
     N=16384 → 单次 59ms / 8 并发 164ms / RSS +64MB
     N=32768 → 单次 118ms / 8 并发 290ms / RSS +128MB
     N=65536 → 单次 226ms / 8 并发 538ms / RSS +256MB
   取 32768：内存硬成本翻倍，登录仍在百毫秒级；并发时最多 4 个哈希在算（线程池），
   RSS 峰值约 134MB，对 1GB 容器可控。再往上（OWASP 的 2^17）单次 ~450ms、峰值 500MB+，
   对一个后台登录口不划算。 */
const SCRYPT_LEGACY = { N: 16384, r: 8, p: 1 };
const SCRYPT_OPTS = { N: 32768, r: 8, p: 1 };
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

function scryptOpts(params) {
  const N = (params && params.N) || SCRYPT_LEGACY.N;
  const r = (params && params.r) || SCRYPT_LEGACY.r;
  const p = (params && params.p) || SCRYPT_LEGACY.p;
  return { N: N, r: r, p: p, maxmem: SCRYPT_MAXMEM };
}

function scryptHashAsync(password, salt, params) {
  return new Promise(function (resolve, reject) {
    crypto.scrypt(String(password), String(salt), SCRYPT_KEYLEN, scryptOpts(params), function (err, dk) {
      if (err) reject(err); else resolve(dk.toString('hex'));
    });
  });
}

/* 写 admin.json 走 store.writeJson：tmp → fsync → rename。
   旧实现是直接 writeFileSync —— 掉电时可能留下半个 JSON，而那是唯一的口令文件。 */
async function writeScrypt(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scryptHashAsync(password, salt, SCRYPT_OPTS);
  store.writeJson('admin.json', {
    algo: 'scrypt', salt: salt, hash: hash,
    N: SCRYPT_OPTS.N, r: SCRYPT_OPTS.r, p: SCRYPT_OPTS.p,
    updatedAt: new Date().toISOString(),
  });
  if (controlledAuth) originalFileRequired = true;
  pwCache = null;
  pwLoaded = false;        // 下次重新读，别让内存里留着旧口令
  pwBroken = false;
}

/* 开发模式首次启动没有口令：生成一次性随机口令，落盘为 scrypt 哈希。
   scryptSync 只在启动时跑一次（约 100ms），之后登录仍走异步版本。
   不再使用任何固定默认口令，避免“忘了设 NODE_ENV 就被接管”。 */
function generateInitialPassword() {
  const password = crypto.randomBytes(18).toString('base64url');
  const salt = crypto.randomBytes(16).toString('hex');
  let hash;
  try {
    hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, scryptOpts(SCRYPT_OPTS)).toString('hex');
    store.writeJson('admin.json', {
      algo: 'scrypt', salt: salt, hash: hash,
      N: SCRYPT_OPTS.N, r: SCRYPT_OPTS.r, p: SCRYPT_OPTS.p,
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    const err = new Error('开发模式无法生成初始后台口令（DATA_DIR 不可写？）：' + e.message);
    err.code = 'ADMIN_PASSWORD_INIT_FAILED';
    throw err;
  }
  pwCache = null;
  pwLoaded = false;
  pwBroken = false;
  return password;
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

/* 生产环境没有可用口令时拒绝启动；开发环境没有口令时生成一次性随机口令，
   不再保留固定默认口令。 */
function assertConfigured(controlled = false) {
  controlledAuth = controlled;
  if (controlled && require('./legacy-control').exists(PW_FILE)) {
    originalFileRequired = true;
    const st = fs.lstatSync(PW_FILE);
    if (!st.isFile() || st.nlink !== 1 || fs.realpathSync(PW_FILE) !== PW_FILE || !customPw()) {
      throw new Error('移交后原管理员凭据不可读，拒绝回退或自动重建');
    }
  }
  const c = customPw();
  if (c) return { source: 'file' };
  if (config.ADMIN_PASSWORD) return { source: 'env' };
  if (controlled) throw new Error('移交后需要独立配置官网管理员凭据');
  if (config.PRODUCTION) {
    const e = new Error('生产模式未配置后台口令：请设置 ADMIN_PASSWORD，或在 DATA_DIR/admin.json 写入口令后再启动');
    e.code = 'ADMIN_PASSWORD_REQUIRED';
    throw e;
  }
  return { source: 'generated', password: generateInitialPassword() };
}

async function checkPassword(input) {
  const c = customPw();
  if (c && c.algo === 'scrypt') {
    /* 旧文件只有 {salt,hash}，没有 N/r/p —— 按 16384 验，验过就地升到当前档。
       绝不能直接拿 SCRYPT_OPTS 去验旧哈希：参数一变，正确的口令也会被判错。 */
    const params = { N: c.N || SCRYPT_LEGACY.N, r: c.r || SCRYPT_LEGACY.r, p: c.p || SCRYPT_LEGACY.p };
    const ok = hashEqual(await scryptHashAsync(input, c.salt, params), c.hash);
    if (ok && (params.N < SCRYPT_OPTS.N || params.r < SCRYPT_OPTS.r || params.p < SCRYPT_OPTS.p)) {
      try {
        await writeScrypt(input);
        console.warn('[auth] scrypt 参数已从 N=' + params.N + ' 升级到 N=' + SCRYPT_OPTS.N);
      } catch (e) { console.error('[auth] scrypt 参数升级失败（不影响本次登录）', e.message); }
    }
    return ok;
  }
  if (c) {
    /* 旧格式：sha256(密码 + 盐)。校验通过就地升级，用户无感。 */
    const ok = safeEqual(sha(String(input) + c.salt), c.passwordHash);
    if (ok) {
      try { await writeScrypt(input); console.warn('[auth] 旧 sha256 口令已升级为 scrypt'); }
      catch (e) { console.error('[auth] 口令升级失败（不影响本次登录）', e.message); }
    }
    return ok;
  }
  if (controlledAuth && (originalFileRequired || pwBroken || require('./legacy-control').exists(PW_FILE))) return false;
  /* 没有任何已配置口令时直接拒绝，不再回落到固定默认口令。 */
  const expected = config.ADMIN_PASSWORD;
  if (!expected) return false;
  const ok = safeEqual(String(input), expected);
  /* 文件在但读不懂（半截 JSON / 手工改错）：用 env 口令登进来之后就地重写，
     否则每次登录都只能靠 env，且没人知道口令文件已经坏了。 */
  if (ok && pwBroken) {
    try { await writeScrypt(input); console.warn('[auth] admin.json 损坏，已按本次口令重写为 scrypt'); }
    catch (e) { console.error('[auth] 修复口令文件失败', e.message); }
  }
  return ok;
}

/* 后台改密：校验旧口令 → 写 admin.json（scrypt）→ 清缓存 + 全会话失效（强制重新登录） */
async function setPassword(oldPw, newPw) {
  if (!(await checkPassword(String(oldPw || '')))) return false;
  await writeScrypt(String(newPw));
  sessions.clear();
  return true;
}

/* 给 /api/health 用：现在到底在用哪种口令、哪来的。legacy=sha256 没升级 */
function status() {
  const c = customPw();
  if (c) {
    const algo = c.algo === 'scrypt' ? 'scrypt' : 'sha256';
    return {
      source: 'file', algo: algo, updatedAt: c.updatedAt || null,
      n: algo === 'scrypt' ? (c.N || SCRYPT_LEGACY.N) : null,
    };
  }
  if (config.ADMIN_PASSWORD) return { source: 'env', algo: 'env', updatedAt: null };
  return { source: 'unconfigured', algo: 'none', updatedAt: null };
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

module.exports = { mintToken, verifyToken, revoke, revokeAll, checkPassword, setPassword, status, tokenOf, assertConfigured };
