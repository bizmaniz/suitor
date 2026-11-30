// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { passesIncludeExclude } from './_filters.mjs';

const APPLE_BASE = 'https://jobs.apple.com';

function asList(value) {
  if (Array.isArray(value)) return value.map(item => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(item => item.trim()).filter(Boolean);
  return [];
}

function searchTexts(entry = {}) {
  const values = asList(entry.apple_search_texts || entry.apple_search_text || entry.search_texts);
  return values.length ? values : ['Chief of Staff', 'Strategic Operations', 'Business Operations'];
}

function searchUrl(query = '', page = 1, location = 'united-states-USA') {
  const url = new URL('/en-us/search', APPLE_BASE);
  url.searchParams.set('search', query);
  if (location) url.searchParams.set('location', location);
  if (page > 1) url.searchParams.set('page', String(page));
  return url.toString();
}

function parseHydrationData(html = '') {
  const match = String(html || '').match(/window\.__staticRouterHydrationData\s*=\s*JSON\.parse\("((?:\\.|[^"\\])*)"\)/);
  if (!match) return null;
  try {
    return JSON.parse(JSON.parse(`"${match[1]}"`));
  } catch {
    return null;
  }
}

function locationText(job = {}) {
  const locations = Array.isArray(job.locations) ? job.locations : [];
  const names = locations
    .map(location => location?.name || [location?.city, location?.stateProvince, location?.countryName].filter(Boolean).join(', '))
    .map(value => String(value || '').trim())
    .filter(Boolean);
  return names.join(' | ');
}

function jobUrl(job = {}) {
  const positionId = String(job.positionId || '').trim();
  const slug = String(job.transformedPostingTitle || '').trim();
  if (!positionId || !slug) return '';
  const url = new URL(`/en-us/details/${encodeURIComponent(positionId)}/${encodeURIComponent(slug)}`, APPLE_BASE);
  const teamCode = String(job.team?.teamCode || '').trim();
  if (teamCode) url.searchParams.set('team', teamCode);
  return url.toString();
}

function haystack(job = {}) {
  return [
    job.postingTitle,
    job.jobSummary,
    job.team?.teamName,
    locationText(job),
  ].filter(Boolean).join(' ');
}

function normalizeJob(job = {}, company = 'Apple') {
  return {
    title: String(job.postingTitle || '').trim(),
    url: jobUrl(job),
    company,
    location: locationText(job),
  };
}

/** @type {Provider} */
export default {
  id: 'apple',

  detect(entry) {
    const url = String(entry.careers_url || '').trim();
    try {
      const parsed = new URL(url);
      return parsed.hostname === 'jobs.apple.com' ? { url: searchUrl(searchTexts(entry)[0] || '') } : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const maxPages = Math.min(Math.max(Number(entry.apple_max_pages || 1), 1), 5);
    const location = String(entry.apple_location || 'united-states-USA').trim();
    const includeTerms = entry.apple_include_terms || entry.include_terms;
    const excludeTerms = entry.apple_exclude_terms || entry.exclude_terms;
    const seen = new Set();
    const jobs = [];

    for (const query of searchTexts(entry)) {
      for (let page = 1; page <= maxPages; page += 1) {
        const html = await ctx.fetchText(searchUrl(query, page, location), {
          headers: { accept: 'text/html,application/xhtml+xml' },
        });
        const state = parseHydrationData(html);
        const results = Array.isArray(state?.loaderData?.search?.searchResults)
          ? state.loaderData.search.searchResults
          : [];
        for (const raw of results) {
          const normalized = normalizeJob(raw, entry.name || 'Apple');
          if (!normalized.title || !normalized.url || seen.has(normalized.url)) continue;
          seen.add(normalized.url);
          if (!passesIncludeExclude(haystack(raw), includeTerms, excludeTerms)) continue;
          jobs.push(normalized);
        }
        if (!results.length) break;
      }
    }

    return jobs;
  },
};
