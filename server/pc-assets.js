'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const versions = new Map();

// 仅用于源码指定的样式和脚本。与 _tools/asset-version.mjs 共用 LF 摘要口径。
function asset(name) {
  if (!/^(?:css\/[a-z0-9-]+\.css|js\/[a-z0-9-]+\.js)$/.test(name)) throw new Error('asset');
  const file = path.join(__dirname, '..', 'assets', name);
  const st = fs.statSync(file);
  const cached = versions.get(name);
  if (cached && cached.time === st.mtimeMs && cached.size === st.size) return cached.href;
  const body = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  const href = '/assets/' + name + '?v=' + version;
  versions.set(name, { href, time: st.mtimeMs, size: st.size });
  return href;
}

module.exports = { asset };
