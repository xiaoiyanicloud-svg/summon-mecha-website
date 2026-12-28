'use strict';

const { isProject, filterProjects } = require('./project-followup');

// 新表单按来源记录方向，历史记录和未选方向的合作咨询归入通用合作。
const PARTNER_ROLES = Object.freeze({
  hardware: '机器人厂商与设备商',
  tech: '开发者与系统集成商',
  channel: '渠道商与行业顾问',
  venue: '场地方与商业运营方',
  events: '品牌与活动策划团队',
  ops: '交付与运维服务商',
  other: '通用合作',
});

function partnerRole(lead) {
  if (lead.kind !== 'partner') return '';
  const key = String(lead.source || '').match(/^partner:([a-z]+)$/)?.[1];
  return Object.hasOwn(PARTNER_ROLES, key) ? key : 'other';
}

function partnerLabel(lead) {
  return PARTNER_ROLES[partnerRole(lead)] || '';
}

function validFollowUp(value) {
  if (typeof value !== 'string' || value.length > 32 || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/.test(value)) return false;
  const date = value.slice(0, 10);
  return Number.isFinite(Date.parse(value)) && new Date(date).toISOString().slice(0, 10) === date;
}

function active(lead) {
  return !lead.spam && lead.status !== 'won' && lead.status !== 'closed';
}

// 日期控件只保存日历日，按服务端本地日期判断；旧记录带具体时间时保留原精度。
function followUpState(lead, now) {
  const value = lead.nextFollowUpAt;
  if (!active(lead) || !value) return '';
  const dateOnly = /^\d{4}-\d\d-\d\d$/.test(value);
  const due = new Date(dateOnly ? value + 'T00:00:00' : value);
  if (dateOnly && due.toDateString() === now.toDateString()) return 'due';
  if (due < now) return 'overdue';
  return due.toDateString() === now.toDateString() ? 'due' : '';
}

function filterLeads(list, url) {
  const params = url.searchParams;
  const q = (params.get('q') || '').trim().toLowerCase();
  const filter = params.get('filter');
  const range = params.get('range');
  const role = params.get('role');
  const status = params.get('status');
  const now = new Date();
  const start = new Date(now).setHours(0, 0, 0, 0);
  const matches = list.filter(function (l) {
    if (range === 'today' && !(Date.parse(l.receivedAt) >= start)) return false;
    if (range === '7d' && !(Date.parse(l.receivedAt) >= now - 7 * 86400000)) return false;
    if (filter === 'pending' && (l.status !== 'new' || l.spam)) return false;
    if ((filter === 'due' || filter === 'overdue') && followUpState(l, now) !== filter) return false;
    if (filter === 'unassigned' && (!active(l) || String(l.owner || '').trim())) return false;
    if (filter === 'spam' && !l.spam) return false;
    if (filter === 'project' && !isProject(l)) return false;
    if ((filter === 'client' || filter === 'partner') && l.kind !== filter) return false;
    if (role && role !== 'all' && partnerRole(l) !== role) return false;
    if (status && status !== 'all' && l.status !== status) return false;
    return !q || [l.id, l.name, l.email, l.company, l.message, l.owner, l.region, l.submissionId,
      l.note, l.source, partnerLabel(l)].some(v => typeof v === 'string' && v.toLowerCase().includes(q));
  });
  return filterProjects(matches, params);
}

module.exports = { PARTNER_ROLES, partnerLabel, validFollowUp, followUpState, filterLeads };
