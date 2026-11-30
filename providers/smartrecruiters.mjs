// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

function companySlug(entry) {
  if (entry.smartrecruiters_company) return String(entry.smartrecruiters_company).trim();
  const url = String(entry.careers_url || '').trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    if (host !== 'careers.smartrecruiters.com' && host !== 'jobs.smartrecruiters.com') return '';
    const slug = parsed.pathname.split('/').filter(Boolean)[0];
    return slug ? decodeURIComponent(slug) : '';
  } catch {
    return '';
  }
}

function apiUrl(slug, offset = 0, limit = 100) {
  return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=${limit}&offset=${offset}`;
}

function postingUrl(item, slug) {
  if (item.postingUrl) return item.postingUrl;
  if (item.id) return `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(item.id)}`;
  return '';
}

function locationText(location = {}) {
  const base = location.fullLocation
    || [location.city, location.region, location.country].filter(Boolean).join(', ');
  return [base, location.remote ? 'Remote' : ''].filter(Boolean).join(' - ');
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function haystack(item = {}) {
  return [
    item.name,
    item.company?.name,
    locationText(item.location),
    item.department?.label,
    item.function?.label,
    item.industry?.label,
    item.typeOfEmployment?.label,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesTerms(item, includeTerms, excludeTerms) {
  const text = haystack(item);
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'smartrecruiters',

  detect(entry) {
    const slug = companySlug(entry);
    return slug ? { url: apiUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = companySlug(entry);
    if (!slug) throw new Error(`smartrecruiters: cannot derive company slug for ${entry.name}`);
    const limit = Number(entry.smartrecruiters_limit || 100);
    const maxPages = Number(entry.smartrecruiters_max_pages || 3);
    const includeTerms = asTerms(entry.smartrecruiters_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.smartrecruiters_exclude_terms || entry.exclude_terms);
    const jobs = [];
    let fetched = 0;

    for (let page = 0; page < maxPages; page++) {
      const json = await ctx.fetchJson(apiUrl(slug, page * limit, limit));
      const content = Array.isArray(json?.content) ? json.content : [];
      fetched += content.length;
      jobs.push(...content.filter(item => matchesTerms(item, includeTerms, excludeTerms)));
      if (!content.length || fetched >= Number(json?.totalFound || 0)) break;
    }

    return jobs.map(item => ({
      title: item.name || '',
      url: postingUrl(item, slug),
      company: item.company?.name || entry.name,
      location: locationText(item.location),
    })).filter(job => job.title && job.url);
  },
};
