'use strict';

const config = require('./config');
const metrics = require('./advisor-metrics');
const observability = require('./observability');
const { FLOW_ORDER, Q_BANK } = require('./advisor/questions');
const { CLOSE_REASONS } = require('./project-followup');

const DAY = 86400000;
const ENTRY_TYPES = ['free', 'card', 'directory', 'catalog'];

function utcDay(value) { return new Date(value).toISOString().slice(0, 10); }

function parseFilters(params, now = Date.now()) {
  const to = params.get('to') || utcDay(now);
  const market = params.get('market') || '';
  const flow = params.get('flow') || '';
  function validDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && utcDay(value) === value;
  }
  if (!validDate(to)) return null;
  const from = params.get('from') || utcDay(Date.parse(to) - 29 * DAY);
  if (!validDate(from) || to < from || to > utcDay(now) ||
      Date.parse(to) - Date.parse(from) > 365 * DAY || !['', 'US', 'global'].includes(market) ||
      (flow && !Object.hasOwn(FLOW_ORDER, flow))) return null;
  return { from, to, market, flow };
}

function inWindow(day, filters) { return day >= filters.from && day <= filters.to; }
function inScope(market, flow, filters) {
  return (!filters.market || filters.market === market) && (!filters.flow || filters.flow === flow);
}
function availableLead(lead) { return lead && lead.kind === 'client' && !lead.spam && !lead.erased; }

function validProject(lead) {
  const p = lead.project, facts = p?.facts;
  return p?.customerConfirmed === true && typeof lead.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email) &&
    [facts?.taskGoal, facts?.city, facts?.rawDate].some(value => typeof value === 'string' && value.trim());
}

function rate(numerator, denominator) {
  return { numerator, denominator, percent: denominator ? Math.round(numerator / denominator * 1000) / 10 : null };
}

function count(map, key) { map.set(key, (map.get(key) || 0) + 1); }
function ranked(map) {
  return [...map].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function summarizeProjects(leads, filters) {
  let total = 0, quotable = 0, quoted = 0, won = 0, winsWithoutQuote = 0, directContacts = 0;
  const responseHours = [], pending = new Map(), closures = new Map();
  for (const lead of leads) {
    if (!availableLead(lead) || !inWindow(String(lead.receivedAt || '').slice(0, 10), filters)) continue;
    const p = lead.project;
    if (!p && lead.recordType !== 'project') {
      directContacts++;
      continue;
    }
    if (!validProject(lead) || !inScope(p.market, p.flow, filters)) continue;
    total++;
    const history = Array.isArray(lead.projectStageHistory) ? lead.projectStageHistory.map(step => step?.to) : [];
    const stage = lead.projectStage;
    const hasQuote = Number.isFinite(Date.parse(lead.firstQuotedAt)) || stage === 'quoted' || history.includes('quoted');
    if (hasQuote || stage === 'quotable' || history.includes('quotable')) quotable++;
    if (hasQuote) quoted++;
    const isWon = stage === 'won' || (stage !== 'lost' && lead.status === 'won');
    if (isWon && hasQuote) won++;
    if (isWon && !hasQuote) winsWithoutQuote++;
    const oldContact = Array.isArray(lead.history) ? lead.history.find(step => step?.to === 'contacted') : null;
    const time = Date.parse(lead.firstFollowUpAt || oldContact?.at) - Date.parse(lead.receivedAt);
    if (Number.isFinite(time) && time >= 0) responseHours.push(time / 3600000);
    if (isWon || stage === 'lost' || lead.status === 'closed') {
      if (!isWon) count(closures, (CLOSE_REASONS.includes(lead.closeReason) && lead.closeReason) || 'unset');
      continue;
    }
    if (stage === 'pending_vendor') count(pending, 'vendor');
    if (!stage || stage === 'needs_info' || stage === 'pending_vendor') {
      for (const key of new Set(Array.isArray(p.pending) ? p.pending : [])) {
        if (Object.hasOwn(Q_BANK, key)) count(pending, key);
      }
    }
  }
  const sorted = responseHours.sort((a, b) => a - b);
  const lower = sorted[Math.floor((sorted.length - 1) / 2)], upper = sorted[Math.floor(sorted.length / 2)];
  return {
    total, directContacts: filters.market || filters.flow ? null : directContacts, winsWithoutQuote,
    quotable: rate(quotable, total), quoted: rate(quoted, total), won: rate(won, quoted),
    firstContact: { samples: sorted.length, medianHours: sorted.length ? Math.round((lower + upper) / 2 * 10) / 10 : null },
    pending: ranked(pending).map(item => ({ ...item, label: item.key === 'vendor' ? '待供方确认' : Q_BANK[item.key].label.zh })),
    closures: ranked(closures),
  };
}

function emptyFunnel() {
  return { started: 0, viewed: 0, confirmed: 0, submitted: 0, viewedThenSubmitted: 0,
    linkedProjects: 0, stoppedAtStart: 0, stoppedAtDraft: 0, stoppedAtConfirm: 0 };
}

function summarizeFunnel(leads, filters) {
  const sessions = new Map(), submitted = [], cardCounts = new Map();
  const usableIds = new Set(leads.filter(lead => availableLead(lead) && lead.project).map(lead => lead.id));
  let impressions = 0;
  for (const row of metrics.entries()) {
    if (row.event === 'impression') {
      if (inWindow(row.day, filters) && inScope(row.market, row.flow, filters)) {
        impressions++;
        count(cardCounts, row.card);
      }
    } else if (row.event === 'submitted') {
      if (usableIds.has(row.project)) submitted.push(row);
    } else {
      if (!sessions.has(row.session)) sessions.set(row.session, { projects: new Set() });
      sessions.get(row.session)[row.event] = row;
    }
  }
  for (const row of submitted) sessions.get(row.session)?.projects.add(row.project);
  const totals = emptyFunnel();
  const byEntry = Object.fromEntries(ENTRY_TYPES.map(entry => [entry, emptyFunnel()]));
  function tally(counts, session) {
    counts.started++;
    if (session.draft) counts.viewed++;
    if (session.confirm) counts.confirmed++;
    if (session.projects.size) {
      counts.submitted++;
      counts.linkedProjects += session.projects.size;
      if (session.draft) counts.viewedThenSubmitted++;
    } else if (session.confirm) counts.stoppedAtConfirm++;
    else if (session.draft) counts.stoppedAtDraft++;
    else counts.stoppedAtStart++;
  }
  for (const session of sessions.values()) {
    const start = session.start;
    if (!start || !inWindow(start.day, filters)) continue;
    const flow = session.draft?.flow || session.confirm?.flow || start.flow;
    if (!inScope(start.market, flow, filters)) continue;
    tally(totals, session);
    tally(byEntry[start.entry], session);
  }
  const oldest = utcDay(Date.now() - (metrics.KEEP_DAYS - 1) * DAY);
  return { ...totals, impressions, since: filters.from > oldest ? filters.from : oldest,
    completion: rate(totals.viewed, totals.started), conversion: rate(totals.viewedThenSubmitted, totals.viewed),
    byEntry, cards: ranked(cardCounts).slice(0, 40) };
}

function report(leads, filters, archivedIncluded) {
  let funnel = null, collectionUnavailable = false;
  try {
    if (config.ADVISOR_METRICS_ENABLED) funnel = summarizeFunnel(leads, filters);
  } catch { collectionUnavailable = true; }
  return {
    filters, archivedIncluded, collectionEnabled: config.ADVISOR_METRICS_ENABLED, collectionUnavailable,
    projects: summarizeProjects(leads, filters), funnel, model: observability.advisorStatus(filters),
  };
}

module.exports = { parseFilters, report };
