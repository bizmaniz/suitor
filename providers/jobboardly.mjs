// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const DEFAULT_URL = 'https://jobs.heyhealthtech.com/';
const decode = decodeHtmlEntities;
const stripTags = htmlToPlainText;

function absoluteUrl(href, base = DEFAULT_URL) {
  if (!href) return '';
  try {
    return new URL(decode(href), base).toString();
  } catch {
    return '';
  }
}

function cardBlocks(html) {
  return [...String(html || '').matchAll(/<a\b[^>]*class=["'][^"']*\bblock\b[^"']*\brounded-xl\b[^"']*\bborder\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map(match => ({ href: match[1], block: match[2] }));
}

function firstTag(block, tag) {
  const rx = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = String(block || '').match(rx);
  return match ? stripTags(match[1]) : '';
}

function companyName(block) {
  const imgAlt = String(block || '').match(/<img\b[^>]*alt=["']([^"']+)["'][^>]*>/i)?.[1] || '';
  const fromAlt = decode(imgAlt)
    .replace(/\s+logo\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (fromAlt && !/job board/i.test(fromAlt)) return fromAlt;
  const paragraphs = [...String(block || '').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(match => stripTags(match[1]));
  return paragraphs.find(Boolean) || '';
}

function compensation(block) {
  const text = stripTags(block);
  const match = text.match(/\$[\d,]+(?:\.\d+)?\s*-\s*\$[\d,]+(?:\.\d+)?\s*(?:USD|CAD|EUR|GBP)?\s*(?:yearly|annually|annual|\/yr|per year)?/i)
    || text.match(/\$[\d,]+(?:\.\d+)?\s*(?:USD|CAD|EUR|GBP)?\s*(?:yearly|annually|annual|\/yr|per year)?/i);
  return match ? match[0].replace(/\s+/g, ' ').trim() : '';
}

function location(block, title, company) {
  const paragraphs = [...String(block || '').matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(match => stripTags(match[1]))
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const item of paragraphs) {
    const clean = item.replace(/\s+/g, ' ').trim();
    if (!clean || clean === title || clean === company) continue;
    if (/^\d+\s+(minute|hour|day|week|month|year)s?$/i.test(clean)) continue;
    if (/^\d+\s+(minute|hour|day|week|month|year)s?\s+ago$/i.test(clean)) continue;
    if (/post(ed)?\s+a\s+job/i.test(clean)) continue;
    if (/^\$[\d,]/.test(clean)) continue;
    if (seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
  }
  return out.join('; ');
}

/** @type {Provider} */
export default {
  id: 'jobboardly',

  detect(entry) {
    if (entry.scan_method === 'jobboardly' || entry.provider === 'jobboardly') {
      return { url: String(entry.url || entry.careers_url || DEFAULT_URL) };
    }
    return null;
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || DEFAULT_URL);
    const limit = Number(entry.jobboardly_limit || entry.limit || 25);
    const html = await ctx.fetchText(url, {
      headers: {
        accept: 'text/html',
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });

    const seen = new Set();
    const jobs = [];
    const includeTerms = entry.jobboardly_include_terms || entry.include_terms;
    const excludeTerms = entry.jobboardly_exclude_terms || entry.exclude_terms;
    for (const card of cardBlocks(html)) {
      const jobUrl = absoluteUrl(card.href, url);
      const title = firstTag(card.block, 'h3');
      const company = companyName(card.block) || entry.name || 'JobBoardly';
      if (!jobUrl || !title || seen.has(jobUrl)) continue;
      const locationText = location(card.block, title, company);
      const compensationText = compensation(card.block);
      if (!passesIncludeExclude([title, company, locationText, compensationText, stripTags(card.block)].join(' '), includeTerms, excludeTerms)) continue;
      seen.add(jobUrl);
      jobs.push({
        title,
        url: jobUrl,
        company,
        location: locationText,
        compensation: compensationText,
      });
      if (jobs.length >= limit) return jobs;
    }
    return jobs;
  },
};
