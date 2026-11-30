// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

function companySlug(entry) {
  if (entry.breezy_company) return String(entry.breezy_company).replace(/\.breezy\.hr$/i, '').trim();
  const url = String(entry.careers_url || '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:') return '';
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('.breezy.hr')) return '';
  const sub = host.slice(0, -'.breezy.hr'.length);
  return sub && !sub.includes('.') ? decodeURIComponent(sub) : '';
}

function apiUrl(slug) {
  return `https://${encodeURIComponent(slug)}.breezy.hr/json`;
}

function locationText(job = {}) {
  const location = job.location || {};
  if (typeof location === 'string') return location;
  return [
    location.name,
    location.city,
    location.state,
    location.country,
    job.remote ? 'Remote' : '',
  ].filter(Boolean).join(', ');
}

function jobUrl(job = {}, slug) {
  if (job.url) return job.url;
  if (job.hostedUrl) return job.hostedUrl;
  if (job.id) return `https://${slug}.breezy.hr/p/${encodeURIComponent(String(job.id))}`;
  return '';
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function haystack(job = {}, entry = {}) {
  return [
    job.name,
    job.title,
    entry.name,
    locationText(job),
    job.department,
    job.type,
    job.employment_type,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesTerms(job, entry, includeTerms, excludeTerms) {
  const text = haystack(job, entry);
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'breezy',

  detect(entry) {
    const slug = companySlug(entry);
    return slug ? { url: apiUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = companySlug(entry);
    if (!slug) throw new Error(`breezy: cannot derive company slug for ${entry.name}`);
    const json = await ctx.fetchJson(apiUrl(slug));
    const jobs = Array.isArray(json) ? json : Array.isArray(json?.jobs) ? json.jobs : [];
    const includeTerms = asTerms(entry.breezy_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.breezy_exclude_terms || entry.exclude_terms);
    return jobs.filter(job => matchesTerms(job, entry, includeTerms, excludeTerms)).map(job => ({
      title: job.name || job.title || '',
      url: jobUrl(job, slug),
      company: entry.name,
      location: locationText(job),
    })).filter(job => job.title && job.url);
  },
};
