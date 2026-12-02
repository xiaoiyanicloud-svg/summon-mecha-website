#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   instance-gate.mjs — 单实例锁回归
   ─────────────────────────────────────────────────────────────
   验证同一 DATA_DIR：
     1. 第一个实例运行时，第二个进程必须 exit 1（端口不同，排除端口冲突）；
     2. 第一个实例退出后，下一个进程可以启动；
     3. 强杀后留下的锁，按“PID 已死”清理，不会永久锁死；
     4. 锁文件记录的是当前进程 PID，且退出时释放。
   ═══════════════════════════════════════════════════════════ */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const instance = require('../server/instance.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 8940 + Math.floor(Math.random() * 40);
const PASSWORD = 'InstancePass-12345';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = [];
function check(name, cond, detail) {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (detail ? '  [' + detail + ']' : ''));
  if (!cond) fail.push(name);
}
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'sm-instance-')); }
function lockPath(dir) { return path.join(dir, '.instance.lock'); }
function start(dir, port) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: PASSWORD, NODE_ENV: 'production',
    }),
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  return { child, stderr: () => stderr };
}
async function waitHealth(port, ms) {
  const until = Date.now() + (ms || 10000);
  while (Date.now() < until) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/api/health');
      if (r.ok) return await r.json();
    } catch (e) { /* not up */ }
    await sleep(120);
  }
  return null;
}
function waitExit(child, ms) {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve(child.exitCode);
    const timer = setTimeout(() => resolve(null), ms);
    child.once('exit', (code) => { clearTimeout(timer); resolve(code); });
  });
}
async function stop(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGINT');
  if (await waitExit(child, 4000) === null) child.kill('SIGKILL');
  await waitExit(child, 2000);
  await sleep(150);
}
function cleanup(dir, child) {
  if (child && child.exitCode === null) { try { child.kill('SIGKILL'); } catch (e) { /* noop */ } }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

const dir = tmp();
let first = null;
let second = null;
let third = null;
let fourth = null;
try {
  console.log('0) release 只删除自己的 token');
  const unitDir = tmp();
  const h = instance.acquire(unitDir);
  check('acquire 创建锁且 PID 正确', fs.existsSync(lockPath(unitDir)) && JSON.parse(fs.readFileSync(lockPath(unitDir), 'utf8')).pid === process.pid);
  instance.release(Object.assign({}, h, { token: 'wrong-token' }));
  check('错误 token 不会删锁', fs.existsSync(lockPath(unitDir)));
  instance.release(h);
  check('正确 token 删除锁', !fs.existsSync(lockPath(unitDir)));
  cleanup(unitDir);

  console.log('1) 第二个实例必须被锁挡住');
  first = start(dir, BASE);
  const h1 = await waitHealth(BASE);
  check('第一个实例启动', !!h1 && h1.ok === true, h1 ? 'ok' : 'no health');
  const lock1 = JSON.parse(fs.readFileSync(lockPath(dir), 'utf8'));
  check('锁文件记录当前 PID', lock1.pid === first.child.pid, 'pid=' + lock1.pid);

  second = start(dir, BASE + 1);
  const code2 = await waitExit(second.child, 6000);
  check('第二个实例 exit=1', code2 === 1, 'exit=' + code2);
  check('失败原因指向已有实例', /已有实例在使用 DATA_DIR/.test(second.stderr()), second.stderr().split('\n')[0]);
  const h1b = await waitHealth(BASE, 2000);
  check('第一个实例仍健康（第二个没有踩到端口）', !!h1b && h1b.ok === true);

  console.log('2) 进程退出后锁可被回收');
  const exitPid = first.child.pid;
  await stop(first.child);
  first = null;
  const staleAfterStop = fs.existsSync(lockPath(dir));
  check('退出后旧 PID 不再是活进程（锁可被回收）', !staleAfterStop || !instance.isAlive(exitPid),
    staleAfterStop ? 'lock remains, pid=' + exitPid : 'lock removed');
  third = start(dir, BASE + 2);
  const h3 = await waitHealth(BASE + 2);
  check('退出后可以重新启动', !!h3 && h3.ok === true);
  await stop(third.child);
  third = null;

  console.log('3) 强杀留下的锁按 PID 已死清理');
  first = start(dir, BASE + 3);
  const h4 = await waitHealth(BASE + 3);
  check('强杀前实例健康', !!h4 && h4.ok === true);
  const oldPid = first.child.pid;
  first.child.kill('SIGKILL');
  await waitExit(first.child, 5000);
  first = null;
  check('强杀后锁文件仍在（模拟崩溃）', fs.existsSync(lockPath(dir)), fs.existsSync(lockPath(dir)) ? 'present' : 'missing');

  fourth = start(dir, BASE + 4);
  const h5 = await waitHealth(BASE + 4);
  check('崩溃残留锁不会永久锁死', !!h5 && h5.ok === true);
  const lock4 = JSON.parse(fs.readFileSync(lockPath(dir), 'utf8'));
  check('新实例持有新 PID', lock4.pid === fourth.child.pid && lock4.pid !== oldPid,
    'old=' + oldPid + ' new=' + lock4.pid);
} catch (e) {
  console.error('✗ 单实例锁测试异常：' + (e && e.message));
  process.exitCode = 1;
} finally {
  await stop(fourth && fourth.child);
  await stop(third && third.child);
  await stop(first && first.child);
  cleanup(dir, second && second.child);
  cleanup(dir, fourth && fourth.child);
}

if (fail.length) {
  console.error('✗ 单实例锁失败 ' + fail.length + ' 项');
  process.exitCode = 1;
} else {
  console.log('✅ 单实例锁通过（同 DATA_DIR 拒绝第二实例 / 退出或强杀残留按 PID 回收）');
}
