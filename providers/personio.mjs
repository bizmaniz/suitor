// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities } from './_html_text.mjs';

function feedUrl(entry) {
  if (entry.personio_xml) return String(entry.personio_xml);
  if (entry.personio_account) return `https://${encodeURIComponent(String(entry.personio_account))}.jobs.personio.com/xml`;
  const url = String(entry.careers_url || '').trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith('.jobs.personio.com') || host.endsWith('.jobs.personio.de')) {
      return `https://${host}/xml`;
    }
  } catch {
    return '';
  }
  return '';
}

function decodeEntities(value = '') {
  return decodeHtmlEntities(String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim();
}

function tag(block, name) {
  return decodeEntities(block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'))?.[1] || '');
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function matchesTerms(job, includeTerms, excludeTerms) {
  const text = [
    job.title,
    job.company,
    job.location,
  ].filter(Boolean).join(' ').toLowerCase();
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'personio',

  detect(entry) {
    const url = feedUrl(entry);
    return url ? { url } : null;
  },

  async fetch(entry, ctx) {
    const url = feedUrl(entry);
    if (!url) throw new Error(`personio: cannot derive XML feed URL for ${entry.name}`);
    const xml = await ctx.fetchText(url);
    const blocks = [...String(xml || '').matchAll(/<position[^>]*>([\s\S]*?)<\/position>/gi)].map(match => match[1]);
    const includeTerms = asTerms(entry.personio_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.personio_exclude_terms || entry.exclude_terms);
    return blocks.map(block => ({
      title: tag(block, 'name'),
      url: tag(block, 'jobUrl') || tag(block, 'url') || tag(block, 'link'),
      company: entry.name,
      location: [tag(block, 'office'), tag(block, 'city'), tag(block, 'country')].filter(Boolean).join(', '),
    })).map(job => ({
      ...job,
      url: /^https?:\/\//i.test(job.url) ? job.url : '',
    })).filter(job => job.title && job.url && matchesTerms(job, includeTerms, excludeTerms));
  },
};
