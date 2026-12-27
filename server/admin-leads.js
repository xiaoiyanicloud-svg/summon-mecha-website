/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-leads.js
   线索域路由：看板汇总、CSV 导出、列表筛选/分页、更新、删除。
   分析/流量/批量/隐私擦除已拆至 admin-analytics.js。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const store = require('./store');
const config = require('./config');
const { send, logAct, readBody } = require('./admin-shared');

const { STAGES, CLOSE_REASONS, isProject, applyFollowup, filterProjects } = require('./project-followup');

/* 汇总数据 */
function summary() {
  const leads = store.readLeads();
  let archived = 0;
  try { archived = store.archivedLeadCount(); } catch (e) { archived = 0; }
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const dayStart = t0.getTime();
  const dayEnd = dayStart + 86400000;
  const weekStart = dayStart - 6 * 86400000;
  const daily = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(dayStart - i * 86400000);
    daily.push({ d: ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2), n: 0 });
  }
  const nowMs = Date.now();
  let today = 0, pending = 0, overdue = 0, spam = 0, client = 0, partner = 0;
  for (let i = 0; i < leads.length; i++) {
    const l = leads[i];
    const t = new Date(l.receivedAt || 0).getTime();
    if (t >= dayStart && t < dayEnd) today++;
    if (t >= weekStart && t < dayEnd) {
      const idx = Math.floor((t - weekStart) / 86400000);
      if (idx >= 0 && idx < 7) daily[idx].n++;
    }
    if (l.status === 'new' && !l.spam) pending++;
    if (!l.spam && l.status !== 'won' && l.status !== 'closed' && l.nextFollowUpAt) {
      const ft = Date.parse(l.nextFollowUpAt);
      if (Number.isFinite(ft) && ft < nowMs) overdue++;
    }
    if (l.spam) spam++;
    if (l.kind === 'client') client++;
    else if (l.kind === 'partner') partner++;
  }
  return {
    total: leads.length + archived,
    hot: leads.length,
    archived: archived,
    today: today,
    pending: pending,
    overdue: overdue,
    spam: spam,
    client: client,
    partner: partner,
    hasCustomRules: !!store.readJson('rules.json', null),
    errors24h: (function () {
      try {
        const f = require('path').join(store.DATA_DIR, 'errors.jsonl');
        const cutoff = Date.now() - 86400000;
        return require('fs').readFileSync(f, 'utf8').split('\n').filter(function (l) {
          if (!l.trim()) return false;
          try { return new Date(JSON.parse(l).at).getTime() >= cutoff; } catch (e) { return false; }
        }).length;
      } catch (e) { return 0; }
    })(),
    daily: daily,
  };
}

function filterLeads(list, url) {
  let out = list;
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const filter = url.searchParams.get('filter') || 'all';
  const range = url.searchParams.get('range') || 'all';
  if (range === 'today') {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    out = out.filter(function (l) { return new Date(l.receivedAt || 0).getTime() >= d0.getTime(); });
  }
  if (range === '7d') {
    const t0 = Date.now() - 7 * 86400000;
    out = out.filter(function (l) { return new Date(l.receivedAt || 0).getTime() >= t0; });
  }
  if (filter === 'pending') out = out.filter(function (l) { return l.status === 'new' && !l.spam; });
  if (filter === 'overdue') {
    const nowMs = Date.now();
    out = out.filter(function (l) {
      if (l.spam || l.status === 'won' || l.status === 'closed' || !l.nextFollowUpAt) return false;
      const ft = Date.parse(l.nextFollowUpAt);
      return Number.isFinite(ft) && ft < nowMs;
    });
  }
  if (filter === 'spam') out = out.filter(function (l) { return l.spam; });
  if (filter === 'project') out = out.filter(isProject);
  if (filter === 'client' || filter === 'partner') out = out.filter(function (l) { return l.kind === filter; });
  if (q) out = out.filter(function (l) {
    return [l.id, l.name, l.email, l.company, l.message, l.owner, l.region, l.submissionId].some(function (v) {
      return typeof v === 'string' && v.toLowerCase().indexOf(q) >= 0;
    });
  });
  return filterProjects(out, url.searchParams);
}

async function handle(req, res, pathname, ip) {
  if (pathname === '/api/admin/summary' && req.method === 'GET') {
    return send(res, 200, Object.assign(summary(), { uptime: Math.round(process.uptime()) }));
  }

  if (pathname === '/api/admin/leads/export' && req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    const leads = filterLeads(store.readAllLeads().reverse(), url);
    const head = ['id', 'receivedAt', 'name', 'email', 'company', 'message', 'kind', 'lang', 'status', 'projectStage', 'spam', 'note', 'owner', 'region', 'nextFollowUpAt', 'source', 'referrer', 'submissionId', 'dupCount'];
    head.push('projectMarket', 'projectFlow', 'projectOriginal', 'projectFacts', 'projectPending', 'projectSelectedIds');
    head.push('projectStageChangedAt', 'firstFollowUpAt', 'firstQuotedAt', 'closeReason', 'projectStageHistory');
    logAct(ip, 'leads.export', 'rows=' + leads.length);
    const rows = leads.map(function (l) {
      const p = l.project;
      const values = p ? {
        projectMarket: p.market, projectFlow: p.flow, projectOriginal: p.original,
        projectFacts: JSON.stringify(p.facts || {}), projectPending: JSON.stringify(p.pending || []),
        projectSelectedIds: JSON.stringify(p.selectedIds || []),
      } : {};
      values.projectStageHistory = l.projectStageHistory ? JSON.stringify(l.projectStageHistory) : '';
      return head.map(function (k) {
        const cell = values[k] ?? l[k];
        let v = cell == null ? '' : String(cell);
        if (/^[\t\r\n]|^\s*[=+\-@＝＋－＠]/.test(v)) v = "'" + v;
        if (/[",\r\n]/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
        return v;
      }).join(',');
    });
    const csv = '\uFEFF' + head.join(',') + '\n' + rows.join('\n');
    return send(res, 200, csv, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="leads-' + new Date().toISOString().slice(0, 10) + '.csv"',
    });
  }

  if (pathname === '/api/admin/leads' && req.method === 'GET') {
    const archInfo = (function () { try { return store.archiveSummary(); } catch (e) { return { files: 0, bytes: 0 }; } })();
    const includeArchived = archInfo.bytes <= config.ADMIN_ARCHIVE_INLINE_MAX;
    let leads, archivedCount;
    if (includeArchived) {
      const hotLeads = store.readLeads();
      const hotIds = new Set(hotLeads.map(function (l) { return l.id; }));
      const allLeads = store.readAllLeads();
      archivedCount = Math.max(0, allLeads.length - hotLeads.length);
      leads = allLeads.map(function (l) { return hotIds.has(l.id) ? l : Object.assign({}, l, { archived: true }); });
    } else {
      leads = store.readLeads();
      archivedCount = (function () { try { return store.archivedLeadCount(); } catch (e) { return 0; } })();
    }
    leads.reverse();
    const url = new URL(req.url, 'http://x');
    leads = filterLeads(leads, url);
    const total = leads.length;
    const perPage = 50;
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const pages = Math.max(1, Math.ceil(total / perPage));
    return send(res, 200, {
      leads: leads.slice((page - 1) * perPage, page * perPage),
      total: total, page: page, pages: pages,
      archived: archivedCount, archivedIncluded: includeArchived,
      archivedBytes: archInfo.bytes, archivedFiles: archInfo.files,
    });
  }

  if (pathname === '/api/admin/leads/update' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    if (!body.id) return send(res, 400, { error: 'id required' });
    const patch = {};
    if (['new', 'contacted', 'won', 'closed'].indexOf(body.status) >= 0) patch.status = body.status;
    if (body.projectStage !== undefined) {
      const st = String(body.projectStage || '').trim();
      if (!STAGES.includes(st)) return send(res, 400, { error: 'invalid projectStage' });
      patch.projectStage = st;
    }
    if (body.closeReason !== undefined) {
      if (!CLOSE_REASONS.includes(body.closeReason)) return send(res, 400, { error: 'invalid closeReason' });
      patch.closeReason = body.closeReason;
    }
    if (typeof body.note === 'string') patch.note = body.note.slice(0, 1000);
    if (typeof body.owner === 'string') patch.owner = body.owner.trim().slice(0, 60);
    if (typeof body.region === 'string') patch.region = body.region.trim().slice(0, 60);
    if (body.nextFollowUpAt !== undefined) {
      const f = String(body.nextFollowUpAt || '').trim();
      if (!f) patch.nextFollowUpAt = '';
      else if (Number.isFinite(Date.parse(f))) patch.nextFollowUpAt = f.slice(0, 32);
      else return send(res, 400, { error: 'nextFollowUpAt invalid date' });
    }
    if (!Object.keys(patch).length) return send(res, 400, { error: 'no valid fields to update' });
    const hit = store.readLeads().find(function (l) { return l.id === body.id; });
    if (!hit) {
      const inArchive = (function () {
        try { return store.readAllLeads().some(function (l) { return l.id === body.id; }); } catch (e) { return false; }
      })();
      return inArchive
        ? send(res, 409, { error: '该线索已归档，只读；如需修改请先从导出/归档恢复', archived: true })
        : send(res, 404, { error: 'not found' });
    }
    applyFollowup(hit, patch, new Date().toISOString());
    const merged = Object.assign({}, hit, patch);
    if (Object.keys(patch).length && !store.appendMerge(body.id, patch)) return send(res, 500, { error: 'write failed' });
    logAct(ip, 'lead.update', body.id);
    const stillHot = store.readLeads().some(function (l) { return l.id === body.id; });
    return send(res, 200, { ok: true, lead: merged, archived: !stillHot });
  }

  if (pathname === '/api/admin/leads/delete' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    if (!body.id) return send(res, 400, { error: 'id required' });
    if (store.deleteLead(body.id)) {
      logAct(ip, 'lead.delete', body.id);
      return send(res, 200, { ok: true });
    }
    const inArchive = (function () {
      try { return store.readAllLeads().some(function (l) { return l.id === body.id; }); } catch (e) { return false; }
    })();
    return inArchive
      ? send(res, 409, { error: '该线索已归档，不能在后台删除；归档文件请走保留策略/异地备份流程', archived: true })
      : send(res, 404, { error: 'not found' });
  }
  return false;
}

module.exports = { handle };
