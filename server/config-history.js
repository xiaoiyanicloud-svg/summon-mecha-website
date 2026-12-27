/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/config-history.js
   场景方案（solutions.json）与推荐规则（rules.json）的历史版本快照与回滚。
   最多保留 10 份/类；文件名严格校验防止路径穿越；零外部依赖。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');

const KINDS = new Set(['solutions', 'rules', 'advisor-knowledge']);
const NAME_RE = /^\d{8}-\d{6}-\d{3}\.json$/;
const KEEP = 10;

function dirOf(kind) {
  if (!KINDS.has(kind)) throw new Error('unsupported history kind: ' + kind);
  return path.join(store.DATA_DIR, 'history', kind);
}

function stampName() {
  const d = new Date();
  const p = function (n, w) { return String(n).padStart(w || 2, '0'); };
  return p(d.getUTCFullYear(), 4) + p(d.getUTCMonth() + 1) + p(d.getUTCDate())
    + '-' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds())
    + '-' + p(d.getUTCMilliseconds(), 3) + '.json';
}

function snapshot(kind, data) {
  if (!KINDS.has(kind) || data === null || data === undefined) return null;
  if (Array.isArray(data) ? !data.length : (typeof data !== 'object' || !Object.keys(data).length)) return null;
  try {
    const dir = dirOf(kind);
    fs.mkdirSync(dir, { recursive: true });
    let name = stampName();
    let file = path.join(dir, name);
    /* 同一毫秒连续保存时避让文件名，防止互相覆盖 */
    let seq = 0;
    while (fs.existsSync(file) && seq < 5) {
      seq += 1;
      const ms = String((new Date().getUTCMilliseconds() + seq) % 1000).padStart(3, '0');
      name = name.slice(0, 16) + ms + '.json';
      file = path.join(dir, name);
    }
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ savedAt: new Date().toISOString(), kind: kind, data: data }, null, 2), 'utf8');
    fs.renameSync(tmp, file);
    /* 只保留最新 KEEP 份 */
    const files = fs.readdirSync(dir).filter(function (f) { return NAME_RE.test(f); }).sort().reverse();
    files.slice(KEEP).forEach(function (f) {
      try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* noop */ }
    });
    return name;
  } catch (e) {
    console.warn('[config-history] 快照跳过 (' + kind + '): ' + e.message);
    return null;
  }
}

function list(kind) {
  try {
    const dir = dirOf(kind);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter(function (f) { return NAME_RE.test(f); })
      .sort()
      .reverse()
      .map(function (f) {
        const full = path.join(dir, f);
        try {
          const st = fs.statSync(full);
          const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
          return {
            name: f,
            savedAt: parsed.savedAt || st.mtime.toISOString(),
            count: Array.isArray(parsed.data) ? parsed.data.length : Object.keys(parsed.data || {}).length,
            bytes: st.size,
          };
        } catch (e) { return null; }
      })
      .filter(Boolean);
  } catch (e) {
    return [];
  }
}

function read(kind, name) {
  if (!KINDS.has(kind)) throw Object.assign(new Error('invalid kind'), { code: 'BAD_KIND' });
  if (!NAME_RE.test(String(name || ''))) throw Object.assign(new Error('历史文件名无效'), { code: 'BAD_NAME' });
  const file = path.join(dirOf(kind), name);
  if (!fs.existsSync(file)) throw Object.assign(new Error('历史版本不存在'), { code: 'NOT_FOUND' });
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!parsed || parsed.data === null || parsed.data === undefined || typeof parsed.data !== 'object') {
    throw Object.assign(new Error('历史版本内容损坏'), { code: 'BAD_DATA' });
  }
  return parsed.data;
}

module.exports = { snapshot, list, read };
