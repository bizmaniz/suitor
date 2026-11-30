// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const DEFAULT_URL = 'https://www.chiefofstaffjob.com/';

function isHostOrSubdomain(hostname, domain) {
  const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
  const expected = String(domain || '').toLowerCase();
  return host === expected || host.endsWith(`.${expected}`);
}

function repairCommonMojibake(value) {
  return String(value || '')
    .replace(/[–—]/g, '-')
    .replace(/â€“/g, '-')
    .replace(/â€”/g, '-')
    .replace(/â€˜/g, "'")
    .replace(/â€™/g, "'")
    .replace(/â€œ/g, '"')
    .replace(/â€/g, '"')
    .replace(/â€¦/g, '...')
    .replace(/Â/g, '');
}

function stripTags(value) {
  return repairCommonMojibake(htmlToPlainText(value))
    .replace(/\s+/g, ' ')
    .trim();
}

function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

function absoluteUrl(value, base = DEFAULT_URL) {
  if (!value) return '';
  try {
    return new URL(decodeHtmlEntities(value), base).toString();
  } catch {
    return '';
  }
}

function blocks(html) {
  return [...String(html || '').matchAll(/<a\b[^>]+href=["']([^"']*\/jobs\/[^"']+)["'][^>]*class=["'][^"']*\bjobs-list_item-link\b(?![^"']*\bis-featured\b)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map(match => ({ href: match[1], block: match[2] }));
}

function field(block, name) {
  const match = String(block || '').match(new RegExp(`<[^>]+fs-cmsfilter-field=["']${name}["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'i'));
  return match ? stripTags(match[1]) : '';
}

function title(block) {
  const match = String(block || '').match(/<h[1-6]\b[^>]*class=["'][^"']*\bjobs-list_item-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  return match ? stripTags(match[1]) : field(block, 'name');
}

function company(block) {
  const match = String(block || '').match(/<div\b[^>]*class=["'][^"']*\btext-color-black\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  return match ? stripTags(match[1]) : '';
}

function dateText(block) {
  const match = String(block || '').match(/<div\b[^>]*class=["'][^"']*\bdate\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  return match ? stripTags(match[1]) : '';
}

function compensation(block) {
  const text = stripTags(block);
  const match = text.match(/(?:\$|USD\s*)\d[\dk.,]*(?:\s*[kK])?(?:\s*[-–—]\s*(?:\$|USD\s*)?\d[\dk.,]*(?:\s*[kK])?)?/);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

function locationText(block) {
  const city = field(block, 'city');
  const country = field(block, 'country');
  const workplace = field(block, 'workplace');
  const type = field(block, 'type');
  const size = field(block, 'size');
  const location = city && country && !city.toLowerCase().includes(country.toLowerCase())
    ? `${city}, ${country}`
    : city || country;
  return [location, workplace, type, size].filter(Boolean).join('; ');
}

function matchesAnyTerm(text, terms) {
  if (terms.length === 0) return true;
  const haystack = String(text || '').toLowerCase();
  return terms.some(term => haystack.includes(String(term || '').toLowerCase()));
}

function strictLocationAllowed(location = '', entry = {}) {
  const enabled = entry.chiefofstaffjob_require_remote_or_allowed_location === true
    || String(entry.chiefofstaffjob_require_remote_or_allowed_location || '').toLowerCase() === 'true';
  if (!enabled) return true;
  if (/\bremote\b/i.test(location)) return true;
  const terms = asList(entry.chiefofstaffjob_in_person_location_terms || entry.in_person_location_terms)
    .filter(term => !/^(united states|usa|us)$/i.test(term));
  return terms.length > 0 && matchesAnyTerm(location, terms);
}

function malformedCompany(value = '') {
  const text = String(value || '').trim();
  if (!text) return true;
  if (/^[\d\s\-–—+]+$/.test(text)) return true;
  return false;
}

/** @type {Provider} */
export default {
  id: 'chiefofstaffjob',

  detect(entry) {
    if (entry.scan_method === 'chiefofstaffjob' || entry.provider === 'chiefofstaffjob') {
      return { url: String(entry.url || entry.careers_url || DEFAULT_URL) };
    }
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      return isHostOrSubdomain(parsed.hostname, 'chiefofstaffjob.com') ? { url: DEFAULT_URL } : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || DEFAULT_URL);
    const limit = Number(entry.chiefofstaffjob_limit || entry.limit || 25);
    const html = await ctx.fetchText(url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });

    const includeTerms = entry.chiefofstaffjob_include_terms || entry.include_terms;
    const excludeTerms = entry.chiefofstaffjob_exclude_terms || entry.exclude_terms;
    const locationTerms = asList(entry.chiefofstaffjob_location_terms || entry.location_terms);
    const seen = new Set();
    const jobs = [];
    for (const item of blocks(html)) {
      const jobUrl = absoluteUrl(item.href, url);
      const jobTitle = title(item.block);
      if (!jobUrl || !jobTitle || seen.has(jobUrl)) continue;
      const companyText = company(item.block) || entry.name || 'Chief of Staff Job';
      if (malformedCompany(companyText)) continue;
      const location = locationText(item.block);
      const comp = compensation(item.block);
      const posted = dateText(item.block);
      const haystack = [jobTitle, companyText, location, comp, posted, stripTags(item.block)].join(' ');
      if (!passesIncludeExclude(haystack, includeTerms, excludeTerms)) continue;
      if (locationTerms.length > 0 && !matchesAnyTerm(location, locationTerms)) continue;
      if (!strictLocationAllowed(location, entry)) continue;
      seen.add(jobUrl);
      jobs.push({
        title: jobTitle,
        url: jobUrl,
        company: companyText,
        location,
        compensation: comp,
        description: posted ? `Posted ${posted}` : '',
      });
      if (jobs.length >= limit) break;
    }
    return jobs;
  },
};
