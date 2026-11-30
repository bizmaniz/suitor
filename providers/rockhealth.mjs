// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';
import { passesIncludeExclude } from './_filters.mjs';

const JOBS_URL = 'https://rockhealthcapital.com/job-board/';
const decode = decodeHtmlEntities;
const stripTags = htmlToPlainText;

function isHostOrSubdomain(hostname, domain) {
  const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
  const expected = String(domain || '').toLowerCase();
  return host === expected || host.endsWith(`.${expected}`);
}

function absoluteUrl(href, base = JOBS_URL) {
  if (!href) return '';
  try {
    return new URL(decode(href), base).toString();
  } catch {
    return '';
  }
}

function field(block, className) {
  const rx = new RegExp(`<div\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/div>`, 'i');
  const match = String(block || '').match(rx);
  return match ? stripTags(match[1]) : '';
}

function companyBlocks(html) {
  return [...String(html || '').matchAll(/<div\b[^>]*class=["']company["'][^>]*>([\s\S]*?)(?=<div\b[^>]*class=["']company["']|<style\b|$)/gi)]
    .map(match => match[0]);
}

function jobAnchors(block) {
  return [...String(block || '').matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\bjob\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map(match => ({ href: match[1], block: match[2] }));
}

function description(block) {
  return field(block, 'dp_field_description');
}

/** @type {Provider} */
export default {
  id: 'rockhealth',

  detect(entry) {
    if (entry.scan_method === 'rockhealth' || entry.provider === 'rockhealth') return { url: String(entry.url || entry.careers_url || JOBS_URL) };
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      return isHostOrSubdomain(parsed.hostname, 'rockhealthcapital.com') && parsed.pathname.toLowerCase().startsWith('/job-board')
        ? { url }
        : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || JOBS_URL);
    const limit = Number(entry.rockhealth_limit || entry.limit || 25);
    let html;
    try {
      html = await ctx.fetchText(url, {
        headers: {
          accept: 'text/html',
          'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
        },
        timeoutMs: 25_000,
      });
    } catch (err) {
      if ([502, 503, 504].includes(Number(err?.status))) return [];
      throw err;
    }

    const seen = new Set();
    const jobs = [];
    const includeTerms = entry.rockhealth_include_terms || entry.include_terms;
    const excludeTerms = entry.rockhealth_exclude_terms || entry.exclude_terms;
    for (const companyBlock of companyBlocks(html)) {
      const company = field(companyBlock, 'dp_field_title') || entry.name || 'Rock Health';
      const desc = description(companyBlock);
      for (const job of jobAnchors(companyBlock)) {
        const jobUrl = absoluteUrl(job.href, url);
        const title = field(job.block, 'dp_field_job_title');
        if (!jobUrl || !title || seen.has(jobUrl)) continue;
        const location = field(job.block, 'dp_field_job_location');
        if (!passesIncludeExclude([title, company, location, desc].join(' '), includeTerms, excludeTerms)) continue;
        seen.add(jobUrl);
        jobs.push({
          title,
          url: jobUrl,
          company,
          location,
          description: desc,
        });
        if (jobs.length >= limit) return jobs;
      }
    }
    return jobs;
  },
};
