// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */
import { stripTags } from './_compensation.mjs';
import { asList, matchesAnyTerm } from './_filters.mjs';

function isHostOrSubdomain(hostname, domain) {
  const host = String(hostname || '').toLowerCase();
  const expected = String(domain || '').toLowerCase();
  return host === expected || host.endsWith(`.${expected}`);
}

function assertPinpointUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`pinpoint: invalid URL: ${url}`);
  }
  if (parsed.protocol !== 'https:') throw new Error(`pinpoint: URL must use HTTPS: ${url}`);
  if (!isHostOrSubdomain(parsed.hostname, 'pinpointhq.com')) {
    throw new Error(`pinpoint: untrusted hostname "${parsed.hostname}" - must be a pinpointhq.com host`);
  }
  return parsed;
}

function slugFromEntry(entry = {}, { strict = false } = {}) {
  if (entry.pinpoint_subdomain) return String(entry.pinpoint_subdomain).replace(/\.pinpointhq\.com$/i, '').trim();
  const raw = String(entry.api || entry.careers_url || '').trim();
  if (!raw) return '';
  let parsed;
  if (strict) {
    parsed = assertPinpointUrl(raw);
  } else {
    try {
      parsed = new URL(raw);
    } catch {
      return '';
    }
    if (parsed.protocol !== 'https:' || !isHostOrSubdomain(parsed.hostname, 'pinpointhq.com')) return '';
  }
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('.pinpointhq.com')) return '';
  const slug = host.slice(0, -'.pinpointhq.com'.length);
  return /^[a-z0-9-]+$/i.test(slug) ? slug : '';
}

function apiUrl(slug) {
  return `https://${encodeURIComponent(slug)}.pinpointhq.com/postings.json`;
}

function jobUrl(job = {}, slug = '') {
  const raw = String(job.url || job.apply_url || job.public_url || job.path || '').trim();
  if (!raw && job.id) return `https://${encodeURIComponent(slug)}.pinpointhq.com/postings/${encodeURIComponent(String(job.id))}`;
  if (!raw) return '';
  if (/^https:\/\//i.test(raw)) return raw;
  return new URL(raw.startsWith('/') ? raw : `/${raw}`, `https://${slug}.pinpointhq.com`).toString();
}

function locationText(job = {}) {
  const location = job.location || {};
  const parts = [
    typeof location === 'string' ? location : location.name,
    typeof location === 'string' ? '' : location.city,
    typeof location === 'string' ? '' : location.province,
    typeof location === 'string' ? '' : location.country,
    job.workplace_type_text || job.workplace_type,
  ].filter(Boolean);
  return Array.from(new Set(parts.map(item => String(item).trim()).filter(Boolean))).join(', ');
}

function compensationText(job = {}) {
  if (job.compensation_visible === false) return '';
  const explicit = String(job.compensation || '').trim();
  if (explicit) return explicit;
  const min = Number(job.compensation_minimum || 0);
  const max = Number(job.compensation_maximum || 0);
  if (!min && !max) return '';
  const currency = String(job.compensation_currency || '').trim().toUpperCase();
  const frequency = String(job.compensation_frequency || '').trim();
  const prefix = currency === 'USD' ? '$' : currency ? `${currency} ` : '';
  const range = min && max
    ? `${prefix}${min.toLocaleString('en-US')} - ${prefix}${max.toLocaleString('en-US')}`
    : `${prefix}${(min || max).toLocaleString('en-US')}`;
  return frequency ? `${range} / ${frequency}` : range;
}

function jobText(job = {}, entry = {}) {
  return [
    job.title,
    entry.name,
    locationText(job),
    compensationText(job),
    job.employment_type_text || job.employment_type,
    job.reporting_to,
    job.job?.department?.name,
    stripTags(job.description || ''),
    stripTags(job.key_responsibilities || ''),
    stripTags(job.skills_knowledge_expertise || ''),
    stripTags(job.benefits || ''),
  ].filter(Boolean).join(' ');
}

function matchesConfiguredTerms(job = {}, entry = {}) {
  const includes = asList(entry.pinpoint_include_terms || entry.include_terms);
  const excludes = asList(entry.pinpoint_exclude_terms || entry.exclude_terms);
  const text = jobText(job, entry);
  if (includes.length && !matchesAnyTerm(text, includes)) return false;
  if (excludes.length && matchesAnyTerm(text, excludes)) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'pinpoint',

  detect(entry) {
    const slug = slugFromEntry(entry, { strict: false });
    return slug ? { url: apiUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = slugFromEntry(entry, { strict: true });
    if (!slug) throw new Error(`pinpoint: cannot derive company subdomain for ${entry.name}`);
    const url = apiUrl(slug);
    assertPinpointUrl(url);
    const json = await ctx.fetchJson(url, { headers: { accept: 'application/json' } });
    const jobs = Array.isArray(json?.data) ? json.data : Array.isArray(json?.postings) ? json.postings : Array.isArray(json?.jobs) ? json.jobs : [];
    return jobs
      .filter(job => matchesConfiguredTerms(job, entry))
      .map(job => ({
        title: String(job.title || '').trim(),
        url: jobUrl(job, slug),
        company: entry.name,
        location: locationText(job),
        compensation: compensationText(job),
      }))
      .filter(job => job.title && job.url);
  },
};
