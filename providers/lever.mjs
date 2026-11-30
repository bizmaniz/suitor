// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */
import { salaryFromText } from './_compensation.mjs';
import { asList, matchesAnyTerm } from './_filters.mjs';

// Lever provider — hits the public postings endpoint.
// Auto-detects from careers_url pattern `https://jobs.lever.co/<slug>`.

function resolveApiUrl(entry) {
  const url = String(entry.careers_url || '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.hostname.toLowerCase() !== 'jobs.lever.co') return null;
  const slug = parsed.pathname.split('/').filter(Boolean)[0];
  if (!slug) return null;
  return `https://api.lever.co/v0/postings/${encodeURIComponent(decodeURIComponent(slug))}`;
}

function includeTerms(entry) {
  return asList(entry.lever_include_terms || entry.include_terms);
}

function excludeTerms(entry) {
  return asList(entry.lever_exclude_terms || entry.exclude_terms);
}

function matchesIncludeTerms(title, terms) {
  if (!terms.length) return true;
  const lower = String(title || '').toLowerCase();
  return terms.some(term => lower.includes(String(term || '').toLowerCase()));
}

function postingText(job = {}) {
  return [
    job.descriptionPlain,
    job.additionalPlain,
    ...(Array.isArray(job.lists) ? job.lists.map(list => `${list?.text || ''} ${list?.content || ''}`) : []),
  ].filter(Boolean).join(' ');
}

function matchesConfiguredTerms(job, includes, excludes) {
  if (!matchesIncludeTerms(job.text, includes)) return false;
  if (excludes.length > 0 && matchesAnyTerm([job.text, postingText(job)].filter(Boolean).join(' '), excludes)) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'lever',

  detect(entry) {
    const apiUrl = resolveApiUrl(entry);
    return apiUrl ? { url: apiUrl } : null;
  },

  async fetch(entry, ctx) {
    const apiUrl = resolveApiUrl(entry);
    if (!apiUrl) throw new Error(`lever: cannot derive API URL for ${entry.name}`);
    const json = await ctx.fetchJson(apiUrl);
    if (!Array.isArray(json)) return [];
    const includes = includeTerms(entry);
    const excludes = excludeTerms(entry);
    return json.filter(j => matchesConfiguredTerms(j, includes, excludes)).map(j => ({
      title: j.text || '',
      url: j.hostedUrl || '',
      company: entry.name,
      location: j.categories?.location || '',
      compensation: salaryFromText(postingText(j)),
    }));
  },
};
