// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const stripTags = htmlToPlainText;

function baseUrl(entry) {
  const raw = String(entry.niceboard_base_url || entry.careers_url || entry.url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return '';
  }
}

function categorySlug(entry) {
  if (entry.niceboard_category) return String(entry.niceboard_category).trim();
  const url = String(entry.careers_url || entry.url || '');
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/category\/([^/?#]+)/i);
    return match ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

function apiUrl(entry) {
  const base = baseUrl(entry);
  if (!base) return '';
  const params = new URLSearchParams({
    jobtype: '[]',
    category: JSON.stringify(categorySlug(entry) ? [categorySlug(entry)] : []),
    secondary_category: '[]',
    company: 'all',
    city: '[]',
    state: '[]',
    country: '[]',
    remote_ok: entry.niceboard_remote_ok ? 'true' : 'false',
    remote_only: entry.niceboard_remote_only ? 'true' : 'false',
    tags: '[]',
    salary_timeframe: '',
    salary_min: '',
    salary_max: '',
    custom_fields: '{}',
    keyword: String(entry.niceboard_keyword || ''),
    limit: String(Number(entry.niceboard_limit || entry.limit || 30)),
    page: String(Number(entry.niceboard_page || 1)),
    sortby: String(entry.niceboard_sortby || ''),
  });
  return `${base}/api/jobs?${params.toString()}`;
}

function jobUrl(job, base) {
  const id = String(job?.id || '').trim();
  const slug = String(job?.slug || '').trim();
  const companySlug = String(job?.company_slug || job?.company?.slug || '').trim();
  if (!id || !slug) return String(job?.apply_url || '').trim();
  const suffix = companySlug ? `${id}-${slug}-${companySlug}` : `${id}-${slug}`;
  return `${base}/job/${suffix}`;
}

function compensation(job) {
  const min = Number(job?.salary_min);
  const max = Number(job?.salary_max);
  if (!Number.isFinite(min) && !Number.isFinite(max)) return '';
  const prefix = String(job?.salary_currency || 'USD').toUpperCase() === 'USD' ? '$' : `${String(job?.salary_currency).toUpperCase()} `;
  const fmt = (value) => `${prefix}${Math.round(value).toLocaleString('en-US')}`;
  const range = Number.isFinite(min) && Number.isFinite(max)
    ? `${fmt(min)} - ${fmt(max)}`
    : Number.isFinite(min) ? fmt(min) : fmt(max);
  const timeframe = String(job?.salary_timeframe || '').replace(/ly$/i, '').trim();
  return timeframe ? `${range} ${timeframe}` : range;
}

function location(job) {
  const parts = [];
  if (job?.location_name) parts.push(String(job.location_name));
  if (job?.is_remote) {
    if (job.remote_only) {
      parts.push(job.remote_required_location ? `Remote only: ${job.remote_required_location}` : 'Remote only');
    } else {
      parts.push(job.remote_required_location ? `Hybrid: ${job.remote_required_location}` : 'Hybrid');
    }
  }
  if (job?.jobtype?.name) parts.push(String(job.jobtype.name));
  if (job?.secondary_category?.name) parts.push(String(job.secondary_category.name));
  return parts.filter(Boolean).join('; ');
}

/** @type {Provider} */
export default {
  id: 'niceboard',

  detect(entry) {
    if (entry.scan_method === 'niceboard' || entry.provider === 'niceboard') return { url: apiUrl(entry) || String(entry.url || entry.careers_url || '') };
    return null;
  },

  async fetch(entry, ctx) {
    const base = baseUrl(entry);
    const url = apiUrl(entry);
    if (!base || !url) throw new Error(`niceboard: missing URL for ${entry.name}`);
    const json = await ctx.fetchJson(url, {
      headers: {
        accept: 'application/json',
        referer: String(entry.careers_url || entry.url || base),
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const rows = Array.isArray(json?.jobs) ? json.jobs : [];
    const seen = new Set();
    const jobs = [];
    const includeTerms = entry.niceboard_include_terms || entry.include_terms;
    const excludeTerms = entry.niceboard_exclude_terms || entry.exclude_terms;
    for (const row of rows) {
      const title = String(row?.title || '').trim();
      const outUrl = jobUrl(row, base);
      if (!title || !outUrl || seen.has(outUrl)) continue;
      const company = String(row?.company_name || row?.company?.name || entry.name || 'Niceboard').trim();
      const locationText = location(row);
      const compensationText = compensation(row);
      const descriptionText = stripTags(row?.description_html || row?.company?.tagline || '');
      if (!passesIncludeExclude([title, company, locationText, compensationText, descriptionText].join(' '), includeTerms, excludeTerms)) continue;
      seen.add(outUrl);
      jobs.push({
        title,
        url: outUrl,
        company,
        location: locationText,
        compensation: compensationText,
        description: descriptionText,
      });
    }
    return jobs;
  },
};
