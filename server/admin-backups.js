/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-backups.js
   备份快照查询与手动触发路由（从 admin-data.js 拆出）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const store = require('./store');
const config = require('./config');
const { send, logAct } = require('./admin-shared');

async function handle(req, res, pathname, ip) {
  if (pathname === '/api/admin/backups' && req.method === 'GET') {
    const baseDir = path.join(store.DATA_DIR, 'backup');
    let backups = [];
    try {
      if (fs.existsSync(baseDir)) {
        backups = fs.readdirSync(baseDir, { withFileTypes: true })
          .filter(function (e) { return e.isDirectory() && /^(snap|pre-restore)-/.test(e.name); })
          .map(function (e) {
            const full = path.join(baseDir, e.name);
            let files = 0, bytes = 0, at = '';
            try {
              const st = fs.statSync(full);
              at = st.mtime.toISOString();
              fs.readdirSync(full).forEach(function (f) {
                try {
                  const fst = fs.statSync(path.join(full, f));
                  if (fst.isFile()) { files++; bytes += fst.size; }
                } catch (e2) { /* noop */ }
              });
            } catch (e1) { /* noop */ }
            return { name: e.name, at: at, files: files, bytes: bytes };
          })
          .sort(function (a, b) { return b.name.localeCompare(a.name); })
          .slice(0, 40);
      }
    } catch (e) { return send(res, 500, { error: 'backup list failed' }); }
    return send(res, 200, {
      running: typeof store.isSnapshotRunning === 'function' ? store.isSnapshotRunning() : false,
      offsiteConfigured: !!config.OFFSITE_DIR,
      backups: backups,
    });
  }

  if (pathname === '/api/admin/backups/run' && req.method === 'POST') {
    try {
      const r = await store.snapshotData();
      if (r && r.skipped) {
        if (r.reason === 'busy') return send(res, 409, { error: '快照进行中，请稍后再试' });
        const relSkip = r.dir ? path.relative(store.DATA_DIR, r.dir).replace(/\\/g, '/') : '';
        return send(res, 200, { ok: true, skipped: true, files: 0, dir: relSkip, message: '本分钟内已有最新快照' });
      }
      const rel = r && r.dir ? path.relative(store.DATA_DIR, r.dir).replace(/\\/g, '/') : '';
      logAct(ip, 'backup.run', 'files=' + ((r && r.files) || 0) + ' dir=' + rel);
      return send(res, 200, { ok: true, files: (r && r.files) || 0, dir: rel });
    } catch (e) {
      console.error('[admin] backup.run failed:', e.message);
      return send(res, 500, { error: 'backup failed' });
    }
  }

  return false;
}

module.exports = { handle };
