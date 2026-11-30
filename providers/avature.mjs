// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';

function baseUrl(entry = {}) {
  const explicit = String(entry.avature_base_url || '').trim();
  if (explicit) return explicit.replace(/\/$/, '');
  const url = String(entry.careers_url || '').trim();
  const match = url.match(/^(https?:\/\/[^/]+\/[^?#]*?\/careers)(?:[/?#]|$)/i);
  if (match) return match[1].replace(/\/$/, '');
  return '';
}

function searchTexts(entry = {}) {
  if (Array.isArray(entry.avature_search_texts) && entry.avature_search_texts.length) {
    return entry.avature_search_texts.map(String).map(s => s.trim()).filter(Boolean);
  }
  if (entry.avature_search_text) return [String(entry.avature_search_text).trim()].filter(Boolean);
  return ['Chief of Staff', 'Strategic Operations', 'Business Operations'];
}

function asTerms(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
  return [];
}

function stripHtml(value = '') {
  return htmlToPlainText(String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))
    .replace(/[\u2013\u2014]/g, '-');
}

function absoluteUrl(href = '', base = '') {
  try {
    return new URL(decodeHtmlEntities(href), base).toString();
  } catch {
    return '';
  }
}

function searchUrl(base, query, offset = 0, perPage = 10) {
  const url = new URL(`${base}/SearchJobs`);
  url.searchParams.set('search', query);
  url.searchParams.set('sort', 'relevancy');
  url.searchParams.set('jobRecordsPerPage', String(perPage));
  if (offset > 0) url.searchParams.set('jobOffset', String(offset));
  return url.toString();
}

function parseTotal(html = '') {
  const match = html.match(/jobListTotalRecords[^>]*>\s*(\d+)/i);
  return match ? Number(match[1]) : 0;
}

function parseArticles(html = '', base = '', companyName = '') {
  return [...html.matchAll(/<article\b[\s\S]*?<\/article>/gi)]
    .map(match => match[0])
    .filter(article => /article--result/i.test(article))
    .map(article => {
      const link = article.match(/<a\b[^>]*href="([^"]+)"[^>]*class="link"[^>]*>([\s\S]*?)<\/a>/i)
        || article.match(/<a\b[^>]*class="link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!link) return null;
      const spans = [...article.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)]
        .map(span => stripHtml(span[1]))
        .filter(Boolean);
      const title = stripHtml(link[2]);
      const url = absoluteUrl(link[1], base);
      const location = spans.slice(2).join(' | ') || spans.at(-1) || '';
      return {
        title,
        url,
        company: companyName,
        location,
      };
    })
    .filter(Boolean);
}

function matchesTerms(job, includeTerms, excludeTerms) {
  const text = [job.title, job.company, job.location].filter(Boolean).join(' ').toLowerCase();
  if (includeTerms.length && !includeTerms.some(term => text.includes(term))) return false;
  if (excludeTerms.length && excludeTerms.some(term => text.includes(term))) return false;
  return true;
}

/** @type {Provider} */
export default {
  id: 'avature',

  detect(entry) {
    const base = baseUrl(entry);
    return base ? { url: `${base}/SearchJobs` } : null;
  },

  async fetch(entry, ctx) {
    const base = baseUrl(entry);
    if (!base) throw new Error(`avature: cannot derive base careers URL for ${entry.name}`);
    const perPage = Math.min(Math.max(Number(entry.avature_records_per_page || 10), 1), 50);
    const maxPages = Math.min(Math.max(Number(entry.avature_max_pages || 1), 1), 10);
    const includeTerms = asTerms(entry.avature_include_terms || entry.include_terms);
    const excludeTerms = asTerms(entry.avature_exclude_terms || entry.exclude_terms);
    const seen = new Set();
    const jobs = [];

    for (const query of searchTexts(entry)) {
      for (let page = 0; page < maxPages; page++) {
        const offset = page * perPage;
        const html = await ctx.fetchText(searchUrl(base, query, offset, perPage), {
          headers: {
            accept: 'text/html,application/xhtml+xml',
          },
        });
        const parsed = parseArticles(html, base, entry.name);
        for (const job of parsed) {
          if (!job?.title || !job?.url || seen.has(job.url)) continue;
          seen.add(job.url);
          if (!matchesTerms(job, includeTerms, excludeTerms)) continue;
          jobs.push(job);
        }
        const total = parseTotal(html);
        if (!parsed.length || offset + parsed.length >= total) break;
      }
    }

    return jobs;
  },
};
