// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */
import { salaryFromText } from './_compensation.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const RIPPLING_HOST = 'ats.rippling.com';

function assertRipplingUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`rippling: invalid URL: ${url}`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`rippling: URL must use HTTPS: ${url}`);
  if (parsed.hostname !== RIPPLING_HOST) throw new Error(`rippling: untrusted hostname "${parsed.hostname}"`);
  return parsed;
}

function slugFromEntry(entry = {}, { strict = false } = {}) {
  if (entry.rippling_slug) return String(entry.rippling_slug).trim();
  const url = String(entry.api || entry.careers_url || entry.url || '').trim();
  if (!url) return '';
  let parsed;
  if (strict) {
    parsed = assertRipplingUrl(url);
  } else {
    try {
      parsed = new URL(url);
    } catch {
      return '';
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== RIPPLING_HOST) return '';
  }
  const apiMatch = parsed.pathname.match(/^\/api\/v2\/board\/([^/]+)\/jobs\/?$/i);
  if (apiMatch) return decodeURIComponent(apiMatch[1]);
  const boardMatch = parsed.pathname.match(/^\/([^/]+)(?:\/jobs)?\/?$/i);
  if (boardMatch && boardMatch[1] !== 'api') return decodeURIComponent(boardMatch[1]);
  return '';
}

function apiUrl(slug) {
  return `https://${RIPPLING_HOST}/api/v2/board/${encodeURIComponent(slug)}/jobs`;
}

function jobsFromResponse(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.items)) return json.items;
  if (Array.isArray(json?.jobs)) return json.jobs;
  if (Array.isArray(json?.results)) return json.results;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

function locationText(job = {}) {
  if (typeof job.location === 'string') return job.location;
  const locations = Array.isArray(job.locations) ? job.locations : [];
  return locations.map(location => {
    if (typeof location === 'string') return location;
    if (location?.name) return location.name;
    return [
      location?.city,
      location?.stateCode || location?.state,
      location?.countryCode || location?.country,
      location?.workplaceType,
    ].filter(Boolean).join(', ');
  }).filter(Boolean).join('; ');
}

function jobUrl(job = {}, slug) {
  const url = job.url || job.absolute_url || job.jobUrl || job.applyUrl;
  if (url) {
    assertRipplingUrl(url);
    return String(url);
  }
  const id = job.id || job.uuid || job.jobId;
  return id ? `https://${RIPPLING_HOST}/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(String(id))}` : '';
}

function haystack(job = {}, entry = {}) {
  return [
    job.name,
    job.title,
    entry.name,
    job.department?.name,
    job.department,
    locationText(job),
    job.description,
    job.summary,
    job.compensation,
    job.salary,
  ].filter(Boolean).join(' ');
}

/** @type {Provider} */
export default {
  id: 'rippling',

  detect(entry) {
    const slug = slugFromEntry(entry, { strict: false });
    return slug ? { url: apiUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = slugFromEntry(entry, { strict: true });
    if (!slug) throw new Error(`rippling: cannot derive board slug for ${entry.name}`);
    const json = await ctx.fetchJson(apiUrl(slug));
    const includeTerms = entry.rippling_include_terms || entry.include_terms;
    const excludeTerms = entry.rippling_exclude_terms || entry.exclude_terms;
    return jobsFromResponse(json)
      .filter(job => passesIncludeExclude(haystack(job, entry), includeTerms, excludeTerms))
      .map(job => {
        const text = haystack(job, entry);
        return {
          title: job.name || job.title || '',
          url: jobUrl(job, slug),
          company: entry.name,
          location: locationText(job),
          compensation: salaryFromText(text),
        };
      })
      .filter(job => job.title && job.url);
  },
};
