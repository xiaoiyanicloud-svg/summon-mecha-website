#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════
   config-gate.mjs — 配置键三处对齐门禁
   ─────────────────────────────────────────────────────────────
   代码实际读取的每个环境变量，必须同时出现在：
     1. server/config.js 的 ENV_KEYS（唯一读取入口）；
     2. .env.example（可发现、可照抄）；
     3. docker-compose.yml 的 environment（compose 下真的会进容器）。
   另允许 TOOL_ENV_KEYS 只出现在 .env.example（同步工具用，不进容器）。
   新增变量只改代码不改文档，本脚本会直接红。
   ═══════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = require('../server/config.js');

const fail = [];
function check(name, cond, detail) {
  if (!cond) fail.push(name + (detail ? '：' + detail : ''));
}

/* 1. 服务端模块不得绕过 config.js 直接读 process.env.X（config.js 自己除外） */
const bypass = [];
for (const f of fs.readdirSync(path.join(ROOT, 'server'))) {
  if (!f.endsWith('.js') || f === 'config.js') continue;
  const text = fs.readFileSync(path.join(ROOT, 'server', f), 'utf8');
  const re = /process\.env\.([A-Z][A-Z0-9_]+)/g;
  let m;
  while ((m = re.exec(text))) bypass.push(f + ':' + m[1]);
}
check('服务端没有绕过 config.js 的 process.env.X', bypass.length === 0, bypass.join(','));

/* 2. .env.example 必须覆盖全部服务端键 + 工具键 */
const envText = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
const envKeys = new Set();
for (const line of envText.split(/\r?\n/)) {
  const re = /(?:^|\s)([A-Z][A-Z0-9_]+)=/g;
  let m;
  while ((m = re.exec(line))) envKeys.add(m[1]);
}
const expectEnv = new Set(config.ENV_KEYS.concat(config.TOOL_ENV_KEYS));
const missingEnv = [...expectEnv].filter(function (k) { return !envKeys.has(k); });
check('.env.example 覆盖全部配置键', missingEnv.length === 0, '缺 ' + missingEnv.join(','));
const unknownEnv = [...envKeys].filter(function (k) { return !expectEnv.has(k); });
check('.env.example 没有未声明键', unknownEnv.length === 0, '多 ' + unknownEnv.join(','));

/* 3. compose 必须注入全部服务端键；工具键不要求进容器 */
const composeText = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
const composeKeys = new Set();
for (const line of composeText.split(/\r?\n/)) {
  const m = /^\s*-\s*([A-Z][A-Z0-9_]*)=/.exec(line);
  if (m) composeKeys.add(m[1]);
}
const missingCompose = config.ENV_KEYS.filter(function (k) { return !composeKeys.has(k); });
check('docker-compose 注入全部服务端键', missingCompose.length === 0, '缺 ' + missingCompose.join(','));
const unknownCompose = [...composeKeys].filter(function (k) {
  return config.ENV_KEYS.indexOf(k) < 0 && k !== 'NODE_ENV';
});
check('docker-compose 没有未声明键', unknownCompose.length === 0, '多 ' + unknownCompose.join(','));

/* 4. 非法值必须在 require 阶段启动失败，不能静默回落 */
const invalid = [
  ['CONTACT_RATE_MAX', 'abc'],
  ['FATAL_LIMIT', 'oops'],
  ['TRUST_PROXY_HOPS', '99'],
  ['LEADS_FSYNC', 'maybe'],
  ['PORT', '0'],
];
for (const pair of invalid) {
  const r = spawnSync(process.execPath, ['-e', "require('./server/config')"], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { [pair[0]]: pair[1] }),
    encoding: 'utf8',
  });
  check('非法配置 ' + pair[0] + '=' + pair[1] + ' 启动失败',
    r.status !== 0 && /配置无效/.test(String(r.stderr || '')), 'status=' + r.status);
}

if (fail.length) {
  console.error('✗ 配置门禁失败 ' + fail.length + ' 项：\n- ' + fail.join('\n- '));
  process.exitCode = 1;
} else {
  console.log('✅ 配置门禁：' + config.ENV_KEYS.length + ' 个服务端键 + ' +
    config.TOOL_ENV_KEYS.length + ' 个工具键，.env.example / docker-compose 均对齐；' +
    invalid.length + ' 个非法值均启动失败');
}
