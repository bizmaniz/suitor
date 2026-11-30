// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const stripTags = htmlToPlainText;

function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

function slugify(value = '') {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function assertPaylocityUrl(url) {
  let parsed;
  try {
    parsed = new URL(String(url || ''));
  } catch {
    throw new Error(`paylocity: invalid URL: ${url}`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`paylocity: URL must use HTTPS: ${url}`);
  if (parsed.hostname !== 'recruiting.paylocity.com') {
    throw new Error(`paylocity: untrusted hostname "${parsed.hostname}"`);
  }
  return parsed;
}

function companySlugFromUrl(url = '') {
  const parsed = assertPaylocityUrl(url);
  const parts = parsed.pathname.split('/').filter(Boolean);
  const allIndex = parts.findIndex(part => part.toLowerCase() === 'all');
  if (allIndex >= 0 && parts[allIndex + 2]) return parts[allIndex + 2];
  const detailsIndex = parts.findIndex(part => part.toLowerCase() === 'details');
  if (detailsIndex >= 0 && parts[detailsIndex + 2]) return parts[detailsIndex + 2];
  return '';
}

function extractPageData(html = '') {
  const match = String(html || '').match(/window\.pageData\s*=\s*(\{[\s\S]*?\});/);
  if (!match) return {};
  try {
    return JSON.parse(match[1]);
  } catch {
    return {};
  }
}

function detailUrl(job = {}, baseUrl = '', entry = {}) {
  const parsed = assertPaylocityUrl(baseUrl);
  const companySlug = String(entry.paylocity_company_slug || companySlugFromUrl(baseUrl) || '').trim();
  if (!companySlug || !job.JobId) return '';
  return new URL(`/recruiting/jobs/Details/${job.JobId}/${companySlug}/${slugify(job.JobTitle || 'job')}`, parsed.origin).toString();
}

function locationText(job = {}) {
  const location = String(job.LocationName || job.JobLocation?.Name || '').trim();
  const country = String(job.JobLocation?.Country || '').trim();
  const remote = job.IsRemote ? 'Remote' : '';
  const pieces = [location, country, remote].filter(Boolean);
  return [...new Set(pieces)].join('; ');
}

function jobText(job = {}) {
  return [
    job.JobTitle,
    job.LocationName,
    job.HiringDepartment,
    stripTags(job.Description || ''),
    job.JobLocation?.Name,
    job.JobLocation?.Country,
    job.IsRemote ? 'Remote' : '',
  ].filter(Boolean).join(' ');
}

/** @type {Provider} */
export default {
  id: 'paylocity',

  detect(entry) {
    if (entry.scan_method === 'paylocity' || entry.provider === 'paylocity') {
      return { url: String(entry.url || entry.careers_url || '') };
    }
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === 'recruiting.paylocity.com' && parsed.pathname.toLowerCase().startsWith('/recruiting/jobs/')) {
        return { url };
      }
    } catch {
      return null;
    }
    return null;
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || '');
    if (!url) throw new Error(`paylocity: missing URL for ${entry.name}`);
    assertPaylocityUrl(url);
    const html = await ctx.fetchText(url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const pageData = extractPageData(html);
    const jobs = Array.isArray(pageData.Jobs) ? pageData.Jobs : [];
    const includeTerms = entry.paylocity_include_terms || entry.include_terms;
    const excludeTerms = entry.paylocity_exclude_terms || entry.exclude_terms;
    const locationTerms = asList(entry.paylocity_location_terms || entry.location_terms);
    const seen = new Set();
    const rows = [];
    for (const job of jobs) {
      const title = String(job.JobTitle || '').trim();
      const outUrl = detailUrl(job, url, entry);
      if (!title || !outUrl || seen.has(outUrl)) continue;
      const location = locationText(job);
      const haystack = jobText(job);
      if (!passesIncludeExclude(haystack, includeTerms, excludeTerms)) continue;
      if (locationTerms.length > 0 && !locationTerms.some(term => location.toLowerCase().includes(String(term || '').toLowerCase()))) continue;
      seen.add(outUrl);
      rows.push({
        title,
        url: outUrl,
        company: entry.name,
        location,
        description: job.PublishedDate ? `Published ${String(job.PublishedDate).slice(0, 10)}` : '',
      });
    }
    return rows;
  },
};
