/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/traffic.js
   无 Cookie、零第三方、服务端匿名流量聚合统计：
   - PV（浏览量）与近似日活 UV（当日随机盐 + IP + UA 的不可还原哈希去重，不落盘原始 IP）
   - 访问国家（读取 CF-IPCountry / X-Vercel-IP-Country / X-Country-Code）
   - 热门受访页面与外链来源域名
   仅保留最近 30 天汇总数字到 DATA_DIR/traffic.json；零外部依赖。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { clientIp } = require('./net');

const FILE = path.join(config.DATA_DIR, 'traffic.json');
const KEEP_DAYS = 30;
const MAX_UV_SET = 20000;
const MAX_COUNTRIES = 60;
const MAX_PAGES = 30;
const MAX_REFS = 30;
const FLUSH_DELAY_MS = 10000;

const BOT_RE = /bot|spider|crawl|slurp|bingpreview|mediapartners|facebookexternalhit|lighthouse|headless|curl\/|wget\/|python-requests|go-http-client|uptime|monitor/i;

let days = Object.create(null); // dateStr -> { pv, uv, countries, pages, referrers }
let uvDay = '';
let uvSalt = '';
let uvSet = new Set();
let dirty = false;
let flushTimer = null;
let loaded = false;

function todayKey() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function loadOnce() {
  if (loaded) return;
  loaded = true;
  try {
    if (!fs.existsSync(FILE)) return;
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (raw && raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days)) {
      days = Object.assign(Object.create(null), raw.days);
    }
  } catch (e) {
    console.warn('[traffic] 读取 traffic.json 失败，从空统计开始：', e.message);
  }
}

function ensureDay(day) {
  let d = days[day];
  if (!d || typeof d !== 'object') {
    d = { pv: 0, uv: 0, countries: Object.create(null), pages: Object.create(null), referrers: Object.create(null) };
    days[day] = d;
  }
  if (!d.countries || typeof d.countries !== 'object') d.countries = Object.create(null);
  if (!d.pages || typeof d.pages !== 'object') d.pages = Object.create(null);
  if (!d.referrers || typeof d.referrers !== 'object') d.referrers = Object.create(null);
  return d;
}

function incMap(map, key, maxKeys) {
  if (!key) return;
  if (Object.prototype.hasOwnProperty.call(map, key)) {
    map[key] += 1;
  } else if (Object.keys(map).length < maxKeys) {
    map[key] = 1;
  }
}

function normPage(p) {
  const s = String(p || '/').split('?')[0];
  if (s === '/index.html') return '/';
  if (s === '/en/index.html') return '/en/';
  if (s === '/ja/index.html') return '/ja/';
  return s.slice(0, 80);
}

function normCountry(req) {
  const h = (req && req.headers) || {};
  const raw = String(h['cf-ipcountry'] || h['x-vercel-ip-country'] || h['x-country-code'] || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(raw) && raw !== 'XX' && raw !== 'T1') return raw;
  return 'unknown';
}

function normRefHost(req) {
  const h = (req && req.headers) || {};
  const ref = String(h.referer || h.referrer || '').trim();
  if (!ref) return '';
  try {
    const u = new URL(ref);
    const host = (u.hostname || '').toLowerCase();
    const curHost = String(h.host || '').split(':')[0].toLowerCase();
    if (!host || host === curHost) return '';
    return host.slice(0, 80);
  } catch (e) {
    return '';
  }
}

function pruneOldDays() {
  const keys = Object.keys(days).sort();
  if (keys.length <= KEEP_DAYS) return;
  keys.slice(0, keys.length - KEEP_DAYS).forEach(function (k) {
    delete days[k];
  });
}

function flush() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!dirty) return;
  dirty = false;
  try {
    pruneOldDays();
    fs.mkdirSync(config.DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), days: days }), 'utf8');
    fs.renameSync(tmp, FILE);
  } catch (e) {
    dirty = true;
    console.warn('[traffic] 写入 traffic.json 失败：', e.message);
  }
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(flush, FLUSH_DELAY_MS);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

function record(req, pagePath) {
  try {
    if (!req || req.method !== 'GET') return;
    const ua = String((req.headers && req.headers['user-agent']) || '');
    if (BOT_RE.test(ua)) return;

    loadOnce();
    const day = todayKey();
    const entry = ensureDay(day);

    /* 日轮换随机盐：仅用于当天近似 UV 去重，绝不落盘原始 IP 或哈希 */
    if (uvDay !== day) {
      uvDay = day;
      uvSalt = crypto.randomBytes(16).toString('hex');
      uvSet = new Set();
    }

    entry.pv += 1;
    if (uvSet.size < MAX_UV_SET) {
      const ip = clientIp(req) || 'unknown';
      const sig = crypto.createHash('sha256').update(uvSalt + '|' + ip + '|' + ua.slice(0, 120)).digest('hex').slice(0, 16);
      if (!uvSet.has(sig)) {
        uvSet.add(sig);
        entry.uv += 1;
      }
    }

    incMap(entry.countries, normCountry(req), MAX_COUNTRIES);
    incMap(entry.pages, normPage(pagePath), MAX_PAGES);
    const refHost = normRefHost(req);
    if (refHost) incMap(entry.referrers, refHost, MAX_REFS);

    dirty = true;
    scheduleFlush();
  } catch (e) {
    /* 统计失败绝不影响静态页面正常响应 */
  }
}

function topList(map, limit) {
  return Object.keys(map || {})
    .map(function (k) { return { key: k, count: map[k] }; })
    .sort(function (a, b) { return b.count - a.count; })
    .slice(0, limit);
}

function summary(windowDays) {
  loadOnce();
  const win = Math.max(1, Math.min(30, parseInt(windowDays || '7', 10) || 7));
  const now = new Date();
  const pad = function (n) { return String(n).padStart(2, '0'); };
  const dateAt = function (offsetDays) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offsetDays);
    return {
      full: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
      short: pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
    };
  };

  const todayStr = dateAt(0).full;
  const td = days[todayStr] || { pv: 0, uv: 0 };
  const daily = [];
  let pv7 = 0, uv7 = 0, pv30 = 0, uv30 = 0;
  const cMap = Object.create(null);
  const pMap = Object.create(null);
  const rMap = Object.create(null);

  for (let i = 0; i < KEEP_DAYS; i++) {
    const info = dateAt(i);
    const row = days[info.full];
    if (row) {
      pv30 += row.pv || 0;
      uv30 += row.uv || 0;
      if (i < win) {
        pv7 += row.pv || 0;
        uv7 += row.uv || 0;
        Object.keys(row.countries || {}).forEach(function (k) { cMap[k] = (cMap[k] || 0) + row.countries[k]; });
        Object.keys(row.pages || {}).forEach(function (k) { pMap[k] = (pMap[k] || 0) + row.pages[k]; });
        Object.keys(row.referrers || {}).forEach(function (k) { rMap[k] = (rMap[k] || 0) + row.referrers[k]; });
      }
    }
    if (i < win) {
      daily.unshift({ d: info.short, date: info.full, pv: (row && row.pv) || 0, uv: (row && row.uv) || 0 });
    }
  }

  const countries = topList(cMap, 10);
  const hasGeoHeader = countries.some(function (x) { return x.key !== 'unknown'; });

  return {
    windowDays: win,
    today: { date: todayStr, pv: td.pv || 0, uv: td.uv || 0 },
    window: { pv: pv7, uv: uv7 },
    days30: { pv: pv30, uv: uv30 },
    daily: daily,
    countries: countries,
    pages: topList(pMap, 10),
    referrers: topList(rMap, 10),
    hasGeoHeader: hasGeoHeader,
  };
}

function reset() {
  days = Object.create(null);
  uvDay = '';
  uvSalt = '';
  uvSet = new Set();
  dirty = false;
  loaded = true;
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
}

process.once('beforeExit', flush);
process.once('exit', flush);

module.exports = { record, summary, flush, reset };
