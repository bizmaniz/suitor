// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { passesIncludeExclude } from './_filters.mjs';

const SAGE_BASE = 'https://www.sage.com';
const SAGE_ENDPOINT = `${SAGE_BASE}/api/sagedotcom/CareerSearch/GetCareerSearchData/`;

function asList(value) {
  if (Array.isArray(value)) return value.map(item => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(item => item.trim()).filter(Boolean);
  return [];
}

function normalized(value = '') {
  return String(value || '').trim().toLowerCase();
}

function countries(entry = {}) {
  const values = asList(entry.sage_countries || entry.sage_country || entry.countries);
  return values.length ? values.map(normalized) : ['united states'];
}

function activeDate(record = {}) {
  return String(record.ActiveDate || record.activeDate || '').trim();
}

function locationText(record = {}) {
  return [record.OfficeLocation, record.Country].map(value => String(value || '').trim()).filter(Boolean).join(', ');
}

function haystack(record = {}) {
  return [
    record.Name,
    record.Function,
    record.Description,
    record.OfficeLocation,
    record.Country,
  ].filter(Boolean).join(' ');
}

function normalizeRecord(record = {}, company = 'Sage') {
  const url = String(record.Url || '').trim();
  return {
    title: String(record.Name || '').trim(),
    url: url || `${SAGE_BASE}/en-us/company/careers/career-search/?keywords=${encodeURIComponent(String(record.Name || '').trim())}`,
    company,
    location: locationText(record),
    datePosted: activeDate(record),
  };
}

/** @type {Provider} */
export default {
  id: 'sage',

  detect(entry) {
    const url = String(entry.careers_url || '').trim();
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      return host === 'sage.com' && /\/company\/careers\/career-search/i.test(parsed.pathname)
        ? { url: SAGE_ENDPOINT }
        : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const includeTerms = entry.sage_include_terms || entry.include_terms;
    const excludeTerms = entry.sage_exclude_terms || entry.exclude_terms;
    const allowedCountries = new Set(countries(entry));
    const data = await ctx.fetchJson(SAGE_ENDPOINT, {
      headers: {
        accept: 'application/json,text/plain,*/*',
        referer: 'https://www.sage.com/en-us/company/careers/career-search/',
        'x-requested-with': 'XMLHttpRequest',
      },
    });
    const records = Array.isArray(data?.vacancies?.Records) ? data.vacancies.Records : [];
    const seen = new Set();
    const jobs = [];

    for (const record of records) {
      const country = normalized(record.Country);
      if (allowedCountries.size && !allowedCountries.has(country)) continue;
      if (!passesIncludeExclude(haystack(record), includeTerms, excludeTerms)) continue;
      const normalizedJob = normalizeRecord(record, entry.name || 'Sage');
      if (!normalizedJob.title || !normalizedJob.url || seen.has(normalizedJob.url)) continue;
      seen.add(normalizedJob.url);
      jobs.push(normalizedJob);
    }

    return jobs;
  },
};
