// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

import { decodeHtmlEntities, htmlToPlainText } from './_html_text.mjs';
import { salaryFromText } from './_compensation.mjs';

const DDG_HTML = 'https://html.duckduckgo.com/html/';
let duckDuckGoQueue = Promise.resolve();

const htmlDecode = decodeHtmlEntities;
const stripTags = htmlToPlainText;

const BLOCKED_SEARCH_DOMAINS = [
  'duckduckgo.com',
  'bing.com',
  'monster.com',
  'ziprecruiter.com',
  'indeed.com',
  'glassdoor.com',
  'simplyhired.com',
  'role.com',
];

const KNOWN_JOB_DOMAINS = [
  'lever.co',
  'ashbyhq.com',
  'greenhouse.io',
  'rippling.com',
  'myworkdayjobs.com',
  'workdayjobs.com',
  'smartrecruiters.com',
  'comeet.com',
  'recruitee.com',
  'breezy.hr',
  'bamboohr.com',
  'personio.com',
  'personio.de',
  'pinpointhq.com',
  'builtin.com',
  'ycombinator.com',
  'workatastartup.com',
];

const ALLOWED_GREENHOUSE_WEB_HOSTS = new Set([
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'job-boards.eu.greenhouse.io',
]);

function isHostOrSubdomain(hostname, domain) {
  const host = String(hostname || '').replace(/^www\./i, '').toLowerCase();
  const expected = String(domain || '').toLowerCase();
  return host === expected || host.endsWith(`.${expected}`);
}

function debugWebsearchEnabled() {
  return /^(1|true|yes)$/i.test(String(process.env.SUITOR_DEBUG_WEBSEARCH || ''));
}

function websearchTimeoutMs(kind) {
  const key = kind === 'fallback' ? 'SUITOR_WEBSEARCH_FALLBACK_TIMEOUT_MS' : 'SUITOR_WEBSEARCH_DIRECT_TIMEOUT_MS';
  const fallback = kind === 'fallback' ? 8000 : 3000;
  const parsed = Number(process.env[key] || fallback);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function boundedWebsearchFetchOptions(kind, opts = {}) {
  return {
    ...opts,
    timeoutMs: websearchTimeoutMs(kind),
    retry: false,
  };
}

function careersHost(entry) {
  try {
    return new URL(entry.careers_url || '').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function siteHosts(query) {
  return [...String(query || '').matchAll(/\bsite:([^\s")]+)/gi)]
    .map(match => match[1].replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0])
    .filter(Boolean);
}

function queryFor(entry) {
  if (entry.scan_query) return String(entry.scan_query);
  const host = careersHost(entry);
  const site = host ? `site:${host}` : '';
  return `${site} "Director of Operations" OR "Chief of Staff" OR "Director of Integration" OR "VP Operations"`.trim();
}

function unwrapDuckDuckGoUrl(rawHref) {
  const href = htmlDecode(rawHref || '');
  const absolute = href.startsWith('//') ? `https:${href}` : href;
  let parsed;
  try {
    parsed = new URL(absolute);
  } catch {
    return '';
  }
  if (isHostOrSubdomain(parsed.hostname, 'duckduckgo.com') && parsed.pathname === '/l/') {
    const uddg = parsed.searchParams.get('uddg');
    return uddg ? decodeURIComponent(uddg) : '';
  }
  return absolute;
}

function titleCaseSlug(value = '') {
  return String(value || '')
    .replace(/\.[a-z]{2,}$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, char => char.toUpperCase());
}

const KNOWN_ATS_COMPANY_SLUGS = new Map([
  ['ambiencehealthcare', 'Ambience Healthcare'],
]);

function companyNameFromSlug(value = '') {
  const slug = String(value || '').trim();
  const compact = slug.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return KNOWN_ATS_COMPANY_SLUGS.get(compact) || titleCaseSlug(slug);
}

function companyFromUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'jobs.lever.co' && parts[0]) return companyNameFromSlug(parts[0]);
  if (host === 'jobs.ashbyhq.com' && parts[0]) return companyNameFromSlug(parts[0]);
  if (ALLOWED_GREENHOUSE_WEB_HOSTS.has(host) && parts[0]) return companyNameFromSlug(parts[0]);
  if (host === 'ats.rippling.com' && parts[0] && parts[0] !== 'api') return companyNameFromSlug(parts[0]);
  if ((host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') && parts[0]) return companyNameFromSlug(parts[0]);
  if (host === 'apply.workable.com' && parts[0] && parts[0] !== 'api') return companyNameFromSlug(parts[0]);
  if (host.endsWith('.workable.com')) return companyNameFromSlug(host.split('.')[0]);
  if (isHostOrSubdomain(host, 'workatastartup.com') || isHostOrSubdomain(host, 'ycombinator.com')) {
    const companyIndex = parts.findIndex(part => part === 'companies');
    if (companyIndex >= 0 && parts[companyIndex + 1]) return companyNameFromSlug(parts[companyIndex + 1]);
  }
  const first = host.split('.')[0];
  if (!['jobs', 'careers', 'boards', 'job-boards', 'www'].includes(first)) return companyNameFromSlug(first);
  return '';
}

function genericCompanyName(value = '') {
  return /^(?:job|jobs|career|careers|opening|openings|position|positions|role|roles|hiring)$/i.test(String(value || '').trim());
}

function cleanSearchTitle(value = '') {
  return stripTags(value)
    .replace(/\s*[-|]\s*(?:jobs\.lever\.co|Greenhouse|Ashby|Rippling|SmartRecruiters|Workable|Built In|LinkedIn|Indeed|Glassdoor|Y Combinator's Work at a Startup)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferJobIdentity(rawTitle = '', url = '', entry = {}) {
  const title = cleanSearchTitle(rawTitle);
  const urlCompany = companyFromUrl(url);
  const hiring = title.match(/^(.+?)\s+hiring\s+(.+?)(?:\s+in\s+|\s+-\s+|\s+\|\s+|$)/i);
  if (hiring) {
    return { company: hiring[1].trim(), title: hiring[2].trim() };
  }
  const atCompany = title.match(/^(.+?)\s+at\s+(.+?)(?:\s+-\s+|\s+\|\s+|$)/i);
  if (atCompany) {
    return { company: atCompany[2].trim(), title: atCompany[1].trim() };
  }
  const pipeParts = title.split(/\s+\|\s+/).map(part => part.trim()).filter(Boolean);
  if (pipeParts.length > 1) {
    const rolePart = pipeParts.find(part => /\b(chief of staff|strategic operations|operations|partnerships|alliances|business development|revops|gtm)\b/i.test(part)) || pipeParts[0];
    const companyPart = pipeParts.find(part => part !== rolePart && !/\b(job|jobs|career|careers|salary|guide|remote|role|roles)\b/i.test(part)) || urlCompany;
    return { company: companyPart || urlCompany || entry.company || '', title: rolePart };
  }
  const dashParts = title.split(/\s+-\s+/).map(part => part.trim()).filter(Boolean);
  if (dashParts.length >= 2) {
    const leftLooksCompany = !/\b(chief of staff|strategic operations|operations|partnerships|alliances|business development|revops|gtm|director|head of|vp|vice president)\b/i.test(dashParts[0]);
    if (leftLooksCompany) return { company: dashParts[0], title: dashParts.slice(1).join(' - ') };
    return { company: urlCompany || dashParts.at(-1), title: dashParts[0] };
  }
  return { company: urlCompany || entry.company || '', title };
}

function leverPostingApiUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'jobs.lever.co') return '';
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  return `https://api.lever.co/v0/postings/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`;
}

function greenhousePostingApiUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (!ALLOWED_GREENHOUSE_WEB_HOSTS.has(host)) return '';
  const parts = parsed.pathname.split('/').filter(Boolean);
  const jobsIndex = parts.findIndex(part => part === 'jobs');
  if (!parts[0] || jobsIndex < 0 || !parts[jobsIndex + 1]) return '';
  return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(parts[0])}/jobs/${encodeURIComponent(parts[jobsIndex + 1])}`;
}

function ashbyBoardApiUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'jobs.ashbyhq.com') return '';
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(parts[0])}?includeCompensation=true`;
}

function ripplingPostingApiUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'ats.rippling.com') return '';
  const parts = parsed.pathname.split('/').filter(Boolean);
  const jobsIndex = parts.findIndex(part => part === 'jobs');
  if (!parts[0] || parts[0] === 'api' || jobsIndex < 0 || !parts[jobsIndex + 1]) return '';
  return `https://ats.rippling.com/api/v2/board/${encodeURIComponent(parts[0])}/jobs/${encodeURIComponent(parts[jobsIndex + 1])}`;
}

function smartRecruitersPostingApiUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'jobs.smartrecruiters.com') return '';
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(parts[0])}/postings/${encodeURIComponent(parts[1])}`;
}

function workableAccountSlugFromUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'apply.workable.com' && parts[0] && parts[0] !== 'api') return parts[0];
  if (host.endsWith('.workable.com')) return host.split('.')[0];
  return '';
}

function workableJobsApiUrl(url = '') {
  const slug = workableAccountSlugFromUrl(url);
  return slug ? `https://apply.workable.com/api/v3/accounts/${encodeURIComponent(slug)}/jobs` : '';
}

function workableJobTokenFromUrl(url = '') {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  const parts = parsed.pathname.split('/').filter(Boolean);
  const jobIndex = parts.findIndex(part => /^j$/i.test(part));
  if (jobIndex >= 0 && parts[jobIndex + 1]) return parts[jobIndex + 1];
  return parts.at(-1) || '';
}

function leverPostingText(posting = {}) {
  return [
    posting.descriptionPlain,
    posting.additionalPlain,
    ...(Array.isArray(posting.lists) ? posting.lists.map(list => `${list?.text || ''} ${list?.content || ''}`) : []),
  ].filter(Boolean).join(' ');
}

function greenhousePostingText(posting = {}) {
  return [
    stripTags(posting.content || ''),
    posting.location?.name,
    ...(Array.isArray(posting.metadata) ? posting.metadata.map(item => `${item?.name || ''} ${item?.value || ''}`) : []),
  ].filter(Boolean).join(' ');
}

function ashbyPostingText(posting = {}) {
  return [
    posting.descriptionPlain,
    stripTags(posting.description || ''),
    posting.location,
    typeof posting.compensation === 'string' ? posting.compensation : JSON.stringify(posting.compensation || ''),
    ...(Array.isArray(posting.compensationTierSummary) ? posting.compensationTierSummary : []),
    ...(Array.isArray(posting.summaryComponents) ? posting.summaryComponents.map(item => JSON.stringify(item || '')) : []),
  ].filter(Boolean).join(' ');
}

function ripplingDescriptionText(description = {}) {
  if (typeof description === 'string') return stripTags(description);
  if (!description || typeof description !== 'object') return '';
  return Object.values(description).map(value => {
    if (typeof value === 'string') return stripTags(value);
    if (value && typeof value === 'object') return JSON.stringify(value);
    return '';
  }).filter(Boolean).join(' ');
}

function ripplingLocationText(posting = {}) {
  const locations = Array.isArray(posting.locations) ? posting.locations : [];
  return locations.map(location => {
    if (typeof location === 'string') return location;
    if (location?.name) return location.name;
    return [
      location?.city,
      location?.stateCode || location?.state,
      location?.countryCode || location?.country,
      location?.workplaceType,
    ].filter(Boolean).join(', ');
  }).filter(Boolean).join('; ');
}

function ripplingPostingText(posting = {}) {
  return [
    posting.name,
    posting.title,
    posting.department?.name,
    posting.department,
    ripplingLocationText(posting),
    ripplingDescriptionText(posting.description),
    posting.compensation,
    posting.salary,
  ].filter(Boolean).join(' ');
}

function smartRecruitersLocationText(location = {}) {
  const base = location.fullLocation
    || [location.city, location.region, location.country].filter(Boolean).join(', ');
  const remote = location.remote && !/\bremote\b/i.test(base) ? 'Remote' : '';
  return [base, remote].filter(Boolean).join(' - ');
}

function smartRecruitersPostingText(posting = {}) {
  return [
    posting.name,
    posting.company?.name,
    smartRecruitersLocationText(posting.location),
    stripTags(posting.jobAd?.sections?.jobDescription?.text || ''),
    stripTags(posting.jobAd?.sections?.qualifications?.text || ''),
    stripTags(posting.jobAd?.sections?.additionalInformation?.text || ''),
    posting.ref,
  ].filter(Boolean).join(' ');
}

function workableLocationText(job = {}) {
  if (job.location?.location_str) return job.location.location_str;
  const location = job.location || {};
  return [location.city, location.region, location.country].filter(Boolean).join(', ');
}

function workableJobUrl(job = {}, slug = '') {
  if (job.url) return job.url;
  if (job.shortlink) return job.shortlink;
  if (job.shortcode) return `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(job.shortcode)}/`;
  if (job.id) return `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(String(job.id))}/`;
  return '';
}

function workablePostingText(job = {}) {
  return [
    job.title,
    workableLocationText(job),
    job.department,
    job.function,
    job.employment_type,
    job.worktype,
    stripTags(job.description || ''),
    job.description_text,
    stripTags(job.full_description || ''),
    job.salary,
    job.compensation,
  ].filter(Boolean).join(' ');
}

async function enrichLeverJob(job, ctx) {
  if (!ctx?.fetchJson) return job;
  const apiUrl = leverPostingApiUrl(job.url);
  if (!apiUrl) return job;
  try {
    const posting = await ctx.fetchJson(apiUrl, boundedWebsearchFetchOptions('fallback'));
    if (!posting || typeof posting !== 'object') return job;
    return {
      ...job,
      title: posting.text || job.title,
      location: posting.categories?.location || job.location || '',
      compensation: salaryFromText(leverPostingText(posting)) || job.compensation || '',
    };
  } catch {
    return job;
  }
}

async function enrichGreenhouseJob(job, ctx) {
  if (!ctx?.fetchJson) return job;
  const apiUrl = greenhousePostingApiUrl(job.url);
  if (!apiUrl) return job;
  try {
    const posting = await ctx.fetchJson(apiUrl, boundedWebsearchFetchOptions('fallback'));
    if (!posting || typeof posting !== 'object') return job;
    return {
      ...job,
      title: posting.title || job.title,
      location: posting.location?.name || job.location || '',
      compensation: salaryFromText(greenhousePostingText(posting)) || job.compensation || '',
    };
  } catch {
    return job;
  }
}

async function enrichAshbyJob(job, ctx) {
  if (!ctx?.fetchJson) return job;
  const apiUrl = ashbyBoardApiUrl(job.url);
  if (!apiUrl) return job;
  try {
    const board = await ctx.fetchJson(apiUrl, boundedWebsearchFetchOptions('fallback'));
    const jobs = Array.isArray(board?.jobs) ? board.jobs : [];
    const normalizedUrl = String(job.url || '').replace(/\/+$/, '');
    const posting = jobs.find(candidate => String(candidate?.jobUrl || '').replace(/\/+$/, '') === normalizedUrl)
      || jobs.find(candidate => normalizedUrl.endsWith(`/${candidate?.id || ''}`));
    if (!posting || typeof posting !== 'object') return job;
    return {
      ...job,
      title: posting.title || job.title,
      location: posting.location || job.location || '',
      compensation: salaryFromText(ashbyPostingText(posting)) || job.compensation || '',
    };
  } catch {
    return job;
  }
}

async function enrichRipplingJob(job, ctx) {
  if (!ctx?.fetchJson) return job;
  const apiUrl = ripplingPostingApiUrl(job.url);
  if (!apiUrl) return job;
  try {
    const posting = await ctx.fetchJson(apiUrl, boundedWebsearchFetchOptions('fallback'));
    if (!posting || typeof posting !== 'object') return job;
    return {
      ...job,
      title: posting.name || posting.title || job.title,
      location: ripplingLocationText(posting) || job.location || '',
      compensation: salaryFromText(ripplingPostingText(posting)) || job.compensation || '',
    };
  } catch {
    return job;
  }
}

async function enrichSmartRecruitersJob(job, ctx) {
  if (!ctx?.fetchJson) return job;
  const apiUrl = smartRecruitersPostingApiUrl(job.url);
  if (!apiUrl) return job;
  try {
    const posting = await ctx.fetchJson(apiUrl, boundedWebsearchFetchOptions('fallback'));
    if (!posting || typeof posting !== 'object') return job;
    return {
      ...job,
      title: posting.name || job.title,
      company: posting.company?.name || job.company || '',
      location: smartRecruitersLocationText(posting.location) || job.location || '',
      compensation: salaryFromText(smartRecruitersPostingText(posting)) || job.compensation || '',
    };
  } catch {
    return job;
  }
}

async function enrichWorkableJob(job, ctx) {
  if (!ctx?.fetchJson) return job;
  const apiUrl = workableJobsApiUrl(job.url);
  if (!apiUrl) return job;
  const slug = workableAccountSlugFromUrl(job.url);
  const token = workableJobTokenFromUrl(job.url);
  try {
    const board = await ctx.fetchJson(apiUrl, boundedWebsearchFetchOptions('fallback', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        origin: 'https://apply.workable.com',
        referer: `https://apply.workable.com/${slug}/`,
      },
      body: JSON.stringify({
        query: '',
        token: null,
        department: [],
        location: [],
        worktype: [],
        remote: [],
      }),
    }));
    const jobs = Array.isArray(board?.results) ? board.results : [];
    const normalizedUrl = String(job.url || '').replace(/\/+$/, '');
    const posting = jobs.find(candidate => String(workableJobUrl(candidate, slug)).replace(/\/+$/, '') === normalizedUrl)
      || jobs.find(candidate => token && [candidate?.shortcode, candidate?.id].map(value => String(value || '')).includes(token));
    if (!posting || typeof posting !== 'object') return job;
    return {
      ...job,
      title: posting.title || job.title,
      location: workableLocationText(posting) || job.location || '',
      compensation: salaryFromText(workablePostingText(posting)) || job.compensation || '',
    };
  } catch {
    return job;
  }
}

async function enrichJobs(jobs, ctx) {
  const enriched = [];
  for (const job of jobs) {
    let current = await enrichLeverJob(job, ctx);
    current = await enrichGreenhouseJob(current, ctx);
    current = await enrichAshbyJob(current, ctx);
    current = await enrichRipplingJob(current, ctx);
    current = await enrichSmartRecruitersJob(current, ctx);
    current = await enrichWorkableJob(current, ctx);
    enriched.push(current);
  }
  return enriched;
}

function allowedUrl(url, allowedHosts) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return false;
  if (BLOCKED_SEARCH_DOMAINS.some(domain => isHostOrSubdomain(parsed.hostname, domain))) return false;
  if (!allowedHosts.length) return true;
  const host = parsed.hostname.replace(/^www\./, '');
  return allowedHosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`));
}

function likelyJobUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const path = parsed.pathname.toLowerCase();
  if (/^(jobs|careers)\./.test(host)) return true;
  if (KNOWN_JOB_DOMAINS.some(domain => isHostOrSubdomain(host, domain))) return true;
  if (/\/(jobs?|careers?|openings?|positions?|opportunities)\//.test(path)) return true;
  if (/\/(jobs?|careers?|openings?|positions?|opportunities)$/.test(path)) return true;
  return false;
}

function allowedSearchResultUrl(url, allowedHosts) {
  if (!allowedUrl(url, allowedHosts)) return false;
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    if (!allowedHosts.length && isHostOrSubdomain(host, 'wellfound.com')) return false;
  } catch {
    return false;
  }
  return allowedHosts.length > 0 || likelyJobUrl(url);
}

async function fetchDuckDuckGo(ctx, url, opts) {
  const previous = duckDuckGoQueue;
  let release = () => {};
  duckDuckGoQueue = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    return await ctx.fetchText(url, opts);
  } finally {
    setTimeout(release, Number(process.env.SUITOR_WEBSEARCH_DELAY_MS || 750));
  }
}

function jobsFromHtml(html, entry, hosts) {
  const seen = new Set();
  const jobs = [];
  for (const match of html.matchAll(/<a[^>]+class="[^"]*\bresult__a\b[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = unwrapDuckDuckGoUrl(match[1]);
    if (!url || seen.has(url) || !allowedSearchResultUrl(url, hosts)) continue;
    seen.add(url);
    const identity = inferJobIdentity(match[2], url, entry);
    if (!identity.title) continue;
    const urlCompany = companyFromUrl(url);
    const company = !genericCompanyName(identity.company) ? identity.company : urlCompany;
    if (!company || genericCompanyName(company)) continue;
    jobs.push({ title: identity.title, url, company, location: '' });
    if (jobs.length >= Number(entry.websearch_limit || 5)) break;
  }
  return jobs;
}

function jobsFromMarkdown(markdown, entry, hosts) {
  const seen = new Set();
  const jobs = [];
  for (const match of markdown.matchAll(/(?:^|\n)##\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g)) {
    const url = unwrapDuckDuckGoUrl(match[2]);
    if (!url || seen.has(url) || !allowedSearchResultUrl(url, hosts)) continue;
    seen.add(url);
    const identity = inferJobIdentity(match[1], url, entry);
    if (!identity.title) continue;
    const urlCompany = companyFromUrl(url);
    const company = !genericCompanyName(identity.company) ? identity.company : urlCompany;
    if (!company || genericCompanyName(company)) continue;
    jobs.push({ title: identity.title, url, company, location: '' });
    if (jobs.length >= Number(entry.websearch_limit || 5)) break;
  }
  return jobs;
}

async function fetchViaJina(ctx, query) {
  const target = `${DDG_HTML}?q=${encodeURIComponent(query)}`;
  const url = `https://r.jina.ai/${target}`;
  return await ctx.fetchText(url, boundedWebsearchFetchOptions('fallback', {
    headers: { accept: 'text/markdown' },
  }));
}

/** @type {Provider} */
export default {
  id: 'websearch',

  detect(entry) {
    return entry.scan_method === 'websearch' || entry.scan_query ? { url: DDG_HTML } : null;
  },

  async fetch(entry, ctx) {
    const query = queryFor(entry);
    const hosts = [...new Set([...siteHosts(query), careersHost(entry)].filter(Boolean))];
    let directError = null;
    try {
      const html = await fetchDuckDuckGo(ctx, `${DDG_HTML}?q=${encodeURIComponent(query)}`, boundedWebsearchFetchOptions('direct', {
        headers: {
          accept: 'text/html',
          referer: 'https://duckduckgo.com/',
        },
      }));
      const direct = jobsFromHtml(html, entry, hosts);
      if (direct.length) return await enrichJobs(direct, ctx);
    } catch (err) {
      directError = err;
    }

    if (directError) {
      if (debugWebsearchEnabled()) {
        console.warn(`websearch warning: direct search failed for ${entry.name}: ${directError.message}`);
      }
    }

    try {
      const markdown = await fetchViaJina(ctx, query);
      return await enrichJobs(jobsFromMarkdown(markdown, entry, hosts), ctx);
    } catch (err) {
      if (debugWebsearchEnabled()) {
        console.warn(`websearch warning: fallback search failed for ${entry.name}: ${err.message}`);
      }
      return [];
    }
  },
};
