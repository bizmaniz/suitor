// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

function subdomain(entry) {
  if (entry.bamboohr_subdomain) return String(entry.bamboohr_subdomain).replace(/\.bamboohr\.com$/i, '').trim();
  const url = String(entry.careers_url || '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:') return '';
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('.bamboohr.com')) return '';
  const sub = host.slice(0, -'.bamboohr.com'.length);
  return sub && !sub.includes('.') ? decodeURIComponent(sub) : '';
}

function listUrl(slug) {
  return `https://${encodeURIComponent(slug)}.bamboohr.com/careers/list`;
}

function locationText(job = {}) {
  const loc = job.location || {};
  if (typeof loc === 'string') return loc;
  return [
    loc.city,
    loc.state,
    loc.country,
    job.locationLabel,
  ].filter(Boolean).join(', ');
}

function jobUrl(job = {}, slug) {
  if (job.url) return job.url;
  if (job.id) return `https://${slug}.bamboohr.com/careers/${encodeURIComponent(String(job.id))}`;
  return '';
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function haystack(job = {}, entry = {}) {
  return [
    job.jobOpeningName,
    job.title,
    entry.name,
    locationText(job),
    job.departmentLabel,
    job.department,
    job.employmentStatusLabel,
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
  id: 'bamboohr',

  detect(entry) {
    const slug = subdomain(entry);
    return slug ? { url: listUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = subdomain(entry);
    if (!slug) throw new Error(`bamboohr: cannot derive subdomain for ${entry.name}`);
    const json = await ctx.fetchJson(listUrl(slug));
    const jobs = Array.isArray(json) ? json : Array.isArray(json?.result) ? json.result : [];
    const includeTerms = asTerms(entry.bamboohr_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.bamboohr_exclude_terms || entry.exclude_terms);
    return jobs.filter(job => matchesTerms(job, entry, includeTerms, excludeTerms)).map(job => ({
      title: job.jobOpeningName || job.title || '',
      url: jobUrl(job, slug),
      company: entry.name,
      location: locationText(job),
    })).filter(job => job.title && job.url);
  },
};
