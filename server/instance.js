/* 单实例锁 — 一个 DATA_DIR 只允许一个写者
  为什么需要：
  - 会话、限流桶、leadsCache、snapshotRunning 都在进程内；
  - 两个进程同时轮换/快照会把 leads 归档和快照目录写乱；
  - 追加写本身不会立刻坏，但语义已经不一致。

  设计：
  - 锁文件 DATA_DIR/.instance.lock，O_EXCL 原子创建；
  - 内容含 pid / host / startedAt / token；
  - 启动时发现锁存在：
      * PID 仍活着 → 拒绝启动（INSTANCE_LOCKED）；
      * PID 已死或文件损坏 → 视为上次崩溃残留，删除后重试；
  - 退出时只删除自己 token 对应的锁，避免误删新实例的锁。
  这不是分布式锁：只约束同一台机器、同一 DATA_DIR 的进程。
*/
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    /* Windows 上进程存在但权限不足会 EPERM；不能把它当死进程。 */
    return e.code === 'EPERM';
  }
}

function readLock(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const j = JSON.parse(raw);
    return j && typeof j === 'object' ? j : null;
  } catch (e) {
    return null;
  }
}

function acquire(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, '.instance.lock');
  const token = crypto.randomBytes(16).toString('hex');
  const payload = {
    pid: process.pid,
    token: token,
    host: os.hostname(),
    startedAt: new Date().toISOString(),
    node: process.version,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fs.writeFileSync(file, JSON.stringify(payload) + '\n', { flag: 'wx', mode: 0o600 });
      return { path: file, token: token };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const old = readLock(file);
      if (fs.existsSync(path.join(dataDir, '.legacy-controlled')) || fs.existsSync(path.join(dataDir, '.legacy-controls'))) {
        const err = new Error('受控数据目录已有锁，请先确认进程状态和移交版本');
        err.code = 'INSTANCE_LOCKED';
        throw err;
      }
      if (old && isAlive(Number(old.pid))) {
        const err = new Error(
          '已有实例在使用 DATA_DIR：PID ' + old.pid +
          '（' + (old.host || 'unknown') + '，启动于 ' + (old.startedAt || 'unknown') + '）。' +
          '同一数据目录只允许单实例；先停止它，或换一个 DATA_DIR。'
        );
        err.code = 'INSTANCE_LOCKED';
        throw err;
      }
      /* 上次崩溃/强杀留下的锁：PID 已死或 JSON 损坏。删掉重试。 */
      try { fs.unlinkSync(file); } catch (e2) { if (e2.code !== 'ENOENT') throw e2; }
    }
  }
  const err = new Error('无法取得单实例锁：' + file);
  err.code = 'INSTANCE_LOCKED';
  throw err;
}

function owns(handle) {
  if (!handle?.path || !handle.token) return false;
  try {
    const st = fs.lstatSync(handle.path);
    const info = readLock(handle.path);
    return st.isFile() && st.nlink === 1 && info?.token === handle.token && info.pid === process.pid && info.host === os.hostname();
  } catch { return false; }
}

function release(handle) {
  if (!handle || !handle.path) return;
  try {
    const raw = fs.readFileSync(handle.path, 'utf8');
    const j = JSON.parse(raw);
    if (j && j.token === handle.token) fs.unlinkSync(handle.path);
  } catch (e) { /* 已被删除 / 损坏：退出清理不应盖住原错误 */ }
}

module.exports = { acquire, release, isAlive, owns };
