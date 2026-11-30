// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */
import { salaryFromText, stripTags } from './_compensation.mjs';
import { asList, matchesAnyTerm } from './_filters.mjs';

// Ashby provider — hits the public posting-api endpoint.
// Auto-detects from careers_url pattern `https://jobs.ashbyhq.com/<slug>`.

function resolveApiUrl(entry) {
  const url = String(entry.careers_url || '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.hostname.toLowerCase() !== 'jobs.ashbyhq.com') return null;
  const slug = parsed.pathname.split('/').filter(Boolean)[0];
  if (!slug) return null;
  return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(decodeURIComponent(slug))}?includeCompensation=true`;
}

function includeTerms(entry) {
  return asList(entry.ashby_include_terms || entry.include_terms);
}

function excludeTerms(entry) {
  return asList(entry.ashby_exclude_terms || entry.exclude_terms);
}

function matchesIncludeTerms(title, terms) {
  if (!terms.length) return true;
  const lower = String(title || '').toLowerCase();
  return terms.some(term => lower.includes(String(term || '').toLowerCase()));
}

function jobText(job = {}) {
  return [
    job.location || '',
    stripTags(job.descriptionPlain || job.description || ''),
    typeof job.compensation === 'string' ? job.compensation : JSON.stringify(job.compensation || ''),
    ...(Array.isArray(job.compensationTierSummary) ? job.compensationTierSummary : []),
    ...(Array.isArray(job.summaryComponents) ? job.summaryComponents.map(item => JSON.stringify(item || '')) : []),
  ].filter(Boolean).join(' ');
}

function matchesConfiguredTerms(job, includes, excludes) {
  if (!matchesIncludeTerms(job.title, includes)) return false;
  if (excludes.length > 0 && matchesAnyTerm([job.title, jobText(job)].filter(Boolean).join(' '), excludes)) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'ashby',

  detect(entry) {
    const apiUrl = resolveApiUrl(entry);
    return apiUrl ? { url: apiUrl } : null;
  },

  async fetch(entry, ctx) {
    const apiUrl = resolveApiUrl(entry);
    if (!apiUrl) throw new Error(`ashby: cannot derive API URL for ${entry.name}`);
    const json = await ctx.fetchJson(apiUrl);
    const jobs = Array.isArray(json?.jobs) ? json.jobs : [];
    const includes = includeTerms(entry);
    const excludes = excludeTerms(entry);
    return jobs.filter(j => matchesConfiguredTerms(j, includes, excludes)).map(j => ({
      title: j.title || '',
      url: j.jobUrl || '',
      company: entry.name,
      location: j.location || '',
      compensation: salaryFromText(jobText(j)),
    }));
  },
};
