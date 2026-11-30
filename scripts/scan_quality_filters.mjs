import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

export const BLOCKED_JOB_SOURCE_STRICT_RE = /\b(swooped|ladders|jobgether|virtualvocations|virtual vocations|jobot|cybercoders|robert half|dice|motion recruitment)\b/i;
const BLOCKED_JOB_SOURCE_URL_RE = /\b(swooped|ladders|jobgether|virtualvocations|virtual-vocations|jobot|cybercoders|roberthalf|dice|motionrecruitment)\b/i;
const KNOWN_INTERMEDIARY_COMPANY_RE = /\b(white tiger connections|hophr)\b/i;
const THIRD_PARTY_CLIENT_POSTING_RE = /\b(about our client|our client is|our client,|on behalf of our client|we are representing|retained search|exclusive retained search|search and selection recruitment consultant)\b/i;
const DATED_REQUISITION_RE = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\s+requisition\b/i;

export const SOURCE_PLACEHOLDER_COMPANY_RE = /^(builtin|built in|linkedin|linkedin jobs|wellfound|yc|waas|work at a startup|y combinator|ycombinator|chief of staff network|chief of staff job|chiefofstaffjob|cosnetwork|rock health|rockhealth|health tech nerds|healthtechnerds|hey health tech|jobboardly|partnership leaders|niceboard|revpath|jboard|getro|consider|himalayas|the muse|muse|adzuna|websearch|rss|indeed|glassdoor|google jobs|greenhouse|ashby|lever|workday|workable|smartrecruiters|bamboohr|breezy|comeet|personio|pinpoint|recruitee|rippling|paylocity|avature|job|company|unknown)$/i;

function genericCompanyLabel(company = '') {
  return /^(?:app|apps|job|jobs|career|careers|opening|openings|position|positions|role|roles|the role|about the role|apply|application|job application|hiring|opportunity|opportunities)$/i.test(String(company || '').trim());
}

export function isSourcePlaceholderCompany(value = '') {
  const company = String(value || '').trim();
  return SOURCE_PLACEHOLDER_COMPANY_RE.test(company) || genericCompanyLabel(company);
}

export function isBlockedJobSource(value = {}) {
  if (typeof value === 'string') return BLOCKED_JOB_SOURCE_STRICT_RE.test(value);
  const haystack = [
    value.company,
    value.source,
  ].filter(Boolean).join(' ');
  if (BLOCKED_JOB_SOURCE_STRICT_RE.test(haystack) || KNOWN_INTERMEDIARY_COMPANY_RE.test(String(value.company || ''))) {
    return true;
  }
  const url = String(value.url || '').toLowerCase();
  return BLOCKED_JOB_SOURCE_URL_RE.test(url);
}

export function isIntermediaryPosting(job = {}) {
  const company = String(job.company || '');
  const description = String(job.description || job.snippet || job.jdText || '');
  return KNOWN_INTERMEDIARY_COMPANY_RE.test(company) || THIRD_PARTY_CLIENT_POSTING_RE.test(description);
}

export function hasStaleDatedRequisitionTitle(title = '') {
  const match = DATED_REQUISITION_RE.exec(String(title || ''));
  if (!match) return false;
  const year = Number(match[2]);
  return Number.isFinite(year) && year < new Date().getFullYear();
}

export function isProfileBlockedSource(job = {}, blockedSources = []) {
  const list = Array.isArray(blockedSources)
    ? blockedSources.map(item => String(item || '').trim().toLowerCase()).filter(Boolean)
    : [];
  if (!list.length) return false;
  if (typeof job === 'string') {
    const raw = job.trim().toLowerCase();
    if (!raw) return false;
    const compact = raw.replace(/-api$/i, '').replace(/[^a-z0-9.]+/g, ' ').trim();
    return list.some(term => {
      const cleanTerm = term.replace(/[^a-z0-9.]+/g, ' ').trim();
      return Boolean(cleanTerm) && (raw === term || compact === cleanTerm || raw.includes(term));
    });
  }
  const sourceFields = [
    job.source,
    job.sourceLabel,
    job.provider,
    job.url,
    job.linkedInUrl,
    job.externalUrl,
    job.applyHref,
  ].map(item => String(item || '').trim().toLowerCase()).filter(Boolean);
  for (const field of sourceFields) {
    const compactField = field.replace(/-api$/i, '').replace(/[^a-z0-9.]+/g, ' ').trim();
    for (const term of list) {
      const cleanTerm = term.replace(/[^a-z0-9.]+/g, ' ').trim();
      if (!cleanTerm) continue;
      if (field === term || compactField === cleanTerm || field.includes(term)) return true;
    }
  }
  return false;
}

export function isSearchResultNoise(job = {}) {
  const title = String(job.title || '').toLowerCase();
  const url = String(job.url || '').toLowerCase();
  if (/linkedin\.com\/jobs\/search|indeed\.com\/q-|glassdoor\.com\/salaries|glassdoor\.com\/career|ziprecruiter\.com\/jobs-search|simplyhired\.com\/search/.test(url)) return true;
  if (/\b\d{2,}[,+]?\s+(director|chief|partnership|alliances|operations|revops).+\bjobs\b/.test(title)) return true;
  if (/\b(jobs in|jobs, employment|job search|salaries|salary|ultimate guide|what is a|hiring now)\b/.test(title)) return true;
  return false;
}

export function isQuickReject(job = {}, configuredPhrases = []) {
  const haystack = [job.title, job.company, job.location, job.url, job.source]
    .map(value => String(value || '').toLowerCase())
    .join('\n');
  return configuredPhrases
    .map(value => String(value || '').trim().toLowerCase())
    .filter(value => value.length >= 3)
    .some(value => haystack.includes(value));
}

export function localEvaluationDecision({ hardMatches = [], manualMatches = [], total = 0, floor = 75 } = {}) {
  if (hardMatches.length) return 'passed';
  if (manualMatches.length) return 'manual_review';
  return Number(total) < Number(floor) ? 'passed' : 'shortlisted';
}

export function readProfileHardRejectPhrases(profileRoot = '', candidateFirst = 'Candidate') {
  if (!profileRoot) return [];
  const candidates = [
    resolve(profileRoot, 'Candidate Search Profile.json'),
    resolve(profileRoot, `Candidate Search Profile - ${candidateFirst}.json`),
  ];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    try {
      const profile = JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
      const filters = profile?.scoring?.hardFilters || profile?.dealbreakers || {};
      return [
        ...(Array.isArray(filters.excludeKeywords) ? filters.excludeKeywords : []),
        ...(Array.isArray(filters.automaticRejections) ? filters.automaticRejections : []),
      ].map(value => String(value || '').trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
  return [];
}
