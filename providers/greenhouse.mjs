// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */
import { salaryFromText, stripTags } from './_compensation.mjs';
import { asList, matchesAnyTerm } from './_filters.mjs';

// Greenhouse provider — hits the public boards-api JSON endpoint.
// Handles both explicit `api:` URLs and auto-detection from `careers_url`.

const ALLOWED_GREENHOUSE_HOSTS = new Set([
  'boards-api.greenhouse.io',
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'job-boards.eu.greenhouse.io',
]);

function assertGreenhouseUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`greenhouse: invalid URL: ${url}`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`greenhouse: URL must use HTTPS: ${url}`);
  if (!ALLOWED_GREENHOUSE_HOSTS.has(parsed.hostname))
    throw new Error(`greenhouse: untrusted hostname "${parsed.hostname}" — must be one of: ${[...ALLOWED_GREENHOUSE_HOSTS].join(', ')}`);
  return url;
}

function boardTokenFromPath(pathname = '') {
  const parts = String(pathname || '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (!parts.length) return '';
  if (parts[0] === 'v1' && parts[1] === 'boards' && parts[2]) return parts[2];
  return parts[0];
}

function resolveApiUrl(entry) {
  if (entry.api) {
    assertGreenhouseUrl(entry.api);
    return entry.api;
  }
  const url = entry.careers_url || '';
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  const token = boardTokenFromPath(parsed.pathname);
  if (!token) return null;
  if (
    host === 'boards-api.greenhouse.io'
    || host === 'boards.greenhouse.io'
    || host === 'job-boards.greenhouse.io'
    || host === 'job-boards.eu.greenhouse.io'
  ) {
    return `https://boards-api.greenhouse.io/v1/boards/${token}/jobs`;
  }
  return null;
}

function includeTerms(entry) {
  return asList(entry.greenhouse_include_terms || entry.include_terms);
}

function excludeTerms(entry) {
  return asList(entry.greenhouse_exclude_terms || entry.exclude_terms);
}

function matchesIncludeTerms(title, terms) {
  if (!terms.length) return true;
  const lower = String(title || '').toLowerCase();
  return terms.some(term => lower.includes(String(term || '').toLowerCase()));
}

function jobText(job = {}) {
  return [
    stripTags(job.content || ''),
    job.location?.name || '',
    ...(Array.isArray(job.metadata) ? job.metadata.map(item => `${item?.name || ''} ${item?.value || ''}`) : []),
  ].filter(Boolean).join(' ');
}

function matchesConfiguredTerms(job, includes, excludes) {
  if (!matchesIncludeTerms(job.title, includes)) return false;
  if (excludes.length > 0 && matchesAnyTerm([job.title, jobText(job)].filter(Boolean).join(' '), excludes)) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'greenhouse',

  detect(entry) {
    const apiUrl = resolveApiUrl(entry);
    return apiUrl ? { url: apiUrl } : null;
  },

  async fetch(entry, ctx) {
    const apiUrl = resolveApiUrl(entry);
    if (!apiUrl) throw new Error(`greenhouse: cannot derive API URL for ${entry.name}`);
    assertGreenhouseUrl(apiUrl);
    // redirect:'error' prevents SSRF via server-side redirects; combined with
    // assertGreenhouseUrl above it guarantees the final hostname stays in the allowlist.
    let json;
    try {
      json = await ctx.fetchJson(apiUrl, { redirect: 'error' });
    } catch (err) {
      if (err?.status === 404 && entry.allow_missing_board) return [];
      throw err;
    }
    const jobs = Array.isArray(json?.jobs) ? json.jobs : [];
    const includes = includeTerms(entry);
    const excludes = excludeTerms(entry);
    return jobs.filter(j => j.absolute_url && matchesConfiguredTerms(j, includes, excludes)).map(j => ({
      title: j.title || '',
      url: j.absolute_url,
      company: entry.name,
      location: j.location?.name || '',
      compensation: salaryFromText(jobText(j)),
    }));
  },
};
