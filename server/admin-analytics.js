/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-analytics.js
   看板分析、无 Cookie 流量统计、线索批量操作与隐私权利擦除路由。
   从 admin-leads.js 拆出以保持域模块体积受控（admin-route-gate）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const store = require('./store');
const config = require('./config');
const { send, logAct, readBody } = require('./admin-shared');
const { applyFollowup } = require('./project-followup');
const advisorReport = require('./advisor-report');

const { partnerLabel, validFollowUp } = require('./lead-filters');

async function handle(req, res, pathname, ip) {
  if (pathname === '/api/admin/traffic' && req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    const days = parseInt(url.searchParams.get('days') || '7', 10) || 7;
    return send(res, 200, require('./traffic').summary(days));
  }

  if (pathname === '/api/admin/advisor/conversion' && req.method === 'GET') {
    const filters = advisorReport.parseFilters(new URL(req.url, 'http://x').searchParams);
    if (!filters) return send(res, 400, { error: '无效的日期、市场或场景筛选' });
    const included = store.archiveSummary().bytes <= config.ADMIN_ARCHIVE_INLINE_MAX;
    const leads = included ? store.readAllLeads() : store.readLeads();
    return send(res, 200, advisorReport.report(leads, filters, included));
  }

  if (pathname === '/api/admin/analytics' && req.method === 'GET') {
    const archInfo = (function () { try { return store.archiveSummary(); } catch (e) { return { files: 0, bytes: 0 }; } })();
    const includeArchived = archInfo.bytes <= config.ADMIN_ARCHIVE_INLINE_MAX;
    const rows = includeArchived ? store.readAllLeads() : store.readLeads();
    const byLang = Object.create(null);
    const byPartnerRole = Object.create(null);
    const byKind = Object.create(null);
    const bySource = Object.create(null);
    const byHost = Object.create(null);
    const byStatus = { new: 0, contacted: 0, won: 0, closed: 0 };
    let validTotal = 0;
    const bump = function (map, key, won) {
      const k = key || 'unknown';
      if (!map[k]) map[k] = { key: k, total: 0, won: 0 };
      map[k].total += 1;
      if (won) map[k].won += 1;
    };
    for (let i = 0; i < rows.length; i++) {
      const l = rows[i];
      if (!l || l.spam) continue;
      validTotal += 1;
      const st = Object.prototype.hasOwnProperty.call(byStatus, l.status) ? l.status : 'new';
      byStatus[st] += 1;
      const won = st === 'won';
      bump(byLang, l.lang || 'zh', won);
      bump(byKind, l.kind || 'client', won);
      if (l.kind === 'partner') bump(byPartnerRole, partnerLabel(l), won);
      bump(bySource, l.source || 'contact', won);
      if (l.referrer) {
        try {
          const h = new URL(l.referrer).hostname;
          if (h) bump(byHost, h, won);
        } catch (e) { /* 非法 referrer 跳过 */ }
      }
    }
    const toList = function (map, limit) {
      return Object.keys(map).map(function (k) {
        const it = map[k];
        return { key: it.key, total: it.total, won: it.won, winRate: it.total ? Math.round((it.won / it.total) * 1000) / 10 : 0 };
      }).sort(function (a, b) { return b.total - a.total; }).slice(0, limit);
    };
    const observability = require('./observability');
    return send(res, 200, {
      total: validTotal,
      archivedIncluded: includeArchived,
      byStatus: byStatus,
      byLang: toList(byLang, 10),
      byKind: toList(byKind, 10),
      byPartnerRole: toList(byPartnerRole, 7),
      bySource: toList(bySource, 12),
      byReferrerHost: toList(byHost, 10),
      ai: observability.aiStatus(),
    });
  }

  if (pathname === '/api/admin/leads/batch' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String).filter(Boolean))] : [];
    if (ids.length > 200) return send(res, 400, { error: '一次最多批量处理 200 条线索' });
    if (!ids.length) return send(res, 400, { error: 'ids required' });
    const action = String(body.action || '');
    const patchBase = {};
    if (action === 'status') {
      if (['new', 'contacted', 'won', 'closed'].indexOf(body.value) < 0) return send(res, 400, { error: 'invalid status' });
      patchBase.status = body.value;
    } else if (action === 'spam') {
      if (typeof body.value !== 'boolean') return send(res, 400, { error: 'invalid spam flag' });
      patchBase.spam = body.value;
    } else if (action === 'followUp') {
      if (!validFollowUp(body.value)) return send(res, 400, { error: '请选择有效的跟进日期' });
      patchBase.nextFollowUpAt = body.value;
    } else if (action === 'owner') {
      if (typeof body.value !== 'string' || !body.value.trim() || body.value.trim().length > 60) return send(res, 400, { error: '请输入负责人，最多 60 字' });
      patchBase.owner = body.value.trim();
    } else {
      return send(res, 400, { error: 'invalid action' });
    }
    const hotMap = new Map(store.readLeads().map(function (l) { return [l.id, l]; }));
    const allowed = require('./legacy-writer').permissions();
    if (ids.some(id => hotMap.has(id) && !allowed(hotMap.get(id)))) {
      return send(res, 409, { error: '批次含已移交的线索，未修改任何记录' });
    }
    let updated = 0, skipped = 0;
    const nowIso = new Date().toISOString();
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const hit = hotMap.get(id);
      if (!hit) { skipped++; continue; }
      const patch = Object.assign({}, patchBase);
      applyFollowup(hit, patch, nowIso);
      if (store.appendMerge(id, patch)) updated++;
      else skipped++;
    }
    logAct(ip, 'leads.batch', JSON.stringify({ action: action, updated: updated, skipped: skipped }));
    return send(res, 200, { ok: true, updated: updated, skipped: skipped });
  }

  /* GDPR / 个人信息权利：按邮箱跨热文件+归档检索，并对热文件执行脱敏擦除 */
  if (pathname === '/api/admin/privacy/lookup' && req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return send(res, 400, { error: 'valid email required' });
    const hotIds = new Set(store.readLeads().map(function (l) { return l.id; }));
    const matches = store.readAllLeads().filter(function (l) {
      return l && typeof l.email === 'string' && l.email.trim().toLowerCase() === email;
    });
    let hot = 0, archived = 0;
    const items = matches.map(function (l) {
      const isArch = !hotIds.has(l.id);
      if (isArch) archived++; else hot++;
      return {
        id: l.id,
        receivedAt: l.receivedAt || '',
        kind: l.kind || '',
        lang: l.lang || '',
        status: l.status || '',
        archived: isArch,
        erased: !!l.erased,
      };
    });
    return send(res, 200, { count: items.length, hot: hot, archived: archived, items: items });
  }

  if (pathname === '/api/admin/privacy/erase' && req.method === 'POST') {
    const body = await readBody(req, res, 4096); if (body === null) return true;
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return send(res, 400, { error: 'valid email required' });
    const hotHits = store.readLeads().filter(function (l) {
      return l && typeof l.email === 'string' && l.email.trim().toLowerCase() === email;
    });
    const allHits = store.readAllLeads().filter(function (l) {
      return l && typeof l.email === 'string' && l.email.trim().toLowerCase() === email;
    });
    const archivedSkipped = Math.max(0, allHits.length - hotHits.length);
    const nowIso = new Date().toISOString();
    let erased = 0;
    for (let i = 0; i < hotHits.length; i++) {
      const ok = store.appendMerge(hotHits[i].id, {
        name: '[ERASED]',
        email: '',
        company: '',
        message: '[ERASED]',
        note: '',
        owner: '',
        region: '',
        referrer: '',
        ua: '',
        ipHash: '',
        erased: true,
        erasedAt: nowIso,
      });
      if (ok) erased++;
    }
    logAct(ip, 'privacy.erase', 'erased=' + erased + ' archivedSkipped=' + archivedSkipped);
    return send(res, 200, { ok: true, erased: erased, archivedSkipped: archivedSkipped });
  }

  return false;
}

module.exports = { handle };
