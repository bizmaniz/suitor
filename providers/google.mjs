// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { passesIncludeExclude } from './_filters.mjs';
import { salaryFromText, stripTags } from './_compensation.mjs';

const GOOGLE_BASE = 'https://www.google.com';

function asList(value) {
  if (Array.isArray(value)) return value.map(item => String(item || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(item => item.trim()).filter(Boolean);
  return [];
}

function searchTexts(entry = {}) {
  const values = asList(entry.google_search_texts || entry.google_search_text || entry.search_texts);
  return values.length ? values : ['Chief of Staff', 'Strategic Operations', 'Business Operations'];
}

function searchUrl(query = '', page = 1, location = 'United States') {
  const url = new URL('/about/careers/applications/jobs/results/', GOOGLE_BASE);
  url.searchParams.set('q', query);
  if (location) url.searchParams.set('location', location);
  if (page > 1) url.searchParams.set('page', String(page));
  return url.toString();
}

function parseJsLiteral(raw = '') {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    // Fall back to safe recursive-descent parsing for single-quoted / unquoted-key AF_initDataCallback literals.
  }

  let i = 0;
  const len = text.length;

  const skipWs = () => {
    while (i < len) {
      const ch = text.charCodeAt(i);
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) i += 1;
      else break;
    }
  };

  const parseString = (quote) => {
    i += 1;
    let out = '';
    while (i < len) {
      const ch = text[i];
      i += 1;
      if (ch === quote) return out;
      if (ch === '\\') {
        if (i >= len) throw new SyntaxError('Unterminated escape');
        const esc = text[i];
        i += 1;
        if (esc === 'n') out += '\n';
        else if (esc === 'r') out += '\r';
        else if (esc === 't') out += '\t';
        else if (esc === 'b') out += '\b';
        else if (esc === 'f') out += '\f';
        else if (esc === 'v') out += '\v';
        else if (esc === '0') out += '\0';
        else if (esc === 'x') {
          const hex = text.slice(i, i + 2);
          if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new SyntaxError('Invalid hex escape');
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 2;
        } else if (esc === 'u') {
          if (text[i] === '{') {
            const close = text.indexOf('}', i + 1);
            if (close === -1) throw new SyntaxError('Invalid unicode escape');
            const hex = text.slice(i + 1, close);
            if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) throw new SyntaxError('Invalid unicode codepoint');
            out += String.fromCodePoint(Number.parseInt(hex, 16));
            i = close + 1;
          } else {
            const hex = text.slice(i, i + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new SyntaxError('Invalid unicode escape');
            out += String.fromCharCode(Number.parseInt(hex, 16));
            i += 4;
          }
        } else {
          out += esc;
        }
      } else {
        out += ch;
      }
    }
    throw new SyntaxError('Unterminated string');
  };

  const parseValue = (depth) => {
    if (depth > 64) throw new SyntaxError('Maximum nesting depth exceeded');
    skipWs();
    if (i >= len) throw new SyntaxError('Unexpected end of input');
    const ch = text[i];
    if (ch === '"' || ch === "'") return parseString(ch);
    if (ch === '[') {
      i += 1;
      const arr = [];
      skipWs();
      if (text[i] === ']') {
        i += 1;
        return arr;
      }
      while (i < len) {
        skipWs();
        if (text[i] === ',') {
          arr.push(null);
          i += 1;
          skipWs();
          if (text[i] === ']') {
            i += 1;
            return arr;
          }
          continue;
        }
        arr.push(parseValue(depth + 1));
        skipWs();
        if (text[i] === ',') {
          i += 1;
          skipWs();
          if (text[i] === ']') {
            i += 1;
            return arr;
          }
          continue;
        }
        if (text[i] === ']') {
          i += 1;
          return arr;
        }
        throw new SyntaxError('Expected comma or closing bracket');
      }
      throw new SyntaxError('Unterminated array');
    }
    if (ch === '{') {
      i += 1;
      /** @type {Record<string, any>} */
      const obj = Object.create(null);
      skipWs();
      if (text[i] === '}') {
        i += 1;
        return obj;
      }
      while (i < len) {
        skipWs();
        let key;
        if (text[i] === '"' || text[i] === "'") {
          key = parseString(text[i]);
        } else {
          const idMatch = text.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
          if (!idMatch) throw new SyntaxError('Expected object key');
          key = idMatch[0];
          i += key.length;
        }
        skipWs();
        if (text[i] !== ':') throw new SyntaxError('Expected colon');
        i += 1;
        obj[key] = parseValue(depth + 1);
        skipWs();
        if (text[i] === ',') {
          i += 1;
          skipWs();
          if (text[i] === '}') {
            i += 1;
            return obj;
          }
          continue;
        }
        if (text[i] === '}') {
          i += 1;
          return obj;
        }
        throw new SyntaxError('Expected comma or closing brace');
      }
      throw new SyntaxError('Unterminated object');
    }
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const numMatch = text.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (!numMatch) throw new SyntaxError('Invalid number');
      i += numMatch[0].length;
      return Number(numMatch[0]);
    }
    const wordMatch = text.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
    if (wordMatch) {
      const word = wordMatch[0];
      i += word.length;
      if (word === 'true') return true;
      if (word === 'false') return false;
      if (word === 'null' || word === 'undefined') return null;
    }
    throw new SyntaxError('Unexpected token');
  };

  try {
    const parsed = parseValue(0);
    skipWs();
    return i === len ? parsed : null;
  } catch {
    return null;
  }
}

function parseDataChunk(html = '', key = 'ds:1') {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<script class="${escapedKey}"[^>]*>\\s*AF_initDataCallback\\(([\\s\\S]*?)\\);\\s*<\\/script>`, 's');
  const match = String(html || '').match(pattern);
  if (!match) return null;
  return parseJsLiteral(match[1]);
}

function slugify(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function detailUrl(row = []) {
  const id = String(row?.[0] || '').trim();
  if (!id) return '';
  const slug = slugify(row?.[1] || '');
  return `${GOOGLE_BASE}/about/careers/applications/jobs/results/${encodeURIComponent(id)}${slug ? `-${slug}` : ''}/`;
}

function htmlField(row = [], index) {
  const value = row?.[index];
  return Array.isArray(value) ? String(value[1] || '') : String(value || '');
}

function locationText(row = []) {
  const locations = Array.isArray(row?.[9]) ? row[9] : [];
  return locations
    .map(location => Array.isArray(location) ? String(location[0] || '').trim() : '')
    .filter(Boolean)
    .join(' | ');
}

function absoluteGoogleUrl(value = '') {
  try {
    return new URL(String(value || ''), GOOGLE_BASE).toString();
  } catch {
    return '';
  }
}

function timestampDate(value) {
  const candidates = Array.isArray(value) ? value.flat(3) : [value];
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined || candidate === '') continue;
    let parsed;
    if (typeof candidate === 'number' || /^\d{10,13}$/.test(String(candidate))) {
      const numeric = Number(candidate);
      parsed = new Date(numeric < 1e12 ? numeric * 1000 : numeric);
    } else {
      parsed = new Date(String(candidate));
    }
    if (Number.isNaN(parsed.getTime())) continue;
    const year = parsed.getUTCFullYear();
    if (year >= 2020 && year <= 2100) return parsed.toISOString().slice(0, 10);
  }
  return '';
}

function postedDate(row = []) {
  for (const index of [12, 13, 14]) {
    const date = timestampDate(row?.[index]);
    if (date) return date;
  }
  return '';
}

function normalizeRow(row = [], fallbackCompany = 'Google') {
  const responsibilities = stripTags(htmlField(row, 3));
  const qualifications = stripTags([
    htmlField(row, 4),
    htmlField(row, 19),
    htmlField(row, 20),
  ].join(' '));
  const aboutJob = stripTags(htmlField(row, 10));
  const description = [responsibilities, qualifications, aboutJob].filter(Boolean).join('\n\n');
  const jobId = String(row?.[0] || '').trim();
  return {
    title: String(row?.[1] || '').trim(),
    url: detailUrl(row),
    applyUrl: absoluteGoogleUrl(row?.[2]),
    jobId,
    company: String(row?.[7] || fallbackCompany || 'Google').trim(),
    location: locationText(row),
    compensation: salaryFromText(description),
    datePosted: postedDate(row),
    responsibilities,
    qualifications,
    aboutJob,
    description,
    _haystack: [
      row?.[1],
      row?.[7],
      locationText(row),
      description,
    ].filter(Boolean).join(' '),
  };
}

/** @type {Provider} */
export default {
  id: 'google',

  detect(entry) {
    const url = String(entry.careers_url || '').trim();
    try {
      const parsed = new URL(url);
      return parsed.hostname === 'www.google.com' && /\/about\/careers\/applications\/jobs\/results/i.test(parsed.pathname)
        ? { url: searchUrl(searchTexts(entry)[0] || '') }
        : null;
    } catch {
      return null;
    }
  },

  async fetch(entry, ctx) {
    const maxPages = Math.min(Math.max(Number(entry.google_max_pages || 1), 1), 5);
    const location = String(entry.google_location || 'United States').trim();
    const titleIncludeTerms = entry.google_title_include_terms;
    const titleExcludeTerms = entry.google_title_exclude_terms;
    const includeTerms = entry.google_include_terms || entry.include_terms;
    const excludeTerms = entry.google_exclude_terms || entry.exclude_terms;
    const seen = new Set();
    const jobs = [];

    for (const query of searchTexts(entry)) {
      for (let page = 1; page <= maxPages; page += 1) {
        const html = await ctx.fetchText(searchUrl(query, page, location), {
          headers: { accept: 'text/html,application/xhtml+xml' },
        });
        const chunk = parseDataChunk(html);
        const rows = Array.isArray(chunk?.data?.[0]) ? chunk.data[0] : [];
        for (const row of rows) {
          const normalized = normalizeRow(row, entry.name || 'Google');
          if (!normalized.title || !normalized.url || seen.has(normalized.url)) continue;
          seen.add(normalized.url);
          if (!passesIncludeExclude(normalized.title, titleIncludeTerms, titleExcludeTerms)) continue;
          if (!passesIncludeExclude(normalized._haystack, includeTerms, excludeTerms)) continue;
          const { _haystack, ...job } = normalized;
          jobs.push(job);
        }
        if (!rows.length) break;
      }
    }

    return jobs;
  },
};
