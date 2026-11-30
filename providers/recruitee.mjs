// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

function accountSlug(entry) {
  if (entry.recruitee_account) return String(entry.recruitee_account).replace(/\.recruitee\.com$/i, '').trim();
  const url = String(entry.careers_url || '').trim();
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:') return '';
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('.recruitee.com')) return '';
  const sub = host.slice(0, -'.recruitee.com'.length);
  return sub && !sub.includes('.') ? decodeURIComponent(sub) : '';
}

function apiUrl(slug) {
  return `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`;
}

function locationText(offer = {}) {
  const loc = offer.location || {};
  if (typeof loc === 'string') return loc;
  return [
    loc.city,
    loc.state,
    loc.country,
    offer.remote ? 'Remote' : '',
  ].filter(Boolean).join(', ');
}

function offerUrl(offer = {}, slug) {
  return offer.careers_url || offer.url || offer.web_url || (offer.slug ? `https://${slug}.recruitee.com/o/${offer.slug}` : '');
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function haystack(offer = {}, entry = {}) {
  return [
    offer.title,
    offer.name,
    entry.name,
    locationText(offer),
    offer.department,
    offer.employment_type,
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesTerms(offer, entry, includeTerms, excludeTerms) {
  const text = haystack(offer, entry);
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'recruitee',

  detect(entry) {
    const slug = accountSlug(entry);
    return slug ? { url: apiUrl(slug) } : null;
  },

  async fetch(entry, ctx) {
    const slug = accountSlug(entry);
    if (!slug) throw new Error(`recruitee: cannot derive account slug for ${entry.name}`);
    const json = await ctx.fetchJson(apiUrl(slug));
    const offers = Array.isArray(json) ? json : Array.isArray(json?.offers) ? json.offers : [];
    const includeTerms = asTerms(entry.recruitee_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.recruitee_exclude_terms || entry.exclude_terms);
    return offers.filter(offer => matchesTerms(offer, entry, includeTerms, excludeTerms)).map(offer => ({
      title: offer.title || offer.name || '',
      url: offerUrl(offer, slug),
      company: entry.name,
      location: locationText(offer),
    })).filter(job => job.title && job.url);
  },
};
