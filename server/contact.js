/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/contact.js
   POST /api/contact  线索收集
   校验 → 蜜罐/速度反垃圾 → JSONL 落盘 → 可选 Webhook 通知
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const config = require('./config');
const writer = require('./legacy-writer');
const { readJsonBody, send } = require('./http');
const notifySvc = require('./notify');
const projectSvc = require('./advisor/project');
const advisorMetrics = require('./advisor-metrics');

/* IP 哈希盐：环境变量优先；未配置时在 DATA_DIR 生成一次并持久化，
   不再使用仓库里人人皆知的固定盐。旧线索里的哈希不会被“还原”，
   只是后续哈希换盐，无法再和旧哈希做同一张表关联。 */
function resolveIpSalt() {
  if (config.IP_SALT) return config.IP_SALT;
  const file = path.join(config.DATA_DIR, 'ip-salt');
  try {
    const s = fs.readFileSync(file, 'utf8').trim();
    if (s.length >= 32) return s;
  } catch (e) { /* 首次运行没有文件 */ }
  const s = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(config.DATA_DIR, { recursive: true });
    fs.writeFileSync(file, s, { mode: 0o600 });
  } catch (e) {
    console.error('[contact] 无法持久化 IP_SALT，本次进程使用临时盐：' + e.message);
  }
  return s;
}
const IP_SALT = resolveIpSalt();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* 保守收紧：只做必要收集（合规红线，见 TEAM.md） */
function stripCtrl(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
}
function clean(v, max) {
  return stripCtrl(v).slice(0, max);
}

function hashIp(ip) {
  return crypto.createHash('sha256').update(IP_SALT + ip).digest('hex').slice(0, 16);
}

function appendLead(lead, lease) {
  store.appendLead(lead, lease);
}

/* 通知改为走 server/notify.js（含指数退避重试与失败落盘） */
function notify(lead) {
  notifySvc.sendLead(lead);
}

async function handleContact(body, req) {
  if (typeof body !== 'object' || body === null) return { status: 400, body: { error: 'bad request' } };
  if (['area_ref', 'submission_id', 'pc_origin', 'consent_rev'].some(k => Object.hasOwn(body, k))) {
    return { status: 409, body: { error: 'regional endpoint required' } };
  }

  const name = clean(body.name, 80);
  const email = clean(body.email, 254);
  const company = clean(body.company, 120);
  const rawMessage = stripCtrl(body.message);
  if (rawMessage.length > 2000) return { status: 400, body: { error: 'message too long' } };
  const message = rawMessage;
  const kind = body.kind === 'partner' ? 'partner' : 'client';
  const lang = ['zh', 'en', 'ja'].indexOf(body.lang) >= 0 ? body.lang : 'zh';
  const source = clean(body.source, 120) || 'contact';

  if (!name) return { status: 400, body: { error: 'name required' } };
  if (!EMAIL_RE.test(email)) return { status: 400, body: { error: 'email invalid' } };

  /* 反垃圾：蜜罐字段被填 / 提交过快（<2.5s）→ 假成功，仅落盘标记不通知 */
  const hp = clean(body.website, 200);
  const elapsed = parseInt(body.elapsedMs, 10) || 0;
  const spam = !!hp || (elapsed > 0 && elapsed < 2500);

  /* P1 独立项目询盘：成对校验 + 稳定 submissionId 幂等去重 + 绝不与普通表单或同邮箱其他项目合并 */
  const projCheck = projectSvc.validateProjectPayload(body);
  if (projCheck.isProject) {
    if (projCheck.error) return { status: 400, body: { error: projCheck.error, field: projCheck.field } };
    const fp = projectSvc.projectFingerprint({
      name, email, company, message, lang, project: projCheck.project,
    });
    const existing = store.findLeadBySubmissionId(projCheck.submissionId);
    const lease = writer.inquiry('project');
    if (existing) {
      if (existing.state === 'deleted') {
        return { status: 409, body: { error: 'submission was deleted', code: 'SUBMISSION_DELETED' } };
      }
      if (existing.lead.projectFingerprint === fp) {
        if (!existing.lead.spam && writer.writable(lease, existing.lead)) advisorMetrics.linkProject(req, req.headers['x-sm-advisor-session'], existing.lead.id);
        return { status: 202, body: { ok: true, id: existing.lead.id, projectVersion: 1, replayed: true } };
      }
      return { status: 409, body: { error: 'submissionId reused with different payload', code: 'SUBMISSION_CONFLICT' } };
    }
    if (!lease.open) return writer.refused();
    const products = require('./products');
    const knowledge = require('./advisor/knowledge');
    let catalog = [], catalogVersion = '0';
    try { catalog = products.all(); catalogVersion = products.version(); }
    catch (error) { /* 目录暂不可用，仍允许人工评估项目 */ }
    const snapshot = projectSvc.buildServerSnapshot(projCheck.project, {
      catalog, catalogVersion, knowledge: knowledge.publishedActive(), lang,
    });
    if (snapshot.review) return {
      status: 409,
      body: { error: 'project requires current review', code: 'PROJECT_REVIEW_REQUIRED', review: snapshot },
    };
    const projLead = {
      id: 'LD-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
      receivedAt: new Date().toISOString(),
      recordType: 'project',
      submissionId: projCheck.submissionId,
      projectFingerprint: fp,
      project: projCheck.project,
      projectStage: 'needs_info',
      serverSnapshot: snapshot,
      name, email, company, message, kind: 'client', lang,
      status: 'new',
      source,
      referrer: clean(body.referrer, 200),
      spam,
      ipHash: hashIp(req.socket.remoteAddress || 'unknown'),
      ua: clean(req.headers['user-agent'], 200),
    };
    try { appendLead(projLead, lease); } catch (e) { console.error('[store]', e); return { status: 500, body: { error: 'storage failed' } }; }
    if (!spam) {
      advisorMetrics.linkProject(req, req.headers['x-sm-advisor-session'], projLead.id);
      notify(projLead);
    }
    else console.log('[contact] spam project dropped silently:', projLead.id);
    return { status: 202, body: { ok: true, id: projLead.id, projectVersion: 1, replayed: false } };
  }

  /* B2 安全重复去重：仅同邮箱、同来源、同角色、同语言、同正文且同反垃圾状态才合并，
     排除项目记录；缺来源老记录保守独立建档；合并只增计数与时间，绝不拼接或截断正文。 */
  const emailLc = email.toLowerCase();
  const dup = store.findRecentByEmail(emailLc, 86400000, {
    source, kind, lang, message, spam,
  });
  const lease = writer.inquiry(kind);
  if (!writer.writable(lease, dup)) {
    if (dup?.id) return { status: 202, body: { ok: true, id: dup.id, merged: true, replayed: true } };
    return writer.refused();
  }
  if (dup) {
    const patch = {
      dupCount: (dup.dupCount || 0) + 1,
      lastAt: new Date().toISOString(),
    };
    try {
      /* 返回 false = 这条老记录没有 id（历史数据）→ 不能假装合并成功，
         否则这次提交就静默消失了；落到下面走正常建档。 */
      if (store.appendMerge(dup.id, patch, lease)) return { status: 202, body: { ok: true, id: dup.id, merged: true } };
    } catch (e) {
      console.error('[store] merge', e);
      return { status: 500, body: { error: 'storage failed' } };
    }
  }

  const lead = {
    id: 'LD-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
    receivedAt: new Date().toISOString(),
    name, email, company, message, kind, lang,
    status: 'new',
    source,
    referrer: clean(body.referrer, 200),
    spam,
    ipHash: hashIp(req.socket.remoteAddress || 'unknown'),
    ua: clean(req.headers['user-agent'], 200),
  };

  try { appendLead(lead, lease); } catch (e) { console.error('[store]', e); return { status: 500, body: { error: 'storage failed' } }; }

  if (!spam) notify(lead);
  else console.log('[contact] spam dropped silently:', lead.id);

  /* 统一 202：不给垃圾提交方任何可探测信号 */
  return { status: 202, body: { ok: true, id: lead.id } };
}

handleContact.handleRequest = async function handleContactRequest(req, res) {
  try {
    const parsed = await readJsonBody(req, 16 * 1024, {
      onLimit: function () { send(res, 413, { error: 'payload too large' }, { Connection: 'close' }); },
    });
    if (!parsed.ok) {
      if (parsed.error !== 'PAYLOAD_TOO_LARGE') send(res, 400, { error: 'bad request' });
      return;
    }
    const result = await handleContact(parsed.value, req);
    send(res, result.status, result.body);
  } catch (error) {
    console.error('[contact]', error);
    send(res, 500, { error: 'internal error' });
  }
};

module.exports = handleContact;
