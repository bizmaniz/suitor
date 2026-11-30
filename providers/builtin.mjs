// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const stripTags = htmlToPlainText;
const htmlDecode = decodeHtmlEntities;

const ALLOWED_BUILTIN_HOSTS = new Set([
  'builtin.com',
  'builtinaustin.com',
  'builtinboston.com',
  'builtinchicago.com',
  'builtincolorado.com',
  'builtinla.com',
  'builtinnyc.com',
  'builtinseattle.com',
  'builtinsf.com',
]);

function isAllowedBuiltInOrigin(parsed) {
  if (!parsed || parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  return ALLOWED_BUILTIN_HOSTS.has(host);
}

function builtInOriginFrom(value, fallback = 'https://builtin.com') {
  try {
    const parsed = new URL(String(value || ''));
    return isAllowedBuiltInOrigin(parsed) ? parsed.origin : fallback;
  } catch {
    return fallback;
  }
}

function isBuiltInJobsUrl(value) {
  try {
    const parsed = new URL(String(value || ''));
    return isAllowedBuiltInOrigin(parsed) && parsed.pathname.startsWith('/jobs');
  } catch {
    return false;
  }
}

function absoluteBuiltInUrl(url, baseOrigin = 'https://builtin.com') {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      return isAllowedBuiltInOrigin(parsed) ? `${parsed.origin}${parsed.pathname}` : '';
    } catch {
      return '';
    }
  }
  if (url.startsWith('/')) return `${baseOrigin}${url}`;
  return '';
}

function titleFromAnchorHtml(html) {
  const clean = stripTags(html);
  const marker = clean.match(/^(.+?)(?:\s+(Remote|Hybrid|On-Site|United States|USA|Atlanta|New York|San Francisco|Boston|Chicago|Denver)\b|$)/i);
  return (marker?.[1] || clean).trim();
}

function cardTextAround(html, start) {
  const before = html.lastIndexOf('<div', start);
  const after = html.indexOf('</div>', start + 200);
  if (before === -1 || after === -1) return '';
  return stripTags(html.slice(before, Math.min(after + 6, start + 4000)));
}

function inferLocation(text) {
  const match = String(text || '').match(/\b(Remote(?:\s*-\s*(?:US|USA|United States))?|United States|USA|Atlanta,?\s*GA|New York,?\s*NY|NYC|Brooklyn,?\s*NY|San Francisco,?\s*CA|SF,?\s*CA|Los Angeles,?\s*CA|LA,?\s*CA|Santa Monica,?\s*CA|Palo Alto,?\s*CA|Mountain View,?\s*CA|Sunnyvale,?\s*CA|San Mateo,?\s*CA|San Jose,?\s*CA|Oakland,?\s*CA|Berkeley,?\s*CA|Boston,?\s*MA|Chicago,?\s*IL|Denver,?\s*CO|Austin,?\s*TX|Dallas,?\s*TX|Seattle,?\s*WA|Washington,?\s*DC|Charlotte,?\s*NC|Raleigh,?\s*NC|Nashville,?\s*TN|Miami,?\s*FL)\b/i);
  return match ? match[0] : '';
}

function searchUrl(entry) {
  if (entry.url) return String(entry.url);
  const query = String(entry.search || entry.query || '').trim();
  if (!query) return '';
  const params = new URLSearchParams({ search: query });
  return `https://builtin.com/jobs?${params.toString()}`;
}

function companyFromDescription(description) {
  const text = stripTags(description);
  const match = text.match(/\bat\s+([A-Z][A-Za-z0-9&.,' -]{2,70}?)(?:\s+(?:provides|supports|will|is|drives|partners|owns|leads|requires|manages)\b|[.,;]|$)/);
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

function salaryFromText(text) {
  const normalized = htmlDecode(text)
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const amount = String.raw`\d[\dk.,]*(?:\s*[kK])?(?![A-Za-z])(?!(?:\s*(?:m|mm|b|bn|million|billion)\b))`;
  const money = String.raw`(?:\$|USD\s*)${amount}`;
  const period = String.raw`(?:\s*(?:\/\s*(?:yr|year)|per\s+year|annually))?`;
  const suffix = String.raw`(?:\s*(?:base(?:\s+salary)?|salary|OTE|total\s+comp(?:ensation)?|plus\s+bonus|plus\s+equity|and\s+equity|bonus\s+and\s+equity))*`;
  const match = normalized.match(new RegExp(`${money}${period}(?:\\s*(?:-|to)\\s*(?:\\$|USD\\s*)?${amount}${period})?${suffix}`, 'i'));
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

function asArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function ldTypes(item = {}) {
  return asArray(item?.['@type']).map(type => String(type || '').toLowerCase());
}

function isLdType(item = {}, type = '') {
  const needle = String(type || '').toLowerCase();
  return ldTypes(item).includes(needle);
}

function jsonLdNodes(parsed) {
  const nodes = [];
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    nodes.push(value);
    if (Array.isArray(value['@graph'])) value['@graph'].forEach(visit);
  };
  visit(parsed);
  return nodes;
}

function locationFromJsonLd(value) {
  const locations = asArray(value);
  const names = [];
  for (const location of locations) {
    if (!location) continue;
    if (typeof location === 'string') {
      names.push(stripTags(location));
      continue;
    }
    if (location.name) names.push(stripTags(location.name));
    const address = location.address || location.jobLocation?.address;
    if (typeof address === 'string') {
      names.push(stripTags(address));
    } else if (address && typeof address === 'object') {
      const parts = [
        address.addressLocality,
        address.addressRegion,
        address.addressCountry?.name || address.addressCountry,
      ].map(part => stripTags(part)).filter(Boolean);
      if (parts.length) names.push(parts.join(', '));
    }
  }
  return [...new Set(names.filter(Boolean))].join('; ');
}

function compensationFromJsonLd(baseSalary) {
  const salaries = asArray(baseSalary);
  for (const salary of salaries) {
    if (!salary || typeof salary !== 'object') continue;
    const value = salary.value || salary;
    const currency = stripTags(salary.currency || value.currency || 'USD');
    const min = value.minValue ?? value.value ?? value.amount;
    const max = value.maxValue;
    const unit = stripTags(value.unitText || salary.unitText || '');
    const fmt = amount => {
      const number = Number(String(amount).replace(/[^0-9.]/g, ''));
      if (!Number.isFinite(number) || number <= 0) return '';
      return `$${Math.round(number).toLocaleString('en-US')}`;
    };
    const left = fmt(min);
    const right = fmt(max);
    if (left && right && left !== right) return `${left} - ${right}${unit ? ` ${unit.toLowerCase()}` : ''}`;
    if (left) return `${left}${unit ? ` ${unit.toLowerCase()}` : ''}`;
    if (currency && typeof value === 'string') return salaryFromText(value);
  }
  return '';
}

function jobFromJobPosting(node = {}, entry = {}, baseOrigin = 'https://builtin.com') {
  const url = absoluteBuiltInUrl(String(node.url || node.sameAs || '').split('?')[0], baseOrigin);
  const title = stripTags(node.title || node.name || '');
  if (!url || !title) return null;
  const organization = node.hiringOrganization || node.employer || {};
  const company = stripTags(
    organization.name
    || organization.legalName
    || companyFromDescription(node.description || '')
    || entry.company
    || 'BuiltIn',
  );
  const location = locationFromJsonLd(node.jobLocation)
    || locationFromJsonLd(node.applicantLocationRequirements)
    || inferLocation(node.description || '');
  const compensation = compensationFromJsonLd(node.baseSalary) || salaryFromText(node.description || '');
  return {
    title,
    url,
    company,
    location,
    compensation,
    snippet: stripTags(node.description || ''),
  };
}

function passesBuiltInFilter(job, entry, extraText = '') {
  const includeTerms = entry.builtin_include_terms || entry.include_terms;
  const excludeTerms = entry.builtin_exclude_terms || entry.exclude_terms;
  return passesIncludeExclude([
    job.title,
    job.company,
    job.location,
    job.compensation,
    extraText,
  ].filter(Boolean).join(' '), includeTerms, excludeTerms);
}

function jobCards(html) {
  const starts = [...String(html || '').matchAll(/<div\b[^>]*id=["']job-card-\d+["'][^>]*>/gi)].map(match => match.index || 0);
  return starts.map((start, index) => {
    const end = starts[index + 1] || String(html || '').length;
    return String(html || '').slice(start, end);
  });
}

function jobsFromCards(html, entry, limit, baseOrigin = 'https://builtin.com') {
  const jobs = [];
  const seen = new Set();
  for (const card of jobCards(html)) {
    const titleMatch = card.match(/<a\b[^>]*data-id=["']job-card-title["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)
      || card.match(/<a\b[^>]*href=["']([^"']*\/job\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    const jobUrl = absoluteBuiltInUrl(htmlDecode(titleMatch?.[1] || '').split('?')[0], baseOrigin);
    const title = stripTags(titleMatch?.[2] || '');
    if (!jobUrl || !title || seen.has(jobUrl)) continue;
    const companyMatch = card.match(/<a\b[^>]*data-id=["']company-title["'][^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)
      || card.match(/<img\b[^>]*alt=["']([^"']+?)\s+Logo["'][^>]*>/i);
    const text = stripTags(card).replace(/[\u2012\u2013\u2014\u2212]/g, '-');
    const job = {
      title,
      url: jobUrl,
      company: stripTags(companyMatch?.[1] || '') || companyFromDescription(text) || entry.company || 'BuiltIn',
      location: inferLocation(text),
      compensation: salaryFromText(text),
      snippet: text,
    };
    if (!passesBuiltInFilter(job, entry, text)) continue;
    seen.add(jobUrl);
    jobs.push(job);
    if (jobs.length >= limit) break;
  }
  return jobs;
}

function jobsFromJsonLd(html, entry, limit, baseOrigin = 'https://builtin.com') {
  const jobs = [];
  const seen = new Set();
  for (const script of html.matchAll(/<script[^>]+type="application\/ld(?:\+|&#x2B;)json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    let parsed;
    try {
      parsed = JSON.parse(htmlDecode(script[1]));
    } catch {
      continue;
    }
    const nodes = jsonLdNodes(parsed);
    for (const posting of nodes.filter(item => isLdType(item, 'JobPosting'))) {
      const job = jobFromJobPosting(posting, entry, baseOrigin);
      if (!job || seen.has(job.url)) continue;
      if (!passesBuiltInFilter(job, entry, posting.description || '')) continue;
      seen.add(job.url);
      jobs.push(job);
      if (jobs.length >= limit) return jobs;
    }
    const lists = nodes.filter(item => Array.isArray(item?.itemListElement));
    for (const list of lists) {
      for (const element of list.itemListElement) {
        const url = absoluteBuiltInUrl(String(element?.url || '').split('?')[0], baseOrigin);
        const title = stripTags(element?.name || '');
        if (!url || !title || seen.has(url)) continue;
        const description = stripTags(element?.description || '');
        const job = {
          title,
          url,
          company: companyFromDescription(description) || entry.company || 'BuiltIn',
          location: inferLocation(description),
          compensation: salaryFromText(description),
          snippet: description,
        };
        if (!passesBuiltInFilter(job, entry, description)) continue;
        seen.add(url);
        jobs.push(job);
        if (jobs.length >= limit) return jobs;
      }
    }
  }
  return jobs;
}

/** @type {Provider} */
export default {
  id: 'builtin',

  detect(entry) {
    if (entry.scan_method === 'builtin' || entry.provider === 'builtin') return { url: searchUrl(entry) || 'https://builtin.com/jobs' };
    if (isBuiltInJobsUrl(entry.url)) return { url: String(entry.url) };
    return null;
  },

  async fetch(entry, ctx) {
    const url = searchUrl(entry);
    if (!url) throw new Error(`builtin: missing BuiltIn search URL for ${entry.name}`);
    const baseOrigin = builtInOriginFrom(url);
    const html = await ctx.fetchText(url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const limit = Number(entry.builtin_limit || entry.limit || 8);
    const cards = jobsFromCards(html, entry, limit, baseOrigin);
    if (cards.length) return cards;
    const structured = jobsFromJsonLd(html, entry, limit, baseOrigin);
    if (structured.length) return structured;
    const jobs = [];
    const seen = new Set();
    const re = /<a\b[^>]*href="([^"]*\/job\/[^"]+)"[^>]*>([\s\S]{0,1200})<\/a>/gi;
    for (const match of html.matchAll(re)) {
      const jobUrl = absoluteBuiltInUrl(htmlDecode(match[1]).split('?')[0], baseOrigin);
      if (!jobUrl || seen.has(jobUrl)) continue;
      const title = titleFromAnchorHtml(match[2]);
      if (!title || /\b(best|jobs|salary|hiring)\b/i.test(title)) continue;
      const text = cardTextAround(html, match.index || 0);
      const job = {
        title,
        url: jobUrl,
        company: entry.company || entry.name || 'BuiltIn',
        location: inferLocation(text),
        compensation: salaryFromText(text),
        snippet: text,
      };
      if (!passesBuiltInFilter(job, entry, text)) continue;
      seen.add(jobUrl);
      jobs.push(job);
      if (jobs.length >= limit) break;
    }
    return jobs;
  },
};
