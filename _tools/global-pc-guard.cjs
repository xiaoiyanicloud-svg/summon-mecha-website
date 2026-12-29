/* 仅由隔离启动器在受控 Node 子进程中预载，生产代码不引用。 */
'use strict';

const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');

function demand(condition, code) {
  if (!condition) throw Object.assign(new Error(code), { code });
}

function synthetic(batch, purpose) {
  return 'QA_ONLY_' + createHash('sha256').update(batch + '/' + purpose).digest('hex');
}

function validate(env, cwd) {
  demand(env.NODE_ENV === 'test' && env.PC_QA_ROOT, 'QA_ENV');
  const root = fs.realpathSync(env.PC_QA_ROOT);
  demand(path.dirname(root) === fs.realpathSync(os.tmpdir()) && path.basename(root).startsWith('summon-web-'), 'QA_ROOT');
  const marker = JSON.parse(fs.readFileSync(path.join(root, '.batch'), 'utf8'));
  demand(/^[a-f0-9]{48}$/.test(marker.batch) && marker.batch === env.PC_QA_BATCH, 'QA_BATCH');
  const site = path.join(root, 'site');
  const data = path.join(root, 'data');
  demand(fs.realpathSync(cwd) === site && !fs.existsSync(path.join(site, '.env')), 'QA_SITE');
  demand(env.DATA_DIR === data && fs.realpathSync(data) === data && !fs.lstatSync(data).isSymbolicLink(), 'QA_DATA');
  demand(!fs.existsSync(path.join(data, '.instance.lock')), 'QA_LOCKED');
  for (const dir of ['profile', 'output']) {
    const expected = path.join(root, dir);
    demand(fs.realpathSync(expected) === expected && !fs.lstatSync(expected).isSymbolicLink(), 'QA_OUTPUT');
  }
  demand([marker.port, marker.mockPort].every(n => Number.isInteger(n) && n > 1024 && n < 65536)
    && marker.port !== marker.mockPort && env.PORT === String(marker.port), 'QA_PORT');
  demand(env.ADMIN_PASSWORD === synthetic(marker.batch, 'admin') && env.IP_SALT === synthetic(marker.batch, 'salt'), 'QA_ADMIN');
  const mock = 'http://127.0.0.1:' + marker.mockPort;
  const endpoints = {
    MAIN_AI_URL: '/ai', MAIN_CATALOG_URL: '/catalog', LLM_BASE_URL: '/model',
    MAIN_MEDIA_BASE: '/media/', NOTIFY_WEBHOOK_URL: '/notify'
  };
  for (const [name, suffix] of Object.entries(endpoints)) {
    demand(env[name] === mock + suffix, 'QA_UPSTREAM');
  }
  demand(!env.OFFSITE_DIR && env.RECOMMEND_PROVIDER === 'local' && env.PRODUCTS_SYNC_ALLOW_APPLY === '0'
    && env.PRODUCTS_OVERLAY === '0' && !env.TRUST_PROXY, 'QA_POLICY');
  const allowed = new Set(['PATH', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR',
    'SystemDrive', 'LANG', 'NODE_ENV', 'DATA_DIR', 'PORT', 'PC_QA_ROOT', 'PC_QA_BATCH', 'IP_SALT',
    'ADMIN_PASSWORD', 'RECOMMEND_PROVIDER', 'PRODUCTS_SYNC_ALLOW_APPLY', 'PRODUCTS_OVERLAY', ...Object.keys(endpoints)]);
  for (const key of Object.keys(env)) {
    demand(allowed.has(key) || (process.platform === 'win32' && [...allowed].some(k => k.toUpperCase() === key.toUpperCase())) || (process.platform === 'win32' && /^=[A-Z]:$/i.test(key)), 'QA_ENV_KEY_' + key.toUpperCase().replace(/[^A-Z_]/g, ''));
  }
  return { port: marker.port, mockPort: marker.mockPort, mock };
}

function install({ port, mockPort, mock }) {
  // 此进程的旧服务只允许经既有 fetch 访问本批次模拟端点。
  const original = globalThis.fetch;
  globalThis.fetch = (input, options) => {
    const url = new URL(input.url || input);
    demand(url.origin === mock && !url.username && !url.password, 'QA_EGRESS');
    return original(input, { ...options, redirect: 'error' });
  };
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    demand(first && first.host === '127.0.0.1' && Number(first.port) === mockPort && !first.path, 'QA_SOCKET');
    return connect.apply(this, args);
  };
  const listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function (value, callback) {
    demand(value === port && typeof callback === 'function', 'QA_LISTEN');
    return listen.call(this, port, '127.0.0.1', function () {
      callback.call(this);
      const address = this.address();
      demand(address.address === '127.0.0.1' && address.port === port, 'QA_BIND');
      process.send?.({ type: 'bound', loopback: true });
    });
  };
  process.on('message', async message => {
    if (message === 'stop') process.emit('SIGTERM');
    if (message !== 'probe') return;
    const refused = [];
    for (const url of ['https://outside.invalid/blocked', 'http://127.0.0.1:1/blocked']) {
      try { await fetch(url); } catch (err) { if (err.code === 'QA_EGRESS') refused.push(err.code); }
    }
    try { net.connect({ host: 'outside.invalid', port: 1 }); } catch (err) {
      if (err.code === 'QA_SOCKET') refused.push(err.code);
    }
    const result = await fetch(mock + '/probe');
    process.send?.({ type: 'isolation', refused, mock: (await result.json()).synthetic === true });
  });
}

module.exports = { validate, synthetic };
if (require.main === module) {
  demand(process.send, 'QA_IPC');
  // libuv 在 Windows 创建进程时自动补入以下账户环境，旧站无需这些值。
  if (process.platform === 'win32') {
    for (const key of ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'USERDOMAIN', 'USERNAME', 'USERPROFILE']) {
      delete process.env[key];
    }
  }
  try {
    install(validate(process.env, process.cwd()));
    require(path.join(process.cwd(), 'server', 'index.js'));
  } catch (error) {
    process.send({ type: 'refusal', code: /^QA_[A-Z_]+$/.test(error.code) ? error.code : 'QA_BOOT' }, () => process.exit(2));
  }
}
