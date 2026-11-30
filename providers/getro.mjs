// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities } from './_html_text.mjs';

const decode = decodeHtmlEntities;

function nextData(html) {
  const match = String(html || '').match(/<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    return JSON.parse(decode(match[1]));
  } catch {
    return null;
  }
}

function jobsFromData(data) {
  const state = data?.props?.pageProps?.initialState || {};
  return Array.isArray(state.jobs?.found) ? state.jobs.found : [];
}

function absoluteUrl(value, base) {
  if (!value) return '';
  try {
    return new URL(value, base).toString();
  } catch {
    return '';
  }
}

function money(cents, currency = 'USD') {
  const number = Number(cents);
  if (!Number.isFinite(number) || number <= 0) return '';
  const amount = Math.round(number / 100);
  const prefix = String(currency || 'USD').toUpperCase() === 'USD' ? '$' : `${String(currency).toUpperCase()} `;
  return `${prefix}${amount.toLocaleString('en-US')}`;
}

function compensation(job) {
  const currency = job.compensationCurrency || job.currency || 'USD';
  const min = money(job.compensationAmountMinCents, currency);
  const max = money(job.compensationAmountMaxCents, currency);
  if (min && max) return `${min} - ${max}`;
  return min || max || '';
}

function locationText(job) {
  const locations = Array.isArray(job.searchableLocations) ? job.searchableLocations.filter(Boolean) : [];
  const workMode = job.workMode ? String(job.workMode).replace(/_/g, ' ') : '';
  const stage = job.organization?.stage ? `Stage: ${job.organization.stage}` : '';
  const headCount = Number.isFinite(Number(job.organization?.headCount)) ? `${Number(job.organization.headCount)} employees` : '';
  return [...locations, workMode, stage, headCount].filter(Boolean).join('; ');
}

function description(job) {
  const org = job.organization || {};
  const tags = Array.isArray(org.industryTags) ? org.industryTags.slice(0, 5).join(', ') : '';
  return [org.name, tags].filter(Boolean).join(' / ');
}

function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

function intentHaystack(job) {
  const org = job.organization || {};
  const locations = Array.isArray(job.searchableLocations) ? job.searchableLocations : [];
  const tags = Array.isArray(org.industryTags) ? org.industryTags : [];
  return [
    job.title,
    org.name,
    job.workMode,
    job.description,
    job.shortDescription,
    job.department,
    job.team,
    ...locations,
    ...tags,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesAnyTerm(job, terms) {
  if (terms.length === 0) return true;
  const haystack = intentHaystack(job);
  return terms.some(term => haystack.includes(term.toLowerCase()));
}

function isAbortLikeError(err) {
  return err?.name === 'AbortError' || /aborted|abort|timeout|timed out/i.test(String(err?.message || err || ''));
}

async function fetchGetroHtml(ctx, url, opts) {
  try {
    return await ctx.fetchText(url, opts);
  } catch (err) {
    if (!isAbortLikeError(err)) throw err;
    return await ctx.fetchText(url, {
      ...opts,
      timeoutMs: Math.max(Number(opts?.timeoutMs || 0), 40_000),
    });
  }
}

/** @type {Provider} */
export default {
  id: 'getro',

  detect(entry) {
    if (entry.scan_method === 'getro' || entry.provider === 'getro') return { url: String(entry.url || entry.careers_url || '') };
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname.toLowerCase().startsWith('jobs.') && /^\/jobs(?:\/|$)/i.test(parsed.pathname)) {
        return { url };
      }
    } catch {
      return null;
    }
    return null;
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || '');
    if (!url) throw new Error(`getro: missing URL for ${entry.name}`);
    const limit = Number(entry.limit || entry.getro_limit || 25);
    const includeTerms = asList(entry.getro_include_terms || entry.include_terms);
    const excludeTerms = asList(entry.getro_exclude_terms || entry.exclude_terms);
    const html = await fetchGetroHtml(ctx, url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const data = nextData(html);
    const rows = jobsFromData(data);
    const seen = new Set();
    const jobs = [];
    for (const row of rows) {
      if (!matchesAnyTerm(row, includeTerms)) continue;
      if (excludeTerms.length > 0 && matchesAnyTerm(row, excludeTerms)) continue;
      const jobUrl = absoluteUrl(row.url, url);
      const title = String(row.title || '').trim();
      if (!jobUrl || !title || seen.has(jobUrl)) continue;
      seen.add(jobUrl);
      jobs.push({
        title,
        url: jobUrl,
        company: String(row.organization?.name || entry.name || 'Getro').trim(),
        location: locationText(row),
        compensation: compensation(row),
        description: description(row),
      });
      if (jobs.length >= limit) break;
    }
    return jobs;
  },
};
