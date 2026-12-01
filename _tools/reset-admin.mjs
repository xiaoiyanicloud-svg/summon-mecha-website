#!/usr/bin/env node
/* reset-admin.mjs — 后台口令离线重置（被锁在门外时的最后一条路）
   ─────────────────────────────────────────────────────────────
   什么时候用：
     · 忘了后台口令，且 ADMIN_PASSWORD 环境变量也已经改过/丢失；
     · admin.json 被写坏，登录一路 403，而服务还在跑。
   它做的事只有一件：把 DATA_DIR/admin.json 原子地重写成 scrypt，并打印新口令的
   存放位置。不会碰线索、不会碰会话（会话在内存里，重启即失效）。

   用法：
     node _tools/reset-admin.mjs --password 'NewStrongPass-123'
     ADMIN_PASSWORD='NewStrongPass-123' node _tools/reset-admin.mjs
     node _tools/reset-admin.mjs --password '...' --force     # 允许 <8 位（不推荐）

   安全：口令只从命令行/环境读，不落日志、不回显。
*/
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'server', 'data');

const argv = process.argv.slice(2);
const arg = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : '';
};
const pw = arg('--password') || process.env.ADMIN_PASSWORD || '';
const force = argv.includes('--force');

if (!pw) {
  console.error('用法：node _tools/reset-admin.mjs --password \'NewStrongPass-123\'');
  console.error('  或：ADMIN_PASSWORD=\'NewStrongPass-123\' node _tools/reset-admin.mjs');
  process.exit(2);
}
if (pw.length < 8 && !force) {
  console.error('口令至少 8 位（确需短口令加 --force）');
  process.exit(2);
}

/* 参数必须与 server/auth.js 的 SCRYPT_OPTS 一致，并写进 admin.json。
   只写 hash 不写 N，auth 会按旧档 N=16384 去验，登录直接 403（auth-regress 有断言兜底）。 */
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/* 自检：先证明 scrypt 在这台机器上能用，再动真文件 */
try { crypto.scryptSync('x', 'y', 32, SCRYPT); }
catch (e) { console.error('scrypt 不可用：' + e.message); process.exit(1); }

const store = require(path.join(ROOT, 'server', 'store.js'));
const salt = crypto.randomBytes(16).toString('hex');
const hash = await new Promise((resolve, reject) => {
  crypto.scrypt(pw, salt, 32, SCRYPT, (err, dk) => (err ? reject(err) : resolve(dk.toString('hex'))));
});

const file = path.join(DATA_DIR, 'admin.json');
let backup = '';
if (fs.existsSync(file)) {
  backup = file + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  fs.copyFileSync(file, backup);
}

store.writeJson('admin.json', {
  algo: 'scrypt', salt, hash,
  N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
  updatedAt: new Date().toISOString(),
});
console.log('✓ 已重置后台口令（scrypt）→ ' + file);
if (backup) console.log('  旧文件已备份 → ' + path.basename(backup));
console.log('  重启服务后生效：内存里的旧会话会随进程一起消失。');
