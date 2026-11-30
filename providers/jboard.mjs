// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';

const decode = decodeHtmlEntities;
const stripTags = htmlToPlainText;

function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

function absoluteUrl(href, base) {
  if (!href) return '';
  try {
    return new URL(decode(href), base).toString();
  } catch {
    return '';
  }
}

function extractJobsList(html) {
  const rows = [];
  for (const match of String(html || '').matchAll(/window\.jobsList\s*=\s*window\.jobsList\.concat\((\[[\s\S]*?\])\);/g)) {
    try {
      const parsed = JSON.parse(match[1]);
      if (Array.isArray(parsed)) rows.push(...parsed);
    } catch {
      // Ignore malformed embedded chunks; the caller will return whatever parsed.
    }
  }
  return rows;
}

function baseUrl(entry) {
  const raw = String(entry.jboard_base_url || entry.careers_url || entry.url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

function compensation(row) {
  const textCompensation = () => compensationFromTextClean(`${row?.title || ''} ${stripTags(row?.description || '')}`);
  const parseAmount = (value) => {
    const raw = String(value ?? '').replace(/,/g, '').trim();
    if (!raw) return NaN;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : NaN;
  };
  const min = parseAmount(row?.min_compensation);
  const max = parseAmount(row?.max_compensation);
  if ((!Number.isFinite(min) && !Number.isFinite(max)) || (Number(min || 0) <= 0 && Number(max || 0) <= 0)) {
    return textCompensation();
  }
  const currency = String(row?.compensation_currency || 'usd').toUpperCase();
  const prefix = currency === 'USD' ? '$' : `${currency} `;
  const format = (value) => Number.isFinite(value)
    ? `${prefix}${Math.round(value).toLocaleString('en-US')}`
    : '';
  const range = Number.isFinite(min) && Number.isFinite(max)
    ? `${format(min)} - ${format(max)}`
    : Number.isFinite(min) ? format(min) : format(max);
  const timeframe = String(row?.compensation_time_frame || '').trim();
  return timeframe ? `${range} ${timeframe}` : range;
}

function compensationFromTextClean(text) {
  const value = String(text || '').replace(/\u00A0/g, ' ');
  const amount = String.raw`\d+(?:,\d{3})*(?:\.\d+)?\s*[kK]?`;
  const money = String.raw`\$\s*${amount}`;
  const rangePattern = new RegExp(`${money}\\s*(?:-|–|—|to)\\s*(?:\\$\\s*)?${amount}(?:\\s*(?:base|salary|annually|annual|\\/yr|per year|\\+\\s*equity))?`, 'ig');
  const salaryContext = /\b(compensation|salary|base salary|pay range|annual base|expected range)\b/i;
  for (const match of value.matchAll(rangePattern)) {
    const start = Math.max(0, Number(match.index || 0) - 120);
    const end = Math.min(value.length, Number(match.index || 0) + match[0].length + 120);
    const context = value.slice(start, end);
    if (salaryContext.test(context)) return match[0].replace(/\s+/g, ' ').trim();
  }
  const singlePattern = new RegExp(`${money}(?:\\s*(?:base|salary|annually|annual|\\/yr|per year|\\+\\s*equity))`, 'ig');
  for (const match of value.matchAll(singlePattern)) {
    const start = Math.max(0, Number(match.index || 0) - 120);
    const end = Math.min(value.length, Number(match.index || 0) + match[0].length + 120);
    const context = value.slice(start, end);
    if (salaryContext.test(context)) return match[0].replace(/\s+/g, ' ').trim();
  }
  return '';
}

function location(row) {
  const parts = [];
  if (row?.remote) parts.push('Remote');
  if (row?.job_location?.name) parts.push(String(row.job_location.name));
  else if (row?.location) parts.push(String(row.location));
  if (row?.job_type?.title) parts.push(String(row.job_type.title));
  if (row?.category?.name) parts.push(String(row.category.name));
  return [...new Set(parts.map(part => part.replace(/\s+/g, ' ').trim()).filter(Boolean))].join('; ');
}

function inferredCompany(row) {
  const employer = String(row?.employer?.name || '').replace(/\s+/g, ' ').trim();
  const title = String(row?.title || '');
  const titleMatch = title.match(/\bat\s+([A-Z][A-Za-z0-9&.,' -]{2,80})$/);
  if (/^Jack\s*&\s*Jill$/i.test(employer) && titleMatch) {
    return titleMatch[1].replace(/\s+/g, ' ').trim();
  }
  return employer;
}

function cleanTitle(row) {
  const employer = String(row?.employer?.name || '').trim();
  let title = String(row?.title || '').replace(/\s+/g, ' ').trim();
  if (/^Jack\s*&\s*Jill$/i.test(employer)) {
    title = title.replace(/\s*\([^)]*\$[^)]*\)\s*/g, ' ').replace(/\s+at\s+[A-Z][A-Za-z0-9&.,' -]{2,80}$/i, '');
  }
  return title.replace(/\s+/g, ' ').trim();
}

function description(row) {
  const parts = [
    stripTags(row?.description),
    row?.employer?.description ? stripTags(row.employer.description) : '',
    row?.posted_at ? `Posted: ${row.posted_at}` : '',
    row?.apply_to ? `Apply URL: ${row.apply_to}` : '',
  ].filter(Boolean);
  return parts.join(' / ');
}

function rowHaystack(row) {
  return [
    row?.title,
    row?.employer?.name,
    row?.employer?.description,
    row?.job_location?.name,
    row?.location,
    row?.job_type?.title,
    row?.category?.name,
    stripTags(row?.description),
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesAnyTerm(row, terms) {
  if (terms.length === 0) return true;
  const haystack = rowHaystack(row);
  return terms.some(term => haystack.includes(String(term || '').toLowerCase()));
}

function matchesTextTerm(text, terms) {
  if (terms.length === 0) return true;
  const haystack = String(text || '').toLowerCase();
  return terms.some(term => haystack.includes(String(term || '').toLowerCase()));
}

/** @type {Provider} */
export default {
  id: 'jboard',

  detect(entry) {
    if (entry.scan_method === 'jboard' || entry.provider === 'jboard') {
      return { url: String(entry.url || entry.careers_url || '') };
    }
    return null;
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || '');
    const base = baseUrl(entry);
    if (!url || !base) throw new Error(`jboard: missing URL for ${entry.name}`);
    const limit = Number(entry.jboard_limit || entry.limit || 30);
    const html = await ctx.fetchText(url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });

    const seen = new Set();
    const jobs = [];
    const includeTerms = asList(entry.jboard_include_terms || entry.include_terms);
    const excludeTerms = asList(entry.jboard_exclude_terms || entry.exclude_terms);
    const titleIncludeTerms = asList(entry.jboard_title_include_terms || entry.title_include_terms);
    const titleExcludeTerms = asList(entry.jboard_title_exclude_terms || entry.title_exclude_terms);
    const locationIncludeTerms = asList(entry.jboard_location_terms || entry.location_terms);
    const locationExcludeTerms = asList(entry.jboard_location_exclude_terms || entry.location_exclude_terms);
    for (const row of extractJobsList(html)) {
      if (!matchesAnyTerm(row, includeTerms)) continue;
      if (excludeTerms.length > 0 && matchesAnyTerm(row, excludeTerms)) continue;
      const title = cleanTitle(row);
      if (!matchesTextTerm(title, titleIncludeTerms)) continue;
      if (titleExcludeTerms.length > 0 && matchesTextTerm(title, titleExcludeTerms)) continue;
      const locationValue = location(row);
      if (!matchesTextTerm(locationValue, locationIncludeTerms)) continue;
      if (locationExcludeTerms.length > 0 && matchesTextTerm(locationValue, locationExcludeTerms)) continue;
      const detailsUrl = absoluteUrl(row?.job_details_path || `/jobs/${row?.id || ''}`, base);
      if (!detailsUrl || !title || seen.has(detailsUrl)) continue;
      seen.add(detailsUrl);
      jobs.push({
        title,
        url: detailsUrl,
        company: inferredCompany(row) || entry.name || 'jBoard',
        location: locationValue,
        compensation: compensation(row),
        description: description(row),
      });
      if (jobs.length >= limit) return jobs;
    }
    return jobs;
  },
};
