/* 仅代理已登记的同源 PC 接口。此处不读取业务数据库，也不保存客户或会话内容。 */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { randomUUID } = require('node:crypto');
const config = require('./config');
const limits = require('./limits');
const { clientIp } = require('./net');
const { send } = require('./http');

const marketCode = /^[a-z][a-z0-9-]{1,31}$/;
const file = path.join(config.DATA_DIR, 'pc-gateway.json');
const isTest = config.NODE_ENV === 'test';

function endpoint(value) {
  const url = new URL(value);
  if (url.origin !== value || (url.protocol !== 'https:' &&
      !(isTest && url.protocol === 'http:' && url.hostname === '127.0.0.1' && Number(url.port) > 1024))) {
    throw new Error('invalid PC origin');
  }
  return url;
}

function readMap() {
  let stat;
  try { stat = fs.lstatSync(file); } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  if (!stat.isFile() || stat.size > 65536) throw new Error('invalid PC manifest');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (data.enabled !== true) return null;
  const origin = endpoint(data.origin);
  if (!Array.isArray(data.targets) || data.targets.length < 1 || data.targets.length > 2) {
    throw new Error('invalid PC targets');
  }
  const routes = new Map();
  const targets = data.targets.map(function (row) {
    const url = endpoint(row.origin);
    const host = row.host;
    if (typeof host !== 'string' || !/^[a-z0-9.-]+$/.test(host)
        || (url.hostname !== host && !(isTest && url.hostname === '127.0.0.1'))
        || url.origin === origin.origin || !Array.isArray(row.markets) || !row.markets.length) {
      throw new Error('invalid PC target');
    }
    const target = { url, host };
    for (const code of row.markets) {
      if (typeof code !== 'string' || !marketCode.test(code) || code === 'markets' || routes.has(code)) {
        throw new Error('ambiguous PC market');
      }
      routes.set(code, target);
    }
    return target;
  });
  if (new Set(targets.map(t => t.host)).size !== targets.length) throw new Error('duplicate PC host');
  return { origin, routes, targets, pages: data.pages };
}

function reject(res, status, code) {
  if (res.headersSent || res.destroyed) return;
  if (status === 429) res.setHeader('Retry-After', '60');
  send(res, status, {
    error: { code, message: code, fields: {}, retryable: status === 503 || status === 429, action: null },
    meta: { request_id: randomUUID(), market: null }
  });
}

function forward(target, req, code, body, download) {
  // 从空集合构造头。第三方代理头、手机、游客和旧后台凭据不得传给新进程。
  const headers = { Host: target.host, Accept: 'application/json' };
  if (req.headers['accept-language']) headers['Accept-Language'] = req.headers['accept-language'];
  const cookie = '__Secure-pc-' + code + '=';
  if (code) {
    for (const key of ['origin', 'content-type', 'x-csrf-token', 'idempotency-key']) {
      if (req.headers[key]) headers[key] = req.headers[key];
    }
    const selected = (req.headers.cookie || '').split(';').map(x => x.trim()).filter(x => x.startsWith(cookie));
    if (selected.length > 1) throw new Error('ambiguous cookie');
    if (selected.length) headers.Cookie = selected[0];
  }
  if (body) Object.assign(headers, require('./legacy-writer').headers(target, code, req, body));
  if (body) headers['Content-Length'] = String(body.length);
  const transport = target.url.protocol === 'https:' ? https : http;
  return new Promise(function (resolve, fail) {
    const call = transport.request(target.url, {
      path: req.url, headers, method: req.method, signal: AbortSignal.timeout(download ? 120000 : 8000), agent: false
    }, function (incoming) {
      if (download && incoming.statusCode === 200) {
        const h = incoming.headers;
        const size = Number(h['content-length']);
        const hash = h['x-content-sha256'];
        if (h['content-type'] !== 'application/octet-stream' || h['x-pc-market'] !== code ||
            !/^[a-f0-9]{64}$/.test(hash || '') || !Number.isSafeInteger(size) || size <= 0 ||
            h['content-encoding'] || h['transfer-encoding'] || h['content-range']) {
          incoming.destroy();
          return fail(new Error('invalid skill package'));
        }
        download.writeHead(200, {
          'Content-Type': 'application/octet-stream', 'Content-Length': String(size),
          'Content-Disposition': 'attachment; filename="skill-' + hash + '.bin"',
          'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff', 'X-Content-SHA256': hash
        });
        pipeline(incoming, download).then(() => resolve({ streamed: true }), fail);
        return;
      }
      const chunks = [];
      let size = 0;
      incoming.on('error', fail);
      incoming.on('aborted', () => fail(new Error('incomplete')));
      incoming.on('data', function (chunk) {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) incoming.destroy(new Error('PC response too large'));
        else chunks.push(chunk);
      });
      incoming.on('end', function () {
        try {
          const status = incoming.statusCode;
          if (status >= 300 && status < 400 || !/^application\/json\b/i.test(incoming.headers['content-type'] || '')) {
            throw new Error('invalid PC response');
          }
          const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!json.meta?.request_id || (json.meta.market != null && json.meta.market !== code)
              || (status < 300 && code && json.meta.market !== code)) throw new Error('wrong PC market');
          const cookies = (incoming.headers['set-cookie'] || []).filter(function (value) {
            return code && value.startsWith(cookie) && !/;\s*domain=/i.test(value)
              && value.split(';').some(x => x.trim() === 'path=/pc-api/v1/' + code + '/')
              && /;\s*secure\b/i.test(value) && /;\s*httponly\b/i.test(value) && /;\s*samesite=(lax|strict)\b/i.test(value);
          });
          resolve({ json, status, cookies, retry: incoming.headers['retry-after'] });
        } catch (e) { fail(e); }
      });
    });
    call.on('error', fail);
    call.end(body);
  });
}

async function route(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const manifest = readMap();
    if (!manifest) return reject(res, 404, 'NOT_FOUND');
    if (req.headers.host !== manifest.origin.host
        || (req.headers.origin && req.headers.origin !== manifest.origin.origin)) return reject(res, 403, 'ACTION_DENIED');
    const raw = req.url.split('?')[0];
    const list = raw === '/pc-api/v1/markets';
    const match = /^\/pc-api\/v1\/([a-z][a-z0-9-]{1,31})(?:\/[A-Za-z0-9_-]+)+$/.exec(raw);
    if (!list && !match || req.url.length > 8192) return reject(res, 404, 'NOT_FOUND');
    if (limits.pair('pc', clientIp(req), 300, 60000, 1800)) return reject(res, 429, 'RATE_LIMITED');
    if (req.headers['x-pc-writer-epoch'] || req.headers['x-pc-writer-grant']
        || req.headers.authorization || req.headers['x-region'] || req.headers['x-guest-key'] ||
        req.headers['x-internal-key'] || req.headers['x-http-method-override']) return reject(res, 403, 'ACTION_DENIED');
    const writing = req.method !== 'GET';
    if (writing && (list || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))) return reject(res, 400, 'INVALID_REQUEST');
    if (list) {
      // 只合并获准公开的本区选项。一侧失败时不把该侧请求改投其他目标。
      const results = await Promise.allSettled(manifest.targets.map(t => forward(t, req, null)));
      const items = [];
      let available = 0;
      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        if (result.status !== 'fulfilled' || result.value.status !== 200) continue;
        const rows = result.value.json.data?.items;
        if (!Array.isArray(rows) || rows.some(row => manifest.routes.get(row.code) !== manifest.targets[i])) continue;
        available++;
        for (const { code, label, country, location_required, features } of rows) {
          items.push({ code, label, country, location_required, features });
        }
      }
      if (!available) return reject(res, 503, 'REGION_UNAVAILABLE');
      return send(res, 200, { data: { items }, meta: { request_id: randomUUID(), market: null } });
    }
    const code = match[1];
    const target = manifest.routes.get(code);
    if (!target) return reject(res, 404, 'MARKET_UNKNOWN');
    let body;
    if (writing) {
      if (req.headers.origin !== manifest.origin.origin || !req.headers['x-csrf-token']) return reject(res, 403, 'CSRF_FAILED');
      const upload = req.method === 'POST' && raw === '/pc-api/v1/' + code + '/attachments'
        && /^multipart\/form-data;\s*boundary=[a-zA-Z0-9._-]{1,70}$/i.test(req.headers['content-type'] || '');
      if (!upload && !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return reject(res, 415, 'INVALID_REQUEST');
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (upload ? 1100 : 256) * 1024) return reject(res, 413, 'INVALID_REQUEST');
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
    }
    const download = !writing && /^\/pc-api\/v1\/[a-z][a-z0-9-]{1,31}\/entitlements\/[a-f0-9-]{36}\/downloads\/[a-f0-9-]{36}$/.test(raw);
    if (download && (manifest.pages?.entitlements !== true || req.headers.range ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))) return reject(res, 403, 'ACTION_DENIED');
    const result = await forward(target, req, code, body, download ? res : null);
    if (result.streamed) return;
    if (result.cookies.length) res.setHeader('Set-Cookie', result.cookies);
    if (/^\d{1,5}$/.test(result.retry)) res.setHeader('Retry-After', result.retry);
    return send(res, result.status, result.json);
  } catch {
    return reject(res, 503, 'REGION_UNAVAILABLE');
  }
}

module.exports = { route, readMap };
