// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

function accountSlug(entry) {
  if (entry.workable_account) return String(entry.workable_account).trim();
  const url = String(entry.careers_url || '').trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    if (host === 'apply.workable.com') {
      const slug = parsed.pathname.split('/').filter(Boolean)[0];
      return slug && slug !== 'api' ? decodeURIComponent(slug) : '';
    }
    if (host.endsWith('.workable.com')) {
      const sub = host.slice(0, -'.workable.com'.length);
      return sub && !sub.includes('.') && sub !== 'www' ? decodeURIComponent(sub) : '';
    }
  } catch {
    return '';
  }
  return '';
}

function listUrl(slug) {
  return `https://apply.workable.com/api/v3/accounts/${encodeURIComponent(slug)}/jobs`;
}

function locationText(job = {}) {
  if (job.location?.location_str) return job.location.location_str;
  const location = job.location || {};
  return [location.city, location.region, location.country].filter(Boolean).join(', ');
}

function jobUrl(job, slug) {
  if (job.url) return job.url;
  if (job.shortlink) return job.shortlink;
  if (job.shortcode) return `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(job.shortcode)}/`;
  if (job.id) return `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(String(job.id))}/`;
  return '';
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function haystack(job = {}) {
  return [
    job.title,
    locationText(job),
    job.department,
    job.function,
    job.employment_type,
    job.worktype,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesTerms(job, includeTerms, excludeTerms) {
  const text = haystack(job);
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'workable',

  detect(entry) {
    const slug = accountSlug(entry);
    return slug ? { url: listUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = accountSlug(entry);
    if (!slug) throw new Error(`workable: cannot derive account slug for ${entry.name}`);
    const maxPages = Number(entry.workable_max_pages || 10);
    const includeTerms = asTerms(entry.workable_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.workable_exclude_terms || entry.exclude_terms);
    const jobs = [];
    let token = null;

    for (let page = 0; page < maxPages; page++) {
      const body = JSON.stringify({
        query: entry.workable_query || '',
        token,
        department: [],
        location: [],
        worktype: [],
        remote: [],
      });
      const json = await ctx.fetchJson(listUrl(slug), {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          origin: 'https://apply.workable.com',
          referer: `https://apply.workable.com/${slug}/`,
        },
        body,
      });
      const results = Array.isArray(json?.results) ? json.results : [];
      jobs.push(...results.filter(job => matchesTerms(job, includeTerms, excludeTerms)));
      token = json?.nextPage || json?.next_page || json?.next;
      if (!results.length || !token) break;
    }

    return jobs.map(job => ({
      title: job.title || '',
      url: jobUrl(job, slug),
      company: entry.name,
      location: locationText(job),
    })).filter(job => job.title && job.url);
  },
};
