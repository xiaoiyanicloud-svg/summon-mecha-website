/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-leads.js
   线索域路由：看板汇总、CSV 导出、列表筛选/分页、更新、删除。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const store = require('./store');
const config = require('./config');
const { send, logAct, readBody } = require('./admin-shared');

/* 汇总数据 */
function summary() {
  const leads = store.readLeads();
  /* 归档条数要读归档全文（按文件签名缓存，只算一次）。后台是低频页面，
     这里慢一点可以接受；但如果只报热文件，64MB 轮换后看板会显示"线索归零"。 */
  let archived = 0;
  try { archived = store.archivedLeadCount(); } catch (e) { archived = 0; }
  /* 用"本地今天 0 点"做时间窗，和列表的 range=today 完全一致。
     原实现是 toISOString().slice(0,10) —— 拿 UTC 日期串去比，在 UTC+8 每天
     00:00–08:00 这 8 小时里，看板的"今日新增"和列表里筛出的条数对不上。 */
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const dayStart = t0.getTime();
  const dayEnd = dayStart + 86400000;
  return {
    total: leads.length + archived,
    hot: leads.length,
    archived: archived,
    today: leads.filter(function (l) {
      const t = new Date(l.receivedAt || 0).getTime();
      return t >= dayStart && t < dayEnd;
    }).length,
    pending: leads.filter(function (l) { return l.status === 'new' && !l.spam; }).length,
    spam: leads.filter(function (l) { return l.spam; }).length,
    client: leads.filter(function (l) { return l.kind === 'client'; }).length,
    partner: leads.filter(function (l) { return l.kind === 'partner'; }).length,
    hasCustomRules: !!store.readJson('rules.json', null),
    errors24h: (function () {
      try {
        const f = require('path').join(store.DATA_DIR, 'errors.jsonl');
        const t0 = Date.now() - 86400000;
        return require('fs').readFileSync(f, 'utf8').split('\n').filter(function (l) {
          if (!l.trim()) return false;
          try { return new Date(JSON.parse(l).at).getTime() >= t0; } catch (e) { return false; }
        }).length;
      } catch (e) { return 0; }
    })(),
    daily: (function () {
      const out = [];
      for (let i = 6; i >= 0; i--) {
        const d0 = new Date(); d0.setHours(0, 0, 0, 0);
        const start = d0.getTime() - i * 86400000;
        const dt = new Date(start);
        const label = ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2);
        out.push({ d: label, n: leads.filter(function (l) {
          const t = new Date(l.receivedAt || 0).getTime();
          return t >= start && t < start + 86400000;
        }).length });
      }
      return out;
    })(),
  };
}

async function handle(req, res, pathname, ip) {
  if (pathname === '/api/admin/summary' && req.method === 'GET') {
    return send(res, 200, Object.assign(summary(), { uptime: Math.round(process.uptime()) }));
  }

  if (pathname === '/api/admin/leads/export' && req.method === 'GET') {
    /* CSV 导出（Excel 直接打开；前缀 BOM 防中文乱码）。
       导出的是「归档 + 当前文件」的全量：只导热文件的话，64MB 轮换之后
       导出的 CSV 会突然只剩几条，用的人不会知道少了什么。 */
    const leads = store.readAllLeads().reverse();
    const head = ['id', 'receivedAt', 'name', 'email', 'company', 'message', 'kind', 'lang', 'status', 'spam'];
    const rows = leads.map(function (l) {
      return head.map(function (k) {
        let v = l[k] == null ? '' : String(l[k]);
        if (/[",\n]/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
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
    /* 归档要能被看见：只列热文件会让 64MB 之后的线索"像消失了一样"，
       搜索、筛「待跟进」、翻页都只覆盖最近一段。
       但 12×64MB 归档全解析进内存会 OOM，所以设一条明确的降级线：
       归档 ≤4MB 合并列出（每条带 archived 标记）；超过就只列热文件，
       并在响应里显式说明 omit 原因 —— 宁可降级，也不假装完整。
       4MB 不是拍脑袋：实测 4/8/30MB 归档的列表 p50 为 68/113/448ms，
       RSS 峰值 +48/+176/+252MB，30MB 时公开 health 被同步解析堵住 496ms
       （见 DRILL-2026-12-01-archive.md）。内存大的机器可调高。
       阈值可用 ADMIN_ARCHIVE_INLINE_MAX 调整（测试用小值验证降级分支）。 */
    const ARCHIVE_INLINE_MAX = config.ADMIN_ARCHIVE_INLINE_MAX;
    const archInfo = (function () { try { return store.archiveSummary(); } catch (e) { return { files: 0, bytes: 0 }; } })();
    const includeArchived = archInfo.bytes <= ARCHIVE_INLINE_MAX;
    let leads;
    if (includeArchived) {
      const hotIds = new Set(store.readLeads().map(function (l) { return l.id; }));
      leads = store.readAllLeads().map(function (l) {
        /* 归档记录包一层，不污染缓存里的原对象 */
        return hotIds.has(l.id) ? l : Object.assign({}, l, { archived: true });
      });
    } else {
      leads = store.readLeads();
    }
    leads.reverse();                               // 最新在前
    const url = new URL(req.url, 'http://x');
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const filter = url.searchParams.get('filter') || 'all';
    const range = url.searchParams.get('range') || 'all';
    if (range === 'today') {
      /* 用"本地今天 0 点"的 UTC 时间戳过滤，而不是拿本地日期串比 UTC 日期串
         ——凌晨 0-8 点（本地跨天但 UTC 未跨）会把当天线索漏掉。 */
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      leads = leads.filter(function (l) { return new Date(l.receivedAt || 0).getTime() >= d0.getTime(); });
    }
    if (range === '7d') { const t0 = Date.now() - 7*86400000; leads = leads.filter(function(l){ return new Date(l.receivedAt||0).getTime() >= t0; }); }
    if (filter === 'pending') leads = leads.filter(function (l) { return l.status === 'new' && !l.spam; });
    if (filter === 'spam') leads = leads.filter(function (l) { return l.spam; });
    if (filter === 'client' || filter === 'partner') leads = leads.filter(function (l) { return l.kind === filter; });
    if (q) leads = leads.filter(function (l) {
      return [l.name, l.email, l.company, l.message].some(function (v) { return (v || '').toLowerCase().indexOf(q) >= 0; });
    });
    /* T5: 分页 —— 每页 50 条，带总数；避免数据增长后 500 条截断"看不到老线索" */
    const total = leads.length;
    const perPage = 50;
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const pages = Math.max(1, Math.ceil(total / perPage));
    const pageItems = leads.slice((page - 1) * perPage, page * perPage);
    return send(res, 200, {
      leads: pageItems, total: total, page: page, pages: pages,
      archived: (function () { try { return store.archivedLeadCount(); } catch (e) { return 0; } })(),
      archivedIncluded: includeArchived,
      archivedBytes: archInfo.bytes,
      archivedFiles: archInfo.files,
    });
  }

  if (pathname === '/api/admin/leads/update' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    if (!body.id) return send(res, 400, { error: 'id required' });
    const patch = {};
    if (['new', 'contacted', 'won', 'closed'].indexOf(body.status) >= 0) patch.status = body.status;
    if (typeof body.note === 'string') patch.note = body.note.slice(0, 1000);
    let hit = store.readLeads().find(function (l) { return l.id === body.id; });
    if (!hit) {
      /* 归档记录只读：它们是被整体 rename 走的历史文件，就地改会让归档与快照的语义
         变模糊（改的是历史，不是当前台账）。要改就先导出、迁移回热文件。 */
      const inArchive = (function () {
        try { return store.readAllLeads().some(function (l) { return l.id === body.id; }); } catch (e) { return false; }
      })();
      return inArchive
        ? send(res, 409, { error: '该线索已归档，只读；如需修改请先从导出/归档恢复', archived: true })
        : send(res, 404, { error: 'not found' });
    }
    const patch2 = Object.assign({}, patch);
    if (patch.status && patch.status !== hit.status) {
      patch2.history = (hit.history || []).concat([{ at: new Date().toISOString(), from: hit.status || 'new', to: patch.status }]);
    }
    /* 后台改状态曾走 updateLead()：整读 + 整写 15 万条约 300ms、写放大 21MB。
       改成追加一行合并补丁（折叠在 foldText 里），写放大降到 ~300 字节；
       轮换边界由 appendMerge 自己保证「补丁与目标同文件」。 */
    const merged = Object.assign({}, hit, patch2);
    if (!store.appendMerge(body.id, patch2)) return send(res, 500, { error: 'write failed' });
    logAct(ip, 'lead.update', body.id);
    /* 如果这次追加刚好触发轮换，记录已经进 archive：告诉前端，别让 UI 以为它还在热文件里 */
    const stillHot = store.readLeads().some(function (l) { return l.id === body.id; });
    return send(res, 200, { ok: true, lead: merged, archived: !stillHot });
  }

  if (pathname === '/api/admin/leads/delete' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return true;
    if (store.deleteLead(body.id)) return send(res, 200, { ok: true });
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

