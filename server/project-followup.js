'use strict';

const STAGES = ['', 'needs_info', 'pending_vendor', 'quotable', 'quoted', 'won', 'lost'];
const CLOSE_REASONS = ['', 'budget', 'timing', 'coverage', 'scope', 'no_response', 'alternative', 'other'];

function isProject(lead) {
  return !!(lead.project || lead.recordType === 'project');
}

function applyFollowup(lead, patch, at) {
  const statusChanged = !!patch.status && patch.status !== lead.status;
  if (statusChanged) {
    patch.history = (lead.history || []).concat([{ at, from: lead.status || 'new', to: patch.status }]);
  }
  if (!isProject(lead)) {
    delete patch.projectStage;
    delete patch.closeReason;
    return;
  }

  const before = lead.projectStage || '';
  const stage = patch.projectStage ?? before;
  const status = patch.status ?? lead.status;
  const closed = stage === 'lost' || stage === 'won' || status === 'closed';
  if (!closed) {
    if (lead.closeReason) patch.closeReason = '';
    else delete patch.closeReason;
  }

  if (stage !== before) {
    const entry = { at, from: before, to: stage };
    const reason = patch.closeReason ?? lead.closeReason;
    if (closed && reason) entry.closeReason = reason;
    patch.projectStageChangedAt = at;
    patch.projectStageHistory = (lead.projectStageHistory || []).concat([entry]);
    if (stage === 'quoted' && !lead.firstQuotedAt) patch.firstQuotedAt = at;
  }
  if (!lead.firstFollowUpAt) {
    const previous = (lead.history || []).find((h) => h.to === 'contacted' && h.at);
    if (previous) patch.firstFollowUpAt = previous.at;
    else if (statusChanged && status === 'contacted') patch.firstFollowUpAt = at;
  }
}

function filterProjects(leads, params) {
  const normalize = value => String(value ?? '').trim().toLowerCase();
  const [region, flow, ownership, stage, blocker, assignment] =
    ['projectRegion', 'projectFlow', 'projectOwnership', 'projectStage', 'projectBlocker', 'projectAssignment']
      .map(key => normalize(params.get(key)));
  if (!(region || flow || ownership || stage || blocker || assignment)) return leads;
  return leads.filter(lead => {
    if (!isProject(lead)) return false;
    const project = lead.project || {};
    const facts = project.facts || {};
    const locations = [lead.region, project.market, facts.state, facts.city, facts.country];
    return (!region || locations.some(value => normalize(value).includes(region))) &&
      (!flow || flow === project.flow) &&
      (!ownership || ownership === (facts.ownership || 'unknown')) &&
      (!stage || stage === (lead.projectStage || 'unset')) &&
      (!blocker || (Array.isArray(project.pending) && project.pending.some(value => normalize(value) === blocker))) &&
      (!assignment || assignment === (normalize(lead.owner) ? 'assigned' : 'unassigned'));
  });
}

module.exports = { STAGES, CLOSE_REASONS, isProject, applyFollowup, filterProjects };
