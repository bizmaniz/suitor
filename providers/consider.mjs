// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities } from './_html_text.mjs';

const decode = decodeHtmlEntities;

function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

function boardFromHtml(html, fallbackUrl = '') {
  const text = String(html || '');
  const boardMatch = text.match(/"board"\s*:\s*\{\s*"id"\s*:\s*"([^"]+)"\s*,\s*"isParent"\s*:\s*(true|false)/i);
  if (boardMatch) return { id: decode(boardMatch[1]), isParent: boardMatch[2] === 'true' };

  const fixedMatch = text.match(/"fixedBoard"\s*:\s*"([^"]+)"/i);
  if (fixedMatch) return { id: decode(fixedMatch[1]), isParent: true };

  const host = (() => {
    try {
      return new URL(fallbackUrl).hostname;
    } catch {
      return '';
    }
  })();
  const slug = host.match(/^jobs\.([^./]+)/i)?.[1];
  return slug ? { id: slug, isParent: true } : null;
}

function endpointFor(url) {
  try {
    return new URL('/api-boards/search-jobs', url).toString();
  } catch {
    return '';
  }
}

function absoluteUrl(value, base) {
  if (!value) return '';
  try {
    return new URL(value, base).toString();
  } catch {
    return '';
  }
}

function textFromMaybeObject(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'object') {
    return String(value.name || value.label || value.value || value.title || '').trim();
  }
  return String(value).trim();
}

function listText(value) {
  if (!Array.isArray(value)) return textFromMaybeObject(value);
  return value.map(textFromMaybeObject).filter(Boolean).join('; ');
}

function salaryPeriodText(value) {
  const raw = textFromMaybeObject(value).toLowerCase();
  if (!raw) return '';
  if (/^(year|yr|annual|annually)$/i.test(raw)) return 'annual';
  if (/^(month|mo|monthly)$/i.test(raw)) return 'monthly';
  if (/^(hour|hr|hourly)$/i.test(raw)) return 'hourly';
  return textFromMaybeObject(value);
}

function salaryText(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value !== 'object') return '';
  const rawMin = value.min ?? value.minimum ?? value.low ?? value.amountMin ?? value.minValue ?? value.from;
  const rawMax = value.max ?? value.maximum ?? value.high ?? value.amountMax ?? value.maxValue ?? value.to;
  const unit = salaryPeriodText(value.timeframe || value.period || value.interval);
  const currency = textFromMaybeObject(value.currency).toUpperCase();
  const prefix = !currency || currency === 'USD' ? '$' : `${currency} `;
  const format = raw => {
    const number = Number(raw);
    if (!Number.isFinite(number) || number <= 0) return '';
    const amount = number >= 1000 ? Math.round(number) : number;
    return `${prefix}${amount.toLocaleString('en-US')}`;
  };
  const min = format(rawMin);
  const max = format(rawMax);
  const range = min && max ? `${min} - ${max}` : min || max;
  return [range, unit].filter(Boolean).join(' ');
}

function rowHaystack(row) {
  return [
    row.title,
    row.companyName,
    row.companyDomain,
    row.description,
    listText(row.departments),
    listText(row.jobTypes),
    listText(row.jobFunctions),
    listText(row.skills),
    listText(row.requiredSkills),
    listText(row.preferredSkills),
    listText(row.considerLevels),
    listText(row.stages),
    listText(row.markets),
    listText(row.locations),
    listText(row.normalizedLocations),
  ].filter(Boolean).join(' ').toLowerCase();
}

function matchesAnyTerm(row, terms) {
  if (terms.length === 0) return true;
  const haystack = rowHaystack(row);
  return terms.some(term => haystack.includes(term.toLowerCase()));
}

function matchesTitleTerm(row, terms) {
  if (terms.length === 0) return true;
  const title = String(row?.title || '').toLowerCase();
  return terms.some(term => title.includes(term.toLowerCase()));
}

function locationText(row) {
  const locations = listText(row.locations) || listText(row.normalizedLocations);
  const remote = row.remote === true ? 'Remote' : '';
  const headcount = row.companyStaffCount ? `${row.companyStaffCount} employees` : '';
  const stages = listText(row.stages);
  return [locations, remote, stages, headcount].filter(Boolean).join('; ');
}

function description(row) {
  const markets = listText(row.markets);
  const functions = listText(row.jobFunctions);
  return [row.companyName, markets, functions].filter(Boolean).join(' / ');
}

function isAbortLikeError(err) {
  return err?.name === 'AbortError' || /aborted|abort|timeout|timed out/i.test(String(err?.message || err || ''));
}

async function retryAbort(fetcher, opts) {
  try {
    return await fetcher(opts);
  } catch (err) {
    if (!isAbortLikeError(err)) throw err;
    return await fetcher({
      ...opts,
      timeoutMs: Math.max(Number(opts?.timeoutMs || 0), 45_000),
    });
  }
}

function fetchConsiderText(ctx, url, opts) {
  return retryAbort(nextOpts => ctx.fetchText(url, nextOpts), opts);
}

function fetchConsiderJson(ctx, url, opts) {
  return retryAbort(async nextOpts => {
    try {
      return await ctx.fetchJson(url, nextOpts);
    } catch (err) {
      const status = Number(err?.status || 0);
      const body = String(err?.body || '');
      if (status === 500 && /"jobs"\s*:\s*\[\s*\]/.test(body)) {
        try {
          const parsed = JSON.parse(body);
          if (Array.isArray(parsed?.jobs) && parsed.jobs.length === 0) return parsed;
        } catch {
          // Some Consider boards return a 500 wrapper while still indicating an empty board.
          return { jobs: [], meta: { size: 0 } };
        }
      }
      throw err;
    }
  }, opts);
}

/** @type {Provider} */
export default {
  id: 'consider',

  detect(entry) {
    if (entry.scan_method === 'consider' || entry.provider === 'consider') {
      return { url: String(entry.url || entry.careers_url || '') };
    }
    const url = String(entry.careers_url || entry.url || '').trim();
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase().startsWith('jobs.') && /^\/jobs(?:\/|$)/i.test(parsed.pathname)) {
        return { url };
      }
    } catch {
      return null;
    }
    return null;
  },

  async fetch(entry, ctx) {
    const url = String(entry.url || entry.careers_url || '');
    if (!url) throw new Error(`consider: missing URL for ${entry.name}`);

    const html = await fetchConsiderText(ctx, url, {
      headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)' },
      timeoutMs: 25_000,
    });
    const board = boardFromHtml(html, url);
    const endpoint = endpointFor(url);
    if (!board?.id || !endpoint) throw new Error(`consider: could not resolve board id for ${entry.name}`);

    const limit = Number(entry.limit || entry.consider_limit || 25);
    const pageSize = Math.max(1, Math.min(50, Number(entry.consider_page_size || 25)));
    const maxPages = Math.max(1, Math.min(20, Number(entry.consider_pages || 6)));
    const includeTerms = asList(entry.consider_include_terms || entry.include_terms);
    const excludeTerms = asList(entry.consider_exclude_terms || entry.exclude_terms);
    const titleOnlyIncludes = entry.consider_match_title_only === true || String(entry.consider_match_title_only || '').toLowerCase() === 'true';
    const remoteOnly = entry.consider_remote_only === false ? false : Boolean(entry.consider_remote_only ?? true);

    const seen = new Set();
    const jobs = [];
    let meta = { size: pageSize };
    const query = remoteOnly ? { remoteOnly: true } : {};

    for (let page = 0; page < maxPages && jobs.length < limit; page++) {
      const data = await fetchConsiderJson(ctx, endpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'user-agent': 'Mozilla/5.0 (compatible; Suitor/1.2)',
        },
        body: JSON.stringify({ meta, board, query, grouped: false }),
        timeoutMs: 25_000,
      });
      const rows = Array.isArray(data?.jobs) ? data.jobs : [];
      if (!rows.length) break;

      for (const row of rows) {
        if (titleOnlyIncludes ? !matchesTitleTerm(row, includeTerms) : !matchesAnyTerm(row, includeTerms)) continue;
        if (excludeTerms.length > 0 && matchesAnyTerm(row, excludeTerms)) continue;
        const title = String(row.title || '').trim();
        const jobUrl = absoluteUrl(row.applyUrl || row.url, url);
        if (!title || !jobUrl || seen.has(jobUrl)) continue;
        seen.add(jobUrl);
        jobs.push({
          title,
          url: jobUrl,
          company: String(row.companyName || entry.name || 'Consider').trim(),
          location: locationText(row),
          compensation: salaryText(row.salary),
          description: description(row),
        });
        if (jobs.length >= limit) break;
      }

      if (!data?.meta?.sequence) break;
      meta = { ...data.meta, size: pageSize };
    }

    return jobs;
  },
};
