// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities } from './_html_text.mjs';

const DEFAULT_URL = 'https://www.ycombinator.com/jobs/role/operations/remote';
const decode = decodeHtmlEntities;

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

function absoluteUrl(value) {
  if (!value) return '';
  try {
    return new URL(value, 'https://www.ycombinator.com').toString();
  } catch {
    return '';
  }
}

function roleUrl(entry) {
  if (entry.url || entry.careers_url) return String(entry.url || entry.careers_url);
  const role = String(entry.yc_role || entry.role || 'operations').replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'operations';
  const remote = entry.remote === false || entry.yc_remote === false ? '' : '/remote';
  return `https://www.ycombinator.com/jobs/role/${role}${remote}`;
}

function postingBlocks(html) {
  const decoded = decode(html);
  const matches = decoded.matchAll(/\{"id":\d+,"title":[\s\S]*?"ctaUrl":"[^"]*"\}/g);
  const blocks = [];
  for (const match of matches) {
    try {
      blocks.push(JSON.parse(match[0]));
    } catch {
      // Ignore malformed embedded cards. The page can contain other JSON blobs.
    }
  }
  return blocks;
}

function locationText(job) {
  return [
    job.location,
    job.type,
    job.minExperience ? `${job.minExperience} experience` : '',
    job.companyBatchName ? `YC ${job.companyBatchName}` : '',
  ].filter(Boolean).join('; ');
}

function jobHaystack(job) {
  return [
    job?.title,
    job?.companyName,
    job?.companyOneLiner,
    job?.prettyRole,
    job?.location,
    job?.type,
    job?.companyBatchName,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesAnyTerm(haystack, terms) {
  if (terms.length === 0) return true;
  const text = String(haystack || '').toLowerCase();
  return terms.some(term => text.includes(String(term || '').toLowerCase()));
}

/** @type {Provider} */
export default {
  id: 'ycombinator',

  detect(entry) {
    if (entry.scan_method === 'ycombinator' || entry.provider === 'ycombinator') return { url: roleUrl(entry) || DEFAULT_URL };
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      return isHostOrSubdomain(parsed.hostname, 'ycombinator.com') && parsed.pathname.toLowerCase().startsWith('/jobs/role/')
        ? { url }
        : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const url = roleUrl(entry) || DEFAULT_URL;
    const limit = Number(entry.limit || entry.yc_limit || 12);
    const html = await ctx.fetchText(url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const seen = new Set();
    const jobs = [];
    const includeTerms = asList(entry.yc_include_terms || entry.include_terms);
    const excludeTerms = asList(entry.yc_exclude_terms || entry.exclude_terms);
    for (const job of postingBlocks(html)) {
      const jobUrl = absoluteUrl(job.url);
      if (!jobUrl || !job.title || seen.has(jobUrl)) continue;
      const haystack = jobHaystack(job);
      if (!matchesAnyTerm(haystack, includeTerms)) continue;
      if (excludeTerms.length > 0 && matchesAnyTerm(haystack, excludeTerms)) continue;
      seen.add(jobUrl);
      jobs.push({
        title: String(job.title || '').trim(),
        url: jobUrl,
        company: String(job.companyName || entry.name || 'Y Combinator').trim(),
        location: locationText(job),
        compensation: String(job.salaryRange || '').trim(),
        description: [job.companyOneLiner, job.prettyRole].filter(Boolean).join(' / '),
      });
      if (jobs.length >= limit) break;
    }
    return jobs;
  },
};
