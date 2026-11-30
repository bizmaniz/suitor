// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

function companyUid(entry) {
  return String(entry.comeet_uid || entry.comeet_company_uid || '').trim();
}

function apiUrl(uid) {
  return `https://www.comeet.com/jobs-api/2.0/company/${encodeURIComponent(uid)}/positions?details=true`;
}

function locationText(position = {}) {
  const loc = position.location || {};
  if (typeof loc === 'string') return loc;
  return [
    loc.name,
    loc.city,
    loc.state,
    loc.country,
    position.remote ? 'Remote' : '',
  ].filter(Boolean).join(', ');
}

function positionUrl(position = {}) {
  return position.url || position.hostedUrl || position.apply_url || position.position_url || '';
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function haystack(position = {}, entry = {}) {
  return [
    position.name,
    position.title,
    entry.name,
    locationText(position),
    position.department,
    position.employment_type,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesTerms(position, entry, includeTerms, excludeTerms) {
  const text = haystack(position, entry);
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'comeet',

  detect(entry) {
    const uid = companyUid(entry);
    return uid ? { url: apiUrl(uid) } : null;
  },

  async fetch(entry, ctx) {
    const uid = companyUid(entry);
    if (!uid) throw new Error(`comeet: requires comeet_uid or comeet_company_uid for ${entry.name}`);
    const json = await ctx.fetchJson(apiUrl(uid));
    const positions = Array.isArray(json) ? json : Array.isArray(json?.positions) ? json.positions : [];
    const includeTerms = asTerms(entry.comeet_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.comeet_exclude_terms || entry.exclude_terms);
    return positions.filter(position => matchesTerms(position, entry, includeTerms, excludeTerms)).map(position => ({
      title: position.name || position.title || '',
      url: positionUrl(position),
      company: entry.name,
      location: locationText(position),
    })).filter(job => job.title && job.url);
  },
};
