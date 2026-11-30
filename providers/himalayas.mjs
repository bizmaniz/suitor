// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const HIMALAYAS_API = 'https://himalayas.app/jobs/api/search';
const HIMALAYAS_USER_AGENT = 'Mozilla/5.0 (compatible; Suitor/1.2)';
const stripTags = htmlToPlainText;

function list(value) {
  if (Array.isArray(value)) return value.map(item => String(item || '').trim()).filter(Boolean);
  return String(value || '').split(',').map(item => item.trim()).filter(Boolean);
}

export function himalayasApiUrl(entry = {}, page = 1) {
  const params = new URLSearchParams();
  params.set('q', String(entry.himalayas_query || entry.query || entry.search || 'Chief of Staff'));
  params.set('country', String(entry.himalayas_country || 'US'));
  params.set('sort', String(entry.himalayas_sort || 'recent'));
  params.set('page', String(page));
  const seniority = list(entry.himalayas_seniority || ['Director', 'Executive']);
  if (seniority.length) params.set('seniority', seniority.join(','));
  const employmentTypes = list(entry.himalayas_employment_types || ['Full Time']);
  if (employmentTypes.length) params.set('employment_type', employmentTypes.join(','));
  if (entry.himalayas_worldwide === true) params.set('worldwide', 'true');
  if (entry.himalayas_exclude_worldwide === true) params.set('exclude_worldwide', 'true');
  if (entry.himalayas_timezone) params.set('timezone', String(entry.himalayas_timezone));
  return `${HIMALAYAS_API}?${params.toString()}`;
}

function money(value, currency = 'USD') {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '';
  const prefix = String(currency || 'USD').toUpperCase() === 'USD' ? '$' : `${String(currency).toUpperCase()} `;
  return `${prefix}${Math.round(number).toLocaleString('en-US')}`;
}

function compensation(job = {}) {
  const min = money(job.minSalary, job.currency);
  const max = money(job.maxSalary, job.currency);
  if (!min && !max) return '';
  const period = String(job.salaryPeriod || 'annual').toLowerCase();
  const suffix = period === 'annual' ? ' per year' : ` per ${period}`;
  return `${min && max && min !== max ? `${min} - ${max}` : min || max}${suffix}`;
}

function explicitDescriptionLocation(description = '') {
  const prefix = stripTags(description).slice(0, 800);
  const match = prefix.match(
    /\b(?:work\s+)?location\s*:\s*(.{2,100}?)(?=\s+(?:company\s+overview|about\s+(?:the\s+)?(?:company|role)|job\s+(?:overview|description)|position\s+summary|role\s+overview|schedule|employment\s+type|responsibilities)\b|$)/i,
  );
  if (!match) return '';
  const value = match[1]
    .replace(/^[\s,;|/-]+|[\s,;|/-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!value || value.length > 80) return '';
  // Return the geographic qualifier, not the work-mode prefix. The shared
  // location gate intentionally allows generic "Remote" labels, so retaining
  // that word here could let an explicitly Philippines-only role pass a U.S.
  // profile simply because it is remote.
  if (/^remote\s*[,/|-]\s*/i.test(value)) return value.replace(/^remote\s*[,/|-]\s*/i, '').trim();
  return value;
}

function location(job = {}, entry = {}, description = '') {
  const explicit = explicitDescriptionLocation(description);
  if (explicit) return explicit;
  const restrictions = (job.locationRestrictions || [])
    .map(item => item?.name || item?.alpha2 || '')
    .filter(Boolean);
  const timezones = (job.timezoneRestrictions || []).map(String).filter(Boolean);
  if (restrictions.length) return `Remote - ${restrictions.join(', ')}`;
  if (String(entry.himalayas_country || '').toUpperCase() === 'US') return 'Remote - United States';
  if (timezones.length) return `Remote - ${timezones.join(', ')}`;
  return 'Remote';
}

function timestampDate(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '';
  const date = new Date(number < 1_000_000_000_000 ? number * 1000 : number);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** @type {Provider} */
export default {
  id: 'himalayas',

  detect(entry) {
    return entry.scan_method === 'himalayas' || entry.provider === 'himalayas'
      ? { url: himalayasApiUrl(entry) }
      : null;
  },

  async fetch(entry, ctx) {
    const maxPages = Math.max(1, Math.min(Number(entry.himalayas_max_pages || 1), 3));
    const limit = Math.max(1, Math.min(Number(entry.limit || entry.himalayas_limit || 10), 30));
    const includeTerms = entry.himalayas_include_terms || entry.include_terms;
    const excludeTerms = entry.himalayas_exclude_terms || entry.exclude_terms;
    const jobs = [];
    const seen = new Set();

    for (let page = 1; page <= maxPages && jobs.length < limit; page += 1) {
      const json = await ctx.fetchJson(himalayasApiUrl(entry, page), {
        headers: { accept: 'application/json', 'user-agent': HIMALAYAS_USER_AGENT },
        timeoutMs: 30_000,
      });
      const results = Array.isArray(json?.jobs) ? json.jobs : [];
      for (const job of results) {
        const title = String(job.title || '').trim();
        const company = String(job.companyName || '').trim();
        const url = String(job.applicationLink || '').trim();
        const rawDescription = job.description || job.excerpt || '';
        const description = stripTags(rawDescription).slice(0, 1600);
        const row = {
          title,
          company,
          url,
          location: location(job, entry, rawDescription),
          compensation: compensation(job),
          description,
          datePosted: timestampDate(job.pubDate),
        };
        const key = String(job.guid || url).toLowerCase();
        if (!title || !company || !/^https?:\/\//i.test(url) || seen.has(key)) continue;
        if (!passesIncludeExclude([title, company, row.location, row.compensation, description].join(' '), includeTerms, excludeTerms)) continue;
        seen.add(key);
        jobs.push(row);
        if (jobs.length >= limit) break;
      }
      const totalPages = Math.max(1, Math.ceil(Number(json?.totalCount || 0) / Math.max(results.length, 1)));
      if (!results.length || page >= totalPages) break;
    }
    return jobs;
  },
};
