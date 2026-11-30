// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';

const JOBS_URL = 'https://www.chiefofstaff.network/jobs';
const decode = decodeHtmlEntities;
const stripTags = htmlToPlainText;

function isHostOrSubdomain(hostname, domain) {
  const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
  const expected = String(domain || '').toLowerCase();
  return host === expected || host.endsWith(`.${expected}`);
}

function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

function absoluteUrl(href) {
  if (!href) return '';
  try {
    return new URL(decode(href), JOBS_URL).toString();
  } catch {
    return '';
  }
}

function field(block, name) {
  const rx = new RegExp(`<[^>]+fs-list-field=["']${name}["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'i');
  const match = block.match(rx);
  return match ? stripTags(match[1]) : '';
}

function salary(block) {
  const locationIdx = String(block || '').search(/fs-list-field=["']location["']/i);
  const searchable = locationIdx === -1 ? block : String(block).slice(0, locationIdx);
  const text = stripTags(searchable);
  const match = text.match(/(?:\$|USD\s*)\d[\dk.,]*(?:\s*[kK])?(?:\s*[-–—]\s*(?:\$|USD\s*)?\d[\dk.,]*(?:\s*[kK])?)?/);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

function cardBlocks(html) {
  return [...String(html || '').matchAll(/<a\b[^>]+href=["']([^"']*\/jobs\/[^"']+)["'][^>]*class=["'][^"']*\bcard\b[^"']*\bis-jobs\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi)]
    .map(match => ({ href: match[1], block: match[0] }));
}

function locationText(block) {
  return [
    field(block, 'workplace'),
    field(block, 'location'),
    field(block, 'type'),
    field(block, 'size'),
    field(block, 'funding'),
  ].filter(Boolean).join('; ');
}

function blockHaystack(block, title = '', location = '') {
  return [title, location, stripTags(block)].filter(Boolean).join(' ').toLowerCase();
}

function matchesAnyTerm(haystack, terms) {
  if (terms.length === 0) return true;
  const text = String(haystack || '').toLowerCase();
  return terms.some(term => text.includes(String(term || '').toLowerCase()));
}

/** @type {Provider} */
export default {
  id: 'cosnetwork',

  detect(entry) {
    if (entry.scan_method === 'cosnetwork' || entry.provider === 'cosnetwork') return { url: JOBS_URL };
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      return isHostOrSubdomain(parsed.hostname, 'chiefofstaff.network') && parsed.pathname.toLowerCase().startsWith('/jobs')
        ? { url: JOBS_URL }
        : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const limit = Number(entry.cosnetwork_limit || entry.limit || 25);
    const html = await ctx.fetchText(String(entry.careers_url || entry.url || JOBS_URL), {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const jobs = [];
    const seen = new Set();
    const includeTerms = asList(entry.cosnetwork_include_terms || entry.include_terms);
    const excludeTerms = asList(entry.cosnetwork_exclude_terms || entry.exclude_terms);
    const locationTerms = asList(entry.cosnetwork_location_terms || entry.location_terms);
    for (const { href, block } of cardBlocks(html)) {
      const url = absoluteUrl(href);
      const title = field(block, 'title');
      if (!url || !title || seen.has(url)) continue;
      const location = locationText(block);
      const haystack = blockHaystack(block, title, location);
      if (!matchesAnyTerm(haystack, includeTerms)) continue;
      if (excludeTerms.length > 0 && matchesAnyTerm(haystack, excludeTerms)) continue;
      if (locationTerms.length > 0 && !matchesAnyTerm(location, locationTerms)) continue;
      seen.add(url);
      jobs.push({
        title,
        url,
        company: field(block, 'company') || entry.name || 'Chief of Staff Network',
        location,
        compensation: salary(block),
      });
      if (jobs.length >= limit) break;
    }
    return jobs;
  },
};
