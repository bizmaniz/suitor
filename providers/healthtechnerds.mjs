// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { passesIncludeExclude } from './_filters.mjs';

const BOARD_URL = 'https://jobs.healthtechnerds.com/';
const DATA_URL = 'https://jobs.healthtechnerds.com/data/transformed_job_data.json';

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function publicUrl(value) {
  const url = clean(value);
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (parsed.hostname.toLowerCase() === 'healthtechnerds.slack.com') return '';
    return url;
  } catch {
    return '';
  }
}

function isRemote(data) {
  return /remote/i.test(`${data?.location || ''} ${data?.location_type || ''}`);
}

function location(jobData) {
  const parts = [
    jobData?.location,
    jobData?.state,
    jobData?.country,
    jobData?.location_type,
    jobData?.role_type,
    jobData?.experience_level ? `${jobData.experience_level} experience` : '',
  ].map(clean).filter(Boolean);
  return [...new Set(parts)].join('; ');
}

function description(jobData, row) {
  const parts = [
    jobData?.company_description,
    jobData?.job_description,
    jobData?.function ? `Function: ${jobData.function}` : '',
    jobData?.keywords_list ? `Keywords: ${jobData.keywords_list}` : '',
    row?.message_date ? `Shared: ${row.message_date}` : '',
  ].map(clean).filter(Boolean);
  return parts.join(' / ');
}

/** @type {Provider} */
export default {
  id: 'healthtechnerds',

  detect(entry) {
    if (entry.scan_method === 'healthtechnerds' || entry.provider === 'healthtechnerds') {
      return { url: String(entry.url || entry.data_url || DATA_URL) };
    }
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      return parsed.hostname.toLowerCase() === 'jobs.healthtechnerds.com' ? { url: DATA_URL } : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const url = String(entry.data_url || entry.url || DATA_URL);
    const limit = Number(entry.healthtechnerds_limit || entry.limit || 40);
    const json = await ctx.fetchJson(url, {
      headers: {
        accept: 'application/json',
        referer: String(entry.careers_url || BOARD_URL),
        'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
      },
      timeoutMs: 25_000,
    });
    const rows = Array.isArray(json?.job_postings) ? json.job_postings : [];
    const seen = new Set();
    const jobs = [];
    const includeTerms = entry.healthtechnerds_include_terms || entry.include_terms;
    const excludeTerms = entry.healthtechnerds_exclude_terms || entry.exclude_terms;
    for (const row of rows) {
      const data = row?.job_data || {};
      if (entry.healthtechnerds_remote_only && !isRemote(data)) continue;
      const urlOut = publicUrl(row?.job_url);
      const title = clean(data.job_title);
      const company = clean(data.company_name) || entry.name || 'Health Tech Nerds';
      if (!urlOut || !title || seen.has(urlOut)) continue;
      const locationText = location(data);
      const descriptionText = description(data, row);
      if (!passesIncludeExclude([title, company, locationText, descriptionText].join(' '), includeTerms, excludeTerms)) continue;
      seen.add(urlOut);
      jobs.push({
        title,
        url: urlOut,
        company,
        location: locationText,
        compensation: clean(data.salary),
        description: descriptionText,
      });
      if (jobs.length >= limit) return jobs;
    }
    return jobs;
  },
};
