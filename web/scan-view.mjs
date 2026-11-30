import { isProfileBlockedSource, isSourcePlaceholderCompany } from '../scripts/scan_quality_filters.mjs';

const ROLE_SECTIONS = new Map([
  ['ranked shortlist', 'shortlist'],
  ['needs decision', 'needsDecision'],
  ['needs decision scoring unavailable', 'needsDecision'],
  ['needs verification', 'needsVerification'],
  ['duplicate existing role', 'duplicateExisting'],
  ['rubric recommended pass', 'recommendedPass'],
  ['below threshold', 'belowThreshold'],
  ['not shortlisted', 'belowThreshold'],
]);

const TRACKED_DECISIONS = /^(submitted|applied|screen[_ -]?scheduled|interview|interviewing|offer|accepted|withdrew|withdrawn|lost|rejected|watchlist|needs[_ -]status[_ -]confirmation|duplicate)$/i;
const USER_PASS_DECISIONS = /^(pass|passed|skip|skipped|dismiss|dismissed|remove|removed)$/i;
const SHORTLIST_DECISIONS = /^(shortlist|shortlisted|restore|restored)$/i;
const TRACKING_PARAMS = new Set([
  'gh_src', 'source', 'src', 'ref', 'ref_src', 'referrer', 'trk', 'trackingid',
  'li_fat_id', 'fbclid', 'gclid', 'mc_cid', 'mc_eid',
]);
const ROLE_STOP_WORDS = new Set([
  'a', 'an', 'and', 'at', 'for', 'in', 'of', 'on', 'the', 'to', 'with', 'role', 'program',
  'position', 'opening', 'job', 'details', 'remote', 'hybrid', 'full', 'time', 'director',
  'senior', 'sr', 'associate', 'principal', 'lead', 'head', 'manager', 'management', 'vp',
  'vice', 'president',
]);

function clean(value = '') {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function key(value = '') {
  return clean(value).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizedUrl(value = '') {
  try {
    const parsed = new URL(String(value || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    const host = parsed.hostname.toLowerCase();
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      const currentJobId = parsed.searchParams.get('currentJobId');
      const jobId = /^\d+$/.test(currentJobId || '') ? currentJobId : parsed.pathname.match(/\/jobs\/view\/(\d+)(?:\/|$)/i)?.[1];
      if (jobId) return 'https://www.linkedin.com/jobs/view/' + jobId;
    }
    parsed.hash = '';
    for (const name of [...parsed.searchParams.keys()]) {
      const lower = name.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) parsed.searchParams.delete(name);
    }
    parsed.searchParams.sort();
    return (parsed.origin + parsed.pathname.replace(/\/+$/, '') + parsed.search).toLowerCase();
  } catch {
    return '';
  }
}

function splitTitle(value = '') {
  const title = clean(value);
  const divider = title.lastIndexOf(' - ');
  if (divider < 1) return { company: '', role: title };
  return { role: title.slice(0, divider).trim(), company: title.slice(divider + 3).trim() };
}

function companyKey(value = '') {
  let company = key(String(value || '').replace(/\s*\([^)]*\)\s*/g, ' '));
  const legalSuffix = /(?:^| )(incorporated|inc|llc|ltd|limited|corp|corporation|co|company|plc)$/;
  while (legalSuffix.test(company)) company = company.replace(legalSuffix, '');
  company = company.replace(/^([a-z0-9]{4,})hr$/, '$1').replace(/^(.{4,}) hr$/, '$1');
  const withoutAi = company.replace(/ ai$/, '');
  if (withoutAi.length >= 5) company = withoutAi;
  if (!company || /^(view|workable)$/.test(company) || isSourcePlaceholderCompany(company)) return '';
  return company;
}

function atsCompanyKey(url) {
  if (!url) return '';
  const { hostname, pathname } = new URL(url);
  const parts = pathname.split('/').filter(Boolean);
  if (hostname === 'jobs.workable.com' && parts[0] === 'view') {
    return companyKey(parts[2]?.match(/-at-(.+)$/)?.[1]);
  }
  if (hostname === 'apply.workable.com' && parts[1] === 'j') return companyKey(parts[0]);
  if (['jobs.lever.co', 'jobs.ashbyhq.com'].includes(hostname) && parts.length > 1) {
    return companyKey(parts[0]);
  }
  if (['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(hostname) && parts[1] === 'jobs') {
    return companyKey(parts[0]);
  }
  return '';
}

function roleIdentity(item = {}) {
  const parsed = splitTitle(item.title);
  const url = normalizedUrl(item.url);
  const company = item.company || parsed.company;
  const explicitCompany = companyKey(company);
  const employer = explicitCompany || atsCompanyKey(url);
  const rawRole = clean(item.role || parsed.role);
  const fullRole = rawRole.replace(/^(?:job details?|job description)\s*:?\s*/i, '');
  const baseRole = key(fullRole.replace(/(?:\s+\([^)]*\))+$/, ''));
  const tokens = baseRole.split(' ').filter(word => word && !ROLE_STOP_WORDS.has(word));
  const signature = tokens.length >= 2 ? tokens.join(' ') : '';
  const rank = baseRole.match(/\b(vp|vice president|head|director|manager|principal|lead)\b/)?.[1]?.replace('vice president', 'vp');
  const roleKeys = new Set([key(fullRole), baseRole, signature].filter(Boolean));
  const urlAliases = [item.url, url].map(key).filter(Boolean);
  const companyNames = employer ? [...new Set([explicitCompany && key(company), employer].filter(Boolean))] : [];
  const roleAliases = companyNames.flatMap(name => [...new Set([key(rawRole), ...roleKeys].filter(Boolean))]
    .flatMap(role => [role + ' ' + name, name + ' ' + role]));
  const aliases = new Set(Array.isArray(item.aliases)
    ? item.aliases.flatMap(alias => [key(alias), key(normalizedUrl(alias))]).filter(Boolean)
    : []);
  return { url, employer, roleKeys, rank, urlAliases, roleAliases, aliases };
}

function parseScore(value = '') {
  const match = String(value).match(/(\d{1,3})\s*\/\s*100(?:\s*\((.*?)\))?/i);
  if (!match) return { score: null, scoreBreakdown: '' };
  return { score: Number(match[1]), scoreBreakdown: clean(match[2] || '') };
}

function roleFromBlock(heading, lines, bucket, reportFile) {
  const record = {
    title: clean(heading),
    ...splitTitle(heading),
    score: null,
    scoreBreakdown: '',
    verification: '',
    source: '',
    location: '',
    comp: '',
    url: '',
    riskFlags: [],
    learningEvidence: '',
    recommendation: '',
    action: '',
    bucket,
    reportFile,
  };
  for (const line of lines) {
    const field = line.match(/^-\s+\*\*(.+?):\*\*\s*(.*)$/);
    if (!field) continue;
    const name = key(field[1]);
    const value = clean(field[2]);
    if (name === 'verification') record.verification = value;
    else if (name === 'source') record.source = value;
    else if (name === 'location') record.location = value;
    else if (name === 'posted comp' || name === 'compensation') record.comp = value;
    else if (name === 'link') record.url = value.match(/https?:\/\/\S+/)?.[0]?.replace(/[)>.,;]+$/, '') || value;
    else if (name === 'score') Object.assign(record, parseScore(value));
    else if (name === 'risk flags') record.riskFlags = value.split(',').map(clean).filter(Boolean);
    else if (name === 'learning evidence') record.learningEvidence = value;
    else if (name === 'recommended action' || name === 'recommendation') record.recommendation = value;
  }
  record.action = record.recommendation || (record.score == null ? 'Verify the full JD before deciding.' : 'Review this role against the candidate profile.');
  return record;
}

export function parseScanReport(markdown = '', reportFile = '') {
  const text = String(markdown || '').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const buckets = {
    shortlist: [],
    needsDecision: [],
    needsVerification: [],
    duplicateExisting: [],
    recommendedPass: [],
    belowThreshold: [],
  };
  const trackerDedupe = [];
  let section = '';
  let current = null;
  const flush = () => {
    if (!current || !ROLE_SECTIONS.has(section)) return;
    const bucket = ROLE_SECTIONS.get(section);
    buckets[bucket].push(roleFromBlock(current.heading, current.lines, bucket, reportFile));
    current = null;
  };
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+?)\s*$/);
    if (h2) {
      flush();
      section = key(h2[1]);
      continue;
    }
    const h3 = line.match(/^###\s+(.+?)\s*$/);
    if (h3) {
      flush();
      if (ROLE_SECTIONS.has(section)) current = { heading: h3[1], lines: [] };
      continue;
    }
    if (section === 'tracker dedupe snapshot') {
      const tracked = line.match(/^-\s+(.+?)(?:\s+\(([^)]+)\))?\s*$/);
      if (tracked) {
        const title = clean(tracked[1]);
        const divider = title.indexOf(' - ');
        const company = divider < 0 ? '' : title.slice(0, divider);
        const role = divider < 0 ? title : title.slice(divider + 3);
        trackerDedupe.push({ title, company, role, status: clean(tracked[2] || 'tracked') });
      }
    }
    if (current) current.lines.push(line);
  }
  flush();
  const reviewed = (text.match(/^###\s+/gm) || []).length;
  return { buckets, trackerDedupe, reviewed };
}

function decisionMatchesRole(decision, role) {
  if (decision.url && decision.url === role.url) return true;
  if (role.urlAliases.some(alias => decision.aliases.has(alias))
    || decision.urlAliases.some(alias => role.aliases.has(alias))) return true;
  if (decision.rank && role.rank && decision.rank !== role.rank) return false;
  if (decision.employer && decision.employer === role.employer
    && [...decision.roleKeys].some(roleKey => role.roleKeys.has(roleKey))) return true;
  return role.roleAliases.some(alias => decision.aliases.has(alias))
    || decision.roleAliases.some(alias => role.aliases.has(alias));
}

function dedupe(roles, savedIdentities) {
  const seen = [];
  return roles.filter(role => {
    const identity = savedIdentities.get(role) || roleIdentity(role);
    if (seen.some(existing => decisionMatchesRole(existing, identity))) return false;
    seen.push(identity);
    return true;
  });
}

function decisionPriority(state) {
  if (TRACKED_DECISIONS.test(state)) return 3;
  if (USER_PASS_DECISIONS.test(state)) return 2;
  if (SHORTLIST_DECISIONS.test(state)) return 1;
  return 0;
}

function roleFromDecision(decision = {}, bucket = 'shortlist') {
  const parsed = splitTitle(decision.title || '');
  const company = clean(decision.company || parsed.company);
  const role = clean(decision.role || parsed.role);
  return {
    title: clean(decision.title || [role, company].filter(Boolean).join(' - ')),
    company,
    role,
    score: decision.score != null && Number.isFinite(Number(decision.score)) ? Number(decision.score) : null,
    scoreBreakdown: '',
    verification: 'Restored from saved decision',
    source: clean(decision.source),
    location: clean(decision.location),
    comp: clean(decision.comp || decision.compensation),
    url: clean(decision.url),
    riskFlags: [],
    learningEvidence: '',
    recommendation: clean(decision.reason),
    action: clean(decision.reason || 'Saved scan decision.'),
    bucket,
    reportFile: clean(decision.reportFile),
  };
}

export function buildScanView({ markdown = '', reportFile = '', reportDate = '', updatedAt = '', decisions = [], shortlistFloor = 75, excludedSources = [] } = {}) {
  const parsed = parseScanReport(markdown, reportFile);
  const reportRoles = Object.values(parsed.buckets)
    .flat()
    .filter(role => !isProfileBlockedSource(role, excludedSources))
    .map(role => ({ role, identity: roleIdentity(role) }));
  const orderedDecisions = decisions
    .filter(decision => !isProfileBlockedSource(decision, excludedSources))
    .map(decision => {
      const state = clean(decision.decision).toLowerCase();
      return { decision, state, identity: roleIdentity(decision), priority: decisionPriority(state) };
    }).filter(item => item.priority > 0).sort((a, b) => b.priority - a.priority);
  const suppressions = orderedDecisions.filter(item => item.priority > 1);
  const output = {
    shortlist: [],
    needsDecision: [],
    needsVerification: [],
    recommendedPass: [],
    belowThreshold: [],
    userPassed: [],
    duplicateExisting: parsed.trackerDedupe.map(item => ({
      ...roleFromDecision({ ...item, reason: item.status }, 'duplicateExisting'),
      status: item.status,
    })),
  };
  for (const { role, identity } of reportRoles) {
    const { decision, state } = orderedDecisions.find(item => decisionMatchesRole(item.identity, identity)) || {};
    if (decision && TRACKED_DECISIONS.test(state)) {
      output.duplicateExisting.push({ ...role, bucket: 'duplicateExisting', status: state, action: decision.reason || `Already tracked as ${state}.` });
    } else if (decision && USER_PASS_DECISIONS.test(state)) {
      output.userPassed.push({ ...role, bucket: 'userPassed', action: decision.reason || 'User passed this role.' });
    } else if (decision && role.bucket !== 'duplicateExisting') {
      const saved = roleFromDecision(decision, 'shortlist');
      output.shortlist.push({
        ...role,
        bucket: 'shortlist',
        score: saved.score ?? role.score,
        url: saved.url || role.url,
        source: saved.source || role.source,
        location: saved.location || role.location,
        comp: saved.comp || role.comp,
        action: saved.recommendation || role.action,
      });
    } else {
      output[role.bucket].push(role);
    }
  }
  const savedIdentities = new Map();
  for (const { decision, identity, priority } of orderedDecisions) {
    if (priority !== 1 || !(Number(decision.score) >= Number(shortlistFloor))) continue;
    if (reportRoles.some(item => decisionMatchesRole(identity, item.identity))) continue;
    if (suppressions.some(item => decisionMatchesRole(item.identity, identity))) continue;
    const role = roleFromDecision(decision);
    savedIdentities.set(role, identity);
    output.shortlist.push(role);
  }
  for (const name of Object.keys(output)) output[name] = dedupe(output[name], savedIdentities);
  return {
    reportFile,
    reportDate,
    updatedAt,
    shortlistFloor,
    reviewed: parsed.reviewed,
    counts: Object.fromEntries(Object.entries(output).map(([name, roles]) => [name, roles.length])),
    buckets: output,
  };
}
