#!/usr/bin/env node
/* html-cache-gate.mjs — 词典改了，HTML 变体的 ETag/缓存必须跟着失效
   ─────────────────────────────────────────────────────────────
   回归的线上问题：
     只改 assets/js/i18n.js 的 page.privacy.title，不改 privacy.html；
     旧进程的 htmlCache 仍返回旧标题，旧 ETag 还回 304。

   这个脚本会临时改 i18n.js 的一行英文标题，验证：
     1. 同进程再请求，标题必须变；
     2. ETag 必须变；
     3. 带旧 ETag 的条件请求必须 200，不能 304。

   测试结束在 finally 里恢复原文件；服务用独立临时 DATA_DIR/端口。
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8960 + Math.floor(Math.random() * 30);
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-htmlcache-'));
const I18N = path.join(ROOT, 'assets', 'js', 'i18n.js');
const NEEDLE = "'page.privacy.title': 'Privacy & Data Protection | SUMMON MECHA'";
const REPLACEMENT = "'page.privacy.title': 'Privacy & Data Protection | CACHE TEST'";

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? '  ✅ ' : '  ❌ ') + name + (detail ? '  — ' + detail : ''));
}

const original = fs.readFileSync(I18N, 'utf8');
if (!original.includes(NEEDLE)) {
  console.error('✗ i18n.js 找不到测试标题，脚本需要更新 fixture：' + NEEDLE);
  process.exit(1);
}

let child = null;
let changed = false;
let log = '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.ok) return true;
    } catch (e) { /* 还没起来 */ }
    await sleep(100);
  }
  return false;
}

try {
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR, ADMIN_PASSWORD: 'html-cache-test-pw', TRUST_PROXY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });

  if (!(await waitUp())) {
    console.error('✗ 服务没起来\n' + log);
    process.exitCode = 1;
  } else {
    const headers = { 'Accept-Language': 'zh-CN,zh;q=0.9' };
    const first = await fetch(BASE + '/privacy.html?lang=en', { headers });
    const firstText = await first.text();
    const oldEtag = first.headers.get('etag');
    check('初始英文标题正确', /<title>Privacy &amp; Data Protection/.test(firstText), 'HTTP ' + first.status);
    check('初始响应带 ETag', !!oldEtag, oldEtag || 'missing');

    const mutated = original.replace(NEEDLE, REPLACEMENT);
    fs.writeFileSync(I18N, mutated);
    changed = true;
    /* 强制推进 mtime：Windows 文件时间戳的粒度可能让同毫秒写入看起来没变。
       正常情况下 size 也会变，dochead 的 mtime+size 双重判断都能兜住。 */
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(I18N, future, future);

    const second = await fetch(BASE + '/privacy.html?lang=en', { headers });
    const secondText = await second.text();
    const newEtag = second.headers.get('etag');
    check('词典改动后同进程标题立即变', /CACHE TEST/.test(secondText), 'HTTP ' + second.status);
    check('词典改动后 ETag 必须变', !!newEtag && newEtag !== oldEtag, oldEtag + ' -> ' + newEtag);

    const conditional = await fetch(BASE + '/privacy.html?lang=en', {
      headers: Object.assign({ 'If-None-Match': oldEtag }, headers),
    });
    const conditionalText = await conditional.text();
    check('旧 ETag 不能再换到 304', conditional.status === 200, 'HTTP ' + conditional.status);
    check('旧 ETag 的条件请求拿到新标题', /CACHE TEST/.test(conditionalText), 'HTTP ' + conditional.status);
  }
} finally {
  if (changed) {
    fs.writeFileSync(I18N, original);
    const now = new Date();
    fs.utimesSync(I18N, now, now);
  }
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
  }
  await sleep(300);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* noop */ }
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error('✗ HTML 缓存门禁失败：' + failed.length + ' 项');
  process.exit(1);
}
console.log('✅ HTML 缓存门禁通过：词典变更使标题、ETag 与 304 条件请求同时更新');
