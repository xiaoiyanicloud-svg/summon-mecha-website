/* 热线索查找。由存储门面提供折叠后的列表与文件路径，避免反向依赖。 */
'use strict';

const fs = require('fs');

function createLeadLookup(leadsList, leadsFile) {
  /* 24 小时内同邮箱的最近一条；传入 match 时仅匹配安全重复并排除项目记录。 */
  function findRecentByEmail(emailLc, withinMs, match) {
    const list = leadsList();
    const now = Date.now();
    for (let i = list.length - 1; i >= 0; i--) {
      const l = list[i], t = Date.parse(l && l.receivedAt);
      if (Number.isFinite(t) && now - t >= withinMs) break;
      if (!l || typeof l.email !== 'string' || l.email.toLowerCase() !== emailLc) continue;
      if (!match) { if (!l.spam) return l; continue; }
      if (l.recordType !== 'project' && !l.project && !l.submissionId &&
          Boolean(l.spam) === Boolean(match.spam) && typeof l.source === 'string' && l.source &&
          l.source === match.source && (l.kind === 'partner' ? 'partner' : 'client') === match.kind &&
          l.lang === match.lang && (l.message || '') === match.message) return l;
    }
    return null;
  }

  function findLeadBySubmissionId(submissionId) {
    if (!submissionId || typeof submissionId !== 'string') return null;
    const list = leadsList();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].submissionId === submissionId) {
        return { state: 'active', lead: list[i] };
      }
    }
    /* 检查热文件里的墓碑记录，避免已删项目被客户端重试复活 */
    try {
      const raw = fs.readFileSync(leadsFile, 'utf8');
      const lines = raw.split('\n');
      const deleted = new Set();
      let matchedId = '';
      for (let i = 0; i < lines.length; i++) {
        const s = lines[i].trim();
        if (!s) continue;
        let o;
        try { o = JSON.parse(s); } catch (e) { continue; }
        if (o && o._op === 'delete' && typeof o.id === 'string') deleted.add(o.id);
        else if (o && o.submissionId === submissionId && typeof o.id === 'string') matchedId = o.id;
      }
      if (matchedId && deleted.has(matchedId)) return { state: 'deleted', id: matchedId };
    } catch (e) { /* 文件不存在 */ }
    return null;
  }

  return { findRecentByEmail, findLeadBySubmissionId };
}

module.exports = { createLeadLookup };
