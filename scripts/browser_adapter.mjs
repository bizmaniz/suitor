#!/usr/bin/env node

import { chromium } from 'playwright';
import { cpSync, existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, renameSync } from 'fs';
import { basename, dirname, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import { runSearchLanes, splitQueries } from './linkedin_lanes.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function envValue(name, legacyName, fallback = '') {
  return process.env[name] || (legacyName ? process.env[legacyName] : '') || fallback;
}

function requiredEnvValue(name, legacyName = '') {
  const value = envValue(name, legacyName, '');
  if (!value) throw new Error(`Missing required Suitor environment variable: ${name}${legacyName ? ` or legacy ${legacyName}` : ''}. Use the profile launcher.`);
  return value;
}

const PROFILE_ROOT = resolve(requiredEnvValue('SUITOR_PROFILE_ROOT', 'SUITOR_PROFILE_ROOT'));
const PERSON_KEY = requiredEnvValue('SUITOR_PERSON_KEY', 'SUITOR_PERSON_KEY').toLowerCase();
const CANDIDATE_FIRST = envValue('SUITOR_CANDIDATE_FIRST', 'SUITOR_CANDIDATE_FIRST', 'Candidate');
const LEGACY_RUNTIME_ROOT = resolve(PROFILE_ROOT, '.suitor-runtime');

function pathIsSameOrUnder(child, parent) {
  const rel = relative(parent, child);
  return child === parent || (rel && !rel.startsWith('..') && !rel.includes(':'));
}

function profileLocalPath(pathValue, label) {
  const full = resolve(pathValue);
  if (!pathIsSameOrUnder(full, PROFILE_ROOT)) {
    throw new Error(`${label} must stay under SUITOR_PROFILE_ROOT for profile isolation: ${full}`);
  }
  return full;
}

const RUNTIME_ROOT = process.env.SUITOR_RUNTIME_ROOT
  ? profileLocalPath(envValue('SUITOR_RUNTIME_ROOT', 'SUITOR_RUNTIME_ROOT'), 'SUITOR_RUNTIME_ROOT')
  : resolve(PROFILE_ROOT, '.suitor-runtime');
const BROWSER_ROOT = resolve(RUNTIME_ROOT, 'browser');
const USER_DATA_DIR = resolve(BROWSER_ROOT, 'chromium-profile');
const SCREENSHOT_PATH = resolve(BROWSER_ROOT, 'latest.png');
const STATUS_PATH = resolve(BROWSER_ROOT, 'status.json');
const RESULTS_PATH = resolve(BROWSER_ROOT, 'linkedin-results.json');
const GOOGLE_RESULTS_PATH = resolve(BROWSER_ROOT, 'google-results.json');
const CANCEL_PATH = resolve(BROWSER_ROOT, 'cancel.flag');

const DEFAULT_QUERY = envValue('SUITOR_LINKEDIN_QUERY', 'SUITOR_LINKEDIN_QUERY', 'operations OR program management remote');
const DEFAULT_LOCATION = envValue('SUITOR_LINKEDIN_LOCATION', 'SUITOR_LINKEDIN_LOCATION', 'United States');
// 103644278 = United States. Attached by default only for US / empty locations unless SUITOR_LINKEDIN_GEO_ID is explicitly set.
const RAW_GEO_ID = envValue('SUITOR_LINKEDIN_GEO_ID', 'SUITOR_LINKEDIN_GEO_ID', '');
const GEO_ID_EXPLICIT = Boolean(String(RAW_GEO_ID || '').trim());
const DEFAULT_GEO_ID = (value => (/^(none|off|0)$/i.test(value) ? '' : value))(RAW_GEO_ID || '103644278');
const DEFAULT_WORKPLACE = envValue('SUITOR_LINKEDIN_WORKPLACE', 'SUITOR_LINKEDIN_WORKPLACE', '2');
const DEFAULT_RECENCY = envValue('SUITOR_LINKEDIN_RECENCY', 'SUITOR_LINKEDIN_RECENCY', 'r604800');
const DEFAULT_EXPERIENCE = envValue('SUITOR_LINKEDIN_EXPERIENCE', 'SUITOR_LINKEDIN_EXPERIENCE', '4,5,6');
const DEFAULT_SALARY_BUCKET = (value => (/^(none|off|0)$/i.test(value) ? '' : value))(envValue('SUITOR_LINKEDIN_SALARY_BUCKET', 'SUITOR_LINKEDIN_SALARY_BUCKET', '5'));
const LINKEDIN_MAX_PASSES = Math.max(4, Math.min(Number(envValue('SUITOR_LINKEDIN_MAX_PASSES', 'SUITOR_LINKEDIN_MAX_PASSES', 12)) || 12, 24));
const LINKEDIN_STAGNANT_PASS_LIMIT = Math.max(2, Math.min(Number(envValue('SUITOR_LINKEDIN_STAGNANT_PASSES', 'SUITOR_LINKEDIN_STAGNANT_PASSES', 3)) || 3, 6));
const BLOCKED_SOURCE_COMPANY_RE = /\b(swooped|ladders|jobgether|virtualvocations|virtual vocations|jobot|cybercoders|robert half|dice|motion recruitment|hophr|recruiting|staffing|talent)\b/i;
const DEFAULT_COMP_FLOOR = Number(envValue('SUITOR_COMP_FLOOR', 'SUITOR_COMP_FLOOR', '0')) || 0;

if (!existsSync(RUNTIME_ROOT) && existsSync(LEGACY_RUNTIME_ROOT)) {
  try {
    cpSync(LEGACY_RUNTIME_ROOT, RUNTIME_ROOT, { recursive: true, force: false });
  } catch (err) {
    console.warn(`Suitor browser runtime migration warning: ${err.message}`);
  }
}
mkdirSync(BROWSER_ROOT, { recursive: true });
mkdirSync(USER_DATA_DIR, { recursive: true });

function now() {
  return new Date().toISOString();
}

export function safeLog(text) {
  const suppressedLaunchMarker = 'Details suppressed; browser launch command and profile path were omitted from Suitor logs.';
  let value = String(text || '').replace(/\u001b\[[0-9;]*m/g, '');
  value = value
    .replace(/\.suitor-runtime/gi, '[runtime]')
    .replaceAll(PROFILE_ROOT, '[profile-root]')
    .replaceAll(RUNTIME_ROOT, '[runtime-root]')
    .replaceAll(BROWSER_ROOT, '[browser-root]')
    .replaceAll(USER_DATA_DIR, '[browser-profile]')
    .replace(/--user-data-dir=(?:"[^"]+"|\S+)/gi, '--user-data-dir=[browser-profile]')
    .replace(/--password-store=(?:"[^"]+"|\S+)/gi, '--password-store=[redacted]')
    .replace(/--\S*(?:password|passwd|pwd|secret|token|keychain)\S*(?:=(?:"[^"]+"|\S+))?/gi, '--[redacted]')
    .replace(/\b(pid=)\d+\b/gi, '$1[pid]')
    .replace(/\b(process\s+")\d+(")/gi, '$1[pid]$2')
    .replace(/\b(password|passwd|pwd|secret|token)\b/gi, '[redacted]');
  if (value.includes(suppressedLaunchMarker)) {
    value = `${value.slice(0, value.indexOf(suppressedLaunchMarker)).trim()} ${suppressedLaunchMarker}`.trim();
  } else if (/browserType\.launchPersistentContext|Call log:|remote-debugging-pipe|<launching>/i.test(value)) {
    const summary = value.split(/Call log:/i)[0].trim() || 'Browser automation launch failed.';
    value = `${summary} ${suppressedLaunchMarker}`;
  }
  return value.length > 1200 ? `${value.slice(0, 1200)}... [truncated]` : value;
}

function writeTextAtomic(filePath, text, options = {}) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, text, { encoding: 'utf-8', ...options });
  let lastError;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      renameSync(tmp, filePath);
      return;
    } catch (err) {
      lastError = err;
      if (!/^(EPERM|EBUSY|EACCES)$/i.test(String(err?.code || ''))) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 + attempt * 25);
    }
  }
  try { rmSync(tmp, { force: true }); } catch {}
  throw lastError;
}

function writeJsonAtomic(filePath, value) {
  writeTextAtomic(filePath, JSON.stringify(value, null, 2));
}

function readProfileJson() {
  const profileCandidates = [
    `Candidate Search Profile - ${CANDIDATE_FIRST}.json`,
    'Candidate Search Profile.json',
  ];
  for (const name of profileCandidates) {
    const filePath = resolve(PROFILE_ROOT, name);
    if (!existsSync(filePath)) continue;
    try {
      return JSON.parse(readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, ''));
    } catch (err) {
      status({ log: `Could not read ${basename(filePath)} for LinkedIn comp filtering: ${err.message}` });
    }
  }
  return {};
}

function configuredCompFloors() {
  const profile = readProfileJson();
  const compensation = profile?.compensation || {};
  const summaryAmount = parseMoneyAmount(String(compensation.summary || '').match(/\$\s*[\d,.]+\s*[kKmM]?/)?.[0] || '');
  return {
    defaultFloor: Number(compensation.baseFloor)
      || Number(compensation.floor)
      || summaryAmount
      || DEFAULT_COMP_FLOOR,
  };
}

export function parseMoneyAmount(raw) {
  if (raw === null || raw === undefined) return 0;
  const value = String(raw).replace(/,/g, '').trim();
  const match = value.match(/\$?\s*(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return 0;
  const suffix = String(match[2] || '').toLowerCase();
  if (suffix === 'm') return Math.round(amount * 1000000);
  if (suffix === 'k') return Math.round(amount * 1000);
  return amount < 1000 ? Math.round(amount * 1000) : Math.round(amount);
}

export function compensationRangeFromText(text) {
  const value = String(text || '').replace(/\u00A0/g, ' ');
  const patterns = [
    /(?:compensation|salary|base\s+salary|pay)\s*(?:range|band)?\s*:?\s*(?:is|from)?\s*(\$?\s*\d+(?:\.\d+)?\s*[kKmM]?)\s*(?:-|–|—|to)\s*(\$?\s*\d+(?:\.\d+)?\s*[kKmM]?)/i,
    /(\$?\s*\d+(?:\.\d+)?\s*[kKmM])\s*(?:-|–|—|to)\s*(\$?\s*\d+(?:\.\d+)?\s*[kKmM])\s*(?:base|salary|compensation|annually|per\s+year)?/i,
    /(\$\s*\d{2,3},?\d{3})\s*(?:-|–|—|to)\s*(\$\s*\d{2,3},?\d{3})/i,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (!match) continue;
    const min = parseMoneyAmount(match[1]);
    const max = parseMoneyAmount(match[2]);
    if (min && max) return { min: Math.min(min, max), max: Math.max(min, max), text: match[0] };
  }
  return null;
}

export function isKnownBelowCompFloor(result, floors = configuredCompFloors()) {
  const text = [
    result.compensation,
    result.postedComp,
    result.salary,
    result.location,
    result.snippet,
    result.jdText,
  ].filter(Boolean).join('\n');
  const range = compensationRangeFromText(text);
  if (!range?.max) return false;
  const floor = Number(floors.defaultFloor || 0);
  return floor > 0 && range.max < floor;
}

function status(update = {}) {
  let current = { state: 'idle', logs: [], currentUrl: '' };
  if (existsSync(STATUS_PATH)) {
    try { current = { ...current, ...JSON.parse(readFileSync(STATUS_PATH, 'utf-8').replace(/^\uFEFF/, '')) }; } catch {}
  }
  const logs = Array.isArray(current.logs)
    ? current.logs.map(item => ({ ...item, text: safeLog(item.text || '') }))
    : [];
  if (update.log) logs.push({ at: now(), text: safeLog(update.log) });
  const next = {
    ...current,
    ...update,
    logs: logs.slice(-80),
    updatedAt: now(),
    personKey: PERSON_KEY,
  };
  delete next.log;
  delete next.profileRoot;
  delete next.screenshotPath;
  delete next.resultsPath;
  delete next.browserRoot;
  writeJsonAtomic(STATUS_PATH, next);
  if (update.log) console.log(safeLog(update.log));
  return next;
}

async function screenshot(page, label = 'screenshot') {
  try {
    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: false });
    status({ log: `Updated browser preview: ${label}`, currentUrl: page.url() });
  } catch (err) {
    status({ log: `Could not capture preview: ${err.message}` });
  }
}

function cancelled() {
  return existsSync(CANCEL_PATH);
}

async function launchContext(headless = false) {
  return chromium.launchPersistentContext(USER_DATA_DIR, {
    headless,
    viewport: { width: 1280, height: 900 },
    acceptDownloads: false,
    args: ['--disable-blink-features=AutomationControlled'],
  });
}

function isProfileAlreadyOpenError(err) {
  return /existing browser session|profile is already in use|singleton/i.test(String(err?.message || err || ''));
}

function profileAlreadyOpenMessage() {
  return 'LinkedIn browser profile is already open. Use the existing LinkedIn window, then close it before running Search LinkedIn. If that window is blank or stuck, click Cancel in Suitor to release the profile-local browser session.';
}

export async function waitForManualLoginClose(page, initialDiagnostics, options = {}) {
  let latestDiagnostics = initialDiagnostics;
  const intervalMs = Number(options.intervalMs || 4000);
  const emitStatus = options.emitStatus || status;
  const captureScreenshot = options.captureScreenshot !== false;
  const closePromise = page.waitForEvent('close', { timeout: 0 })
    .then(() => 'closed')
    .catch(() => 'closed');
  while (true) {
    const result = await Promise.race([
      closePromise,
      page.waitForTimeout(intervalMs).then(() => 'tick'),
    ]);
    if (result === 'closed') return latestDiagnostics;
    try {
      const diagnostics = await linkedInSessionDiagnostics(page);
      if (diagnostics.sessionState !== 'unknown' || latestDiagnostics.sessionState === 'unknown') {
        latestDiagnostics = diagnostics;
      }
      emitStatus({
        state: diagnostics.sessionState === 'logged_in' ? 'logged_in' : diagnostics.state,
        sessionState: diagnostics.sessionState,
        sessionLabel: diagnostics.label,
        sessionReason: diagnostics.reason,
        currentUrl: page.url(),
        log: `LinkedIn login window check: ${diagnostics.label}. ${diagnostics.reason}`,
      });
      if (captureScreenshot && (diagnostics.sessionState === 'logged_in' || diagnostics.sessionState === 'blocked')) {
        await screenshot(page, `LinkedIn ${diagnostics.label.toLowerCase()}`);
      }
    } catch (err) {
      emitStatus({ state: 'unknown', currentUrl: page.url(), log: `LinkedIn login window check could not complete: ${err.message}` });
    }
  }
}

async function openLogin() {
  status({ activeSource: 'linkedin', sourceLabel: 'LinkedIn', state: 'launching', log: `Opening LinkedIn browser session for ${CANDIDATE_FIRST}. Log in manually, then close the browser window when done.` });
  const context = await launchContext(false);
  const page = context.pages()[0] || await context.newPage();
  await page.goto('https://www.linkedin.com/jobs/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  const diagnostics = await linkedInSessionDiagnostics(page);
  status({
    activeSource: 'linkedin',
    sourceLabel: 'LinkedIn',
    state: diagnostics.sessionState === 'logged_in' ? 'logged_in' : diagnostics.state,
    sessionState: diagnostics.sessionState,
    sessionLabel: diagnostics.label,
    sessionReason: diagnostics.reason,
    currentUrl: page.url(),
    log: diagnostics.searchAllowed
      ? 'LinkedIn browser window is open and the saved session appears logged in.'
      : 'LinkedIn browser window is open. Suitor does not store credentials; use the browser window to log in.',
  });
  await screenshot(page, 'LinkedIn login/session page');
  const latestDiagnostics = await waitForManualLoginClose(page, diagnostics);
  await context.close().catch(() => {});
  status({
    activeSource: 'linkedin',
    sourceLabel: 'LinkedIn',
    state: latestDiagnostics.sessionState === 'logged_in' ? 'logged_in' : 'idle',
    sessionState: latestDiagnostics.sessionState,
    sessionLabel: latestDiagnostics.label,
    sessionReason: latestDiagnostics.reason,
    log: 'LinkedIn browser session closed. Cookies remain in the profile-local browser directory if login completed.',
  });
}

async function diagnoseLinkedInSession() {
  status({ activeSource: 'linkedin', sourceLabel: 'LinkedIn', state: 'diagnosing', log: 'Checking LinkedIn browser session without collecting jobs.' });
  const context = await launchContext(false);
  const page = context.pages()[0] || await context.newPage();
  try {
    await page.goto('https://www.linkedin.com/jobs/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await screenshot(page, 'LinkedIn session diagnostic');
    const diagnostics = await linkedInSessionDiagnostics(page);
    status({
      activeSource: 'linkedin',
      sourceLabel: 'LinkedIn',
      state: diagnostics.sessionState === 'logged_in' ? 'logged_in' : diagnostics.state,
      sessionState: diagnostics.sessionState,
      sessionLabel: diagnostics.label,
      sessionReason: diagnostics.reason,
      currentUrl: page.url(),
      log: `LinkedIn session diagnostic: ${diagnostics.label}. ${diagnostics.reason}`,
    });
    return diagnostics;
  } finally {
    await context.close().catch(() => {});
  }
}

async function openGoogleSession() {
  status({ activeSource: 'google', sourceLabel: 'Google Careers', state: 'launching', log: `Opening Google Careers browser session for ${CANDIDATE_FIRST}. Close the window when ready.` });
  const context = await launchContext(false);
  const page = context.pages()[0] || await context.newPage();
  await page.goto('https://www.google.com/about/careers/applications/jobs/results/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await screenshot(page, 'Google Careers session');
  await page.waitForEvent('close', { timeout: 0 }).catch(() => {});
  await context.close().catch(() => {});
  status({ activeSource: 'google', sourceLabel: 'Google Careers', state: 'idle', log: 'Google Careers browser session closed.' });
}

async function diagnoseGoogleSession() {
  status({ activeSource: 'google', sourceLabel: 'Google Careers', state: 'diagnosing', log: 'Checking Google Careers accessibility.' });
  const context = await launchContext(true);
  const page = context.pages()[0] || await context.newPage();
  try {
    await page.goto('https://www.google.com/about/careers/applications/jobs/results/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1000);
    await screenshot(page, 'Google Careers diagnostic');
    status({
      activeSource: 'google',
      sourceLabel: 'Google Careers',
      state: 'ready',
      sessionState: 'ready',
      sessionLabel: 'Accessible',
      sessionReason: 'Google Careers job results surface loaded.',
      currentUrl: page.url(),
      log: 'Google Careers session check succeeded.',
    });
  } finally {
    await context.close().catch(() => {});
  }
}

async function searchGoogleCareers(query, limit = 10) {
  try { if (existsSync(CANCEL_PATH)) rmSync(CANCEL_PATH, { force: true }); } catch {}
  const effectiveQuery = String(query || '').trim() || DEFAULT_QUERY;
  const searchUrl = `https://www.google.com/about/careers/applications/jobs/results/?q=${encodeURIComponent(effectiveQuery)}`;
  status({ activeSource: 'google', sourceLabel: 'Google Careers', state: 'launching', log: `Starting Google Careers search for: ${effectiveQuery}` });
  const context = await launchContext(true);
  const page = context.pages()[0] || await context.newPage();
  try {
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(2000);
    await screenshot(page, 'Google Careers search');
    const items = await page.evaluate(max => {
      const normalize = v => String(v || '').replace(/\s+/g, ' ').trim();
      const anchors = Array.from(document.querySelectorAll('a[href*="jobs/results/"]'));
      const seen = new Set();
      const out = [];
      for (const a of anchors) {
        const href = a.href || '';
        if (!/jobs\/results\/\d+/i.test(href) || seen.has(href)) continue;
        seen.add(href);
        const card = a.closest('li, div[role="listitem"], article, div') || a;
        const title = normalize(card.querySelector('h3, h2')?.innerText || a.innerText || 'Google Role');
        const text = normalize(card.innerText || '');
        out.push({
          title,
          company: 'Google',
          location: (text.match(/(?:Remote|[A-Z][a-z]+,\s*[A-Z]{2})/i) || [''])[0],
          url: href,
          source: 'google-browser',
          snippet: text.slice(0, 900),
          jdText: text.slice(0, 4000),
        });
        if (out.length >= max) break;
      }
      return out;
    }, limit);
    const payload = {
      generatedAt: now(),
      source: 'google',
      sourceLabel: 'Google Careers',
      query: effectiveQuery,
      results: items,
    };
    writeJsonAtomic(GOOGLE_RESULTS_PATH, payload);
    status({
      activeSource: 'google',
      sourceLabel: 'Google Careers',
      state: 'done',
      currentUrl: page.url(),
      resultCount: items.length,
      log: `Google Careers browser search saved ${items.length} candidate result(s).`,
    });
    return items;
  } finally {
    await context.close().catch(() => {});
  }
}

function parseArgs() {
  const args = new Map();
  for (let i = 2; i < process.argv.length; i += 1) {
    const item = process.argv[i];
    if (item.startsWith('--')) {
      const key = item.slice(2);
      const value = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : 'true';
      args.set(key, value);
    } else if (!args.has('command')) {
      args.set('command', item);
    }
  }
  return args;
}

export function isUsLinkedInLocation(location) {
  const value = String(location || '').trim();
  if (!value) return true;
  return /^(united states(?: of america)?|usa|u\.s\.a\.?|u\.s\.?|us)$/i.test(value);
}

export function linkedInSearchUrl(query, options = {}) {
  const envLoc = process.env.SUITOR_LINKEDIN_LOCATION !== undefined ? String(process.env.SUITOR_LINKEDIN_LOCATION).trim() : DEFAULT_LOCATION;
  const location = options.location !== undefined ? String(options.location || '').trim() : envLoc;
  const rawGeo = options.geoId !== undefined ? String(options.geoId || '').trim() : String(process.env.SUITOR_LINKEDIN_GEO_ID ?? RAW_GEO_ID).trim();
  const geoExplicit = options.geoId !== undefined ? Boolean(rawGeo) : (process.env.SUITOR_LINKEDIN_GEO_ID !== undefined ? Boolean(rawGeo) : GEO_ID_EXPLICIT);
  const geoId = (/^(none|off|0)$/i.test(rawGeo) ? '' : (rawGeo || '103644278'));
  const rawSalary = options.salaryBucket !== undefined ? String(options.salaryBucket) : String(process.env.SUITOR_LINKEDIN_SALARY_BUCKET ?? DEFAULT_SALARY_BUCKET);
  const salaryBucket = /^(none|off|0)$/i.test(rawSalary.trim()) ? '' : rawSalary.trim();

  const params = new URLSearchParams();
  params.set('keywords', query || DEFAULT_QUERY);
  if (location) params.set('location', location);
  if (geoId && (geoExplicit || isUsLinkedInLocation(location))) {
    params.set('geoId', geoId);
  }
  if (DEFAULT_WORKPLACE) params.set('f_WT', DEFAULT_WORKPLACE);
  if (DEFAULT_RECENCY) params.set('f_TPR', DEFAULT_RECENCY);
  if (DEFAULT_EXPERIENCE) params.set('f_E', DEFAULT_EXPERIENCE);
  if (salaryBucket) params.set('f_SB2', salaryBucket);
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

export function linkedInFilterSummary() {
  const workplace = DEFAULT_WORKPLACE === '2' ? 'Remote' : DEFAULT_WORKPLACE ? `Workplace ${DEFAULT_WORKPLACE}` : 'Any workplace';
  const recency = DEFAULT_RECENCY === 'r604800' ? 'Past week' : DEFAULT_RECENCY === 'r86400' ? 'Past 24 hours' : DEFAULT_RECENCY || 'Any recency';
  const experience = DEFAULT_EXPERIENCE ? 'Mid-Senior, Director, Executive' : 'Any level';
  const salary = DEFAULT_SALARY_BUCKET ? `LinkedIn salary bucket ${DEFAULT_SALARY_BUCKET}` : 'No salary bucket';
  return `${workplace}; ${DEFAULT_LOCATION}; ${recency}; ${experience}; ${salary}; Easy Apply excluded after result extraction.`;
}

export function classifyLinkedInSessionSnapshot(snapshot = {}) {
  const url = String(snapshot.url || '').toLowerCase();
  const text = String(snapshot.text || '').toLowerCase();
  const haystack = `${url} ${text}`;
  const hasLoginInput = Boolean(snapshot.hasLoginInput);
  const hasChallenge = Boolean(snapshot.hasChallenge)
    || /\b(checkpoint|captcha|security verification|unusual activity|verify you|verify your identity|quick security check)\b/i.test(haystack);
  if (hasChallenge) {
    return {
      sessionState: 'blocked',
      state: 'blocked',
      label: 'Blocked or checkpointed',
      searchAllowed: false,
      reason: 'LinkedIn is showing a security checkpoint, captcha, or unusual-activity page.',
    };
  }
  if (hasLoginInput || /\/login|uas\/login|session_redirect|login-submit/.test(url)) {
    return {
      sessionState: 'needs_login',
      state: 'needs_login',
      label: 'Needs login',
      searchAllowed: false,
      reason: 'LinkedIn is asking for a manual login in the profile-local browser session.',
    };
  }
  const hasLoggedInNav = Boolean(snapshot.hasLoggedInNav)
    || /\b(messaging|notifications|my network|me profile|start a post)\b/i.test(text);
  const hasJobsSurface = Boolean(snapshot.hasJobsSurface)
    || /\/jobs/.test(url)
    || /\b(top jobs for you|job collections|jobs you may be interested in|currentjobid|jobs-search)\b/i.test(text);
  if (hasLoggedInNav || hasJobsSurface) {
    return {
      sessionState: 'logged_in',
      state: 'ready',
      label: 'Logged in',
      searchAllowed: true,
      reason: hasLoggedInNav ? 'LinkedIn navigation markers are visible.' : 'LinkedIn jobs surface is visible without a login prompt.',
    };
  }
  return {
    sessionState: 'unknown',
    state: 'unknown',
    label: 'Unknown',
    searchAllowed: false,
    reason: 'Suitor could not confirm whether LinkedIn is logged in.',
  };
}

async function linkedInSessionDiagnostics(page) {
  const snapshot = await page.evaluate(() => {
    const text = String(document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 6000);
    return {
      url: location.href,
      text,
      hasLoginInput: Boolean(document.querySelector('input[name="session_key"], input[name="session_password"], input#username, input#password')),
      hasChallenge: Boolean(document.querySelector('[id*="captcha" i], [class*="captcha" i], form[action*="checkpoint"], input[name="pin"]')),
      hasLoggedInNav: Boolean(document.querySelector('a[href*="/feed/"], a[href*="/mynetwork/"], a[href*="/messaging/"], a[href*="/notifications/"], button[aria-label*="Me" i]')),
      hasJobsSurface: Boolean(document.querySelector('a[href*="/jobs/view/"], [componentkey^="job-card-component-ref-"], [data-view-name="job-card"], [data-job-id], .jobs-search-results-list, .jobs-search__job-details--wrapper, .jobs-home-scalable-nav, .jobs-details')),
    };
  }).catch(() => ({
    url: page.url(),
    text: '',
    hasLoginInput: false,
    hasChallenge: false,
    hasLoggedInNav: false,
    hasJobsSurface: false,
  }));
  return classifyLinkedInSessionSnapshot({ ...snapshot, url: snapshot.url || page.url() });
}

export function isBlockedSourceResult(result = {}) {
  const haystack = [
    result.company,
    result.title,
    result.location,
    result.source,
    result.snippet,
    result.jdText,
    result.url,
  ].filter(Boolean).join(' ');
  return BLOCKED_SOURCE_COMPANY_RE.test(haystack);
}

export function linkedInJobKey(value = {}) {
  const rawUrl = typeof value === 'string' ? value : value.url;
  const url = String(rawUrl || '').trim();
  try {
    const parsed = new URL(url);
    const currentJobId = parsed.searchParams.get('currentJobId');
    if (currentJobId) return `linkedin:${currentJobId}`;
    const match = parsed.pathname.match(/\/jobs\/view\/(\d+)/i);
    if (match) return `linkedin:${match[1]}`;
    return `${parsed.origin}${parsed.pathname}`.toLowerCase();
  } catch {
    return url.split('?')[0].toLowerCase();
  }
}

export async function collectLinkedInJobSeeds(page, limit, excludedKeys = []) {
  return page.evaluate(({ max, excluded }) => {
    const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
    const cardLines = value => String(value || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split(/\n|\s{2,}/)
      .map(line => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const cleanCardTitle = value => normalize(value)
      .replace(/^selected,\s*/i, '')
      .replace(/\s*\(verified job\)$/i, '')
      .trim();
    const isNonJobUiText = value => /^(?:share negative feedback|share feedback|give feedback|dismiss|hide job|save job|reset|clear|skip to\b|jobs|my network|messaging|notifications|for business|try premium|learn more|cancel|close)$/i.test(value)
      || /negative feedback|not helpful|why are these results/i.test(value);
    const isCardBadgeOrMetaLine = value => /^(?:promoted|viewed|applied|saved|easy apply|actively reviewing|be an early applicant|posted \d+|\d+\s+(?:minute|hour|day|week|month)s?\s+ago|reposted|\$\s?\d+|within \d+ miles|remote|hybrid|on-site)$/i.test(value);
    const extractSalaryText = line => {
      const cleaned = String(line || '').replace(/\s*(?:\u00B7|-\s*401\(k\)|\+\d+\s*benefit).*$/i, '').trim();
      return cleaned || line;
    };
    const salaryPattern = /\$\s?\d+(?:,\d{3})?(?:\.\d+)?\s*(?:K|k|M|m)?(?:\/\s*(?:yr|year)|\s*per\s+year)?(?:\s*(?:-|–|—|to)\s*\$?\s?\d+(?:,\d{3})?(?:\.\d+)?\s*(?:K|k|M|m)?(?:\/\s*(?:yr|year)|\s*per\s+year)?)?/i;
    const locationPattern = /remote|hybrid|on-site|united states|canada|united kingdom|\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*,\s*[A-Z]{2}\b/i;

    const canonicalJobUrl = rawUrl => {
      const url = String(rawUrl || '').trim();
      try {
        const parsed = new URL(url);
        const currentJobId = parsed.searchParams.get('currentJobId');
        if (currentJobId && /^\d+$/.test(currentJobId)) return `https://www.linkedin.com/jobs/view/${currentJobId}/`;
        const match = parsed.pathname.match(/\/jobs\/view\/(\d+)/i);
        if (match) return `https://www.linkedin.com/jobs/view/${match[1]}/`;
        return `${parsed.origin}${parsed.pathname}`;
      } catch {
        return url.split('?')[0];
      }
    };
    const jobKey = rawUrl => {
      const url = String(rawUrl || '').trim();
      try {
        const parsed = new URL(url);
        const currentJobId = parsed.searchParams.get('currentJobId');
        if (currentJobId) return `linkedin:${currentJobId}`;
        const match = parsed.pathname.match(/\/jobs\/view\/(\d+)/i);
        if (match) return `linkedin:${match[1]}`;
        return `${parsed.origin}${parsed.pathname}`.toLowerCase();
      } catch {
        return url.split('?')[0].toLowerCase();
      }
    };

    const excludedSet = new Set(excluded || []);
    const rows = [];
    const seen = new Set();
    let visibleCount = 0;

    // 1. Modern LinkedIn SDUI job cards (/jobs/search-results/)
    const sduiCards = Array.from(document.querySelectorAll('[role="button"][componentkey^="job-card-component-ref-"], [componentkey^="job-card-component-ref-"]'));
    const seenSduiIds = new Set();
    for (const card of sduiCards) {
      const compKey = String(card.getAttribute('componentkey') || '');
      const idMatch = compKey.match(/job-card-component-ref-(\d+)/i);
      if (!idMatch) continue;
      const jobId = idMatch[1];
      if (seenSduiIds.has(jobId)) continue;
      seenSduiIds.add(jobId);
      visibleCount += 1;
      const key = `linkedin:${jobId}`;
      const href = `https://www.linkedin.com/jobs/view/${jobId}/`;
      if (seen.has(key) || excludedSet.has(key)) continue;
      const lines = cardLines(card.innerText || '');
      if (!lines.length) continue;
      const cleanedFirst = cleanCardTitle(lines[0]);
      const cleanedSecond = lines[1] ? cleanCardTitle(lines[1]) : '';
      const hasDuplicateHeader = Boolean(cleanedSecond && cleanedSecond === cleanedFirst);
      const title = cleanedFirst;
      if (!title || title.length < 4 || isNonJobUiText(title)) continue;
      seen.add(key);
      const metaLines = lines.slice(hasDuplicateHeader ? 2 : 1);
      const company = metaLines.find(line => line !== title && cleanCardTitle(line) !== title && !isCardBadgeOrMetaLine(line) && !salaryPattern.test(line) && line.length > 1 && line.length < 80) || '';
      const location = metaLines.find(line => line !== company && locationPattern.test(line)) || '';
      const rawSalary = metaLines.find(line => salaryPattern.test(line)) || '';
      const salary = rawSalary ? extractSalaryText(rawSalary) : '';
      rows.push({
        key,
        title,
        company,
        location,
        salary,
        compensation: salary,
        url: href,
        source: 'linkedin-browser',
        snippet: lines.join(' ').slice(0, 700),
      });
      if (rows.length >= max) return { rows, visibleCount };
    }

    // 2. Classic anchor-based cards
    const anchors = Array.from(document.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'));
    for (const anchor of anchors) {
      const rawHref = anchor.href || '';
      const isDirectJobView = /\/jobs\/view\/\d+/i.test(rawHref);
      const jobCardContainer = anchor.closest('[data-job-id], .job-card-container, .jobs-search-results__list-item, .scaffold-layout__list-item, li');
      if (!isDirectJobView && !jobCardContainer) continue;
      const ariaLabel = normalize(anchor.getAttribute('aria-label') || '');
      const title = cleanCardTitle(anchor.innerText || ariaLabel || '');
      if (!title || title.length < 4 || isNonJobUiText(title) || isNonJobUiText(ariaLabel)) continue;
      visibleCount += 1;
      if (rows.length >= max) break;
      const href = canonicalJobUrl(rawHref);
      const key = jobKey(rawHref || href);
      if (!href || seen.has(key) || excludedSet.has(key)) continue;
      seen.add(key);
      const card = jobCardContainer || anchor.closest('li, div');
      const lines = cardLines(card?.innerText || '');
      const text = lines.join(' ') || normalize(card?.innerText || '');
      const company = lines.find(line => line !== title && cleanCardTitle(line) !== title && !isCardBadgeOrMetaLine(line) && line.length > 1 && line.length < 80) || '';
      const location = lines.find(line => line !== company && locationPattern.test(line)) || '';
      const rawSalary = lines.find(line => salaryPattern.test(line)) || '';
      const salary = rawSalary ? extractSalaryText(rawSalary) : '';
      rows.push({ key, title, company, location, salary, compensation: salary, url: href, source: 'linkedin-browser', snippet: text.slice(0, 700) });
      if (rows.length >= max) break;
    }

    // 3. Card-only nodes without /jobs/view/ anchors ([data-job-id], [data-occludable-job-id])
    const dataCards = Array.from(document.querySelectorAll('[data-job-id], li[data-occludable-job-id]'));
    for (const card of dataCards) {
      if (rows.length >= max) break;
      const id = String(card.getAttribute('data-job-id') || card.getAttribute('data-occludable-job-id') || '').trim();
      if (!/^\d+$/.test(id)) continue;
      visibleCount += 1;
      const key = `linkedin:${id}`;
      if (seen.has(key) || excludedSet.has(key)) continue;
      const lines = cardLines(card.innerText || '');
      if (!lines.length) continue;
      const title = cleanCardTitle(lines[0]);
      if (!title || title.length < 4 || isNonJobUiText(title)) continue;
      seen.add(key);
      const meta = lines.slice(1);
      const company = meta.find(line => line !== title && !isCardBadgeOrMetaLine(line) && line.length > 1 && line.length < 80) || '';
      const location = meta.find(line => line !== company && locationPattern.test(line)) || '';
      const rawSalary = meta.find(line => salaryPattern.test(line)) || '';
      const salary = rawSalary ? extractSalaryText(rawSalary) : '';
      rows.push({
        key,
        title,
        company,
        location,
        salary,
        compensation: salary,
        url: `https://www.linkedin.com/jobs/view/${id}/`,
        source: 'linkedin-browser',
        snippet: lines.join(' ').slice(0, 700),
      });
    }

    return { rows, visibleCount };
  }, { max: limit, excluded: excludedKeys });
}

async function scrollLinkedInResultsPane(page) {
  return page.evaluate(() => {
    const candidates = [
      '[componentkey="SearchResultsMainContent"]',
      '.jobs-search-results-list',
      '.scaffold-layout__list',
      '.scaffold-layout__list-container',
      '[aria-label*="Search results" i]',
      '[data-results-list-top-scroll-sentinel]',
    ];
    const containers = candidates
      .map(selector => document.querySelector(selector))
      .filter(Boolean);
    const scrollables = Array.from(document.querySelectorAll('main, section, div, ul'))
      .filter(node => node && node.scrollHeight > node.clientHeight + 200);
    const all = [...containers, ...scrollables];
    const target = all.find(node => (
      node.scrollHeight > node.clientHeight + 200
      && node.querySelector('[componentkey^="job-card-component-ref-"], [data-job-id], a[href*="/jobs/view/"]')
      && !/\babout the job\b/i.test(String(node.innerText || ''))
    )) || all.find(node => {
      const text = String(node.innerText || '');
      return node.scrollHeight > node.clientHeight + 200 && /apply|promoted|viewed|remote|hybrid/i.test(text);
    }) || all.find(node => node.scrollHeight > node.clientHeight + 200);
    if (!target) {
      const before = window.scrollY;
      window.scrollBy(0, Math.max(700, Math.floor(window.innerHeight * 0.8)));
      return {
        mode: 'window',
        before,
        after: window.scrollY,
        max: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        moved: window.scrollY !== before,
      };
    }
    const before = target.scrollTop;
    const delta = Math.max(650, Math.floor(target.clientHeight * 0.85));
    target.scrollBy(0, delta);
    return {
      mode: target.className || target.getAttribute('aria-label') || target.tagName || 'results-pane',
      before,
      after: target.scrollTop,
      max: Math.max(0, target.scrollHeight - target.clientHeight),
      moved: target.scrollTop !== before,
    };
  }).catch(() => ({ mode: 'unknown', before: 0, after: 0, max: 0, moved: false }));
}

async function enrichLinkedInJob(page, seed) {
  try {
    await page.evaluate(seedData => {
      const clean = String(seedData.url || '').split('?')[0];
      const idMatch = String(seedData.key || '').match(/^linkedin:(\d+)/i) || clean.match(/\/jobs\/view\/(\d+)/i);
      const jobId = idMatch ? idMatch[1] : '';
      const sdui = jobId ? document.querySelector(`[componentkey="job-card-component-ref-${jobId}"]`) : null;
      const link = Array.from(document.querySelectorAll('a[href*="/jobs/view/"], a[href*="currentJobId="]'))
        .find(anchor => (jobId && anchor.href.includes(jobId)) || String(anchor.href || '').split('?')[0] === clean);
      const dataCard = !sdui && !link && jobId
        ? document.querySelector(`[data-job-id="${jobId}"], li[data-occludable-job-id="${jobId}"]`)
        : null;
      const target = sdui || link?.closest('[data-job-id], li, div') || dataCard || link;
      (target || link)?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      if (link) link.click?.();
      else target?.click?.();
    }, seed);
    await page.waitForTimeout(1400);
    await screenshot(page, `LinkedIn detail: ${seed.title}`);
  } catch {}

  const detail = await page.evaluate(seedData => {
    const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
    const detailRoot = document.querySelector('[componentkey*="JobDetails"], .jobs-search__job-details--wrapper, .jobs-details, .jobs-details__main-content, main') || document.body;
    const actionNodes = Array.from(detailRoot.querySelectorAll('button, a'));
    const buttonTexts = actionNodes.map(node => normalize(node.innerText || node.getAttribute('aria-label') || '')).filter(Boolean);
    const easyApply = buttonTexts.some(text => /^easy apply\b/i.test(text));
    const applyButton = buttonTexts.find(text => /^apply\b/i.test(text) || /apply on company website/i.test(text)) || '';
    const applyHref = !easyApply
      ? (actionNodes.find(node => {
          const text = normalize(node.innerText || node.getAttribute('aria-label') || '');
          return /^apply\b/i.test(text) || /apply on company website/i.test(text);
        })?.href || '')
      : '';
    const detailText = normalize(detailRoot?.innerText || '');
    const descriptionRoot = document.querySelector('.jobs-description, .jobs-box__html-content, .jobs-description-content__text, #job-details');
    const description = normalize(descriptionRoot?.innerText || '');
    const title = normalize(document.querySelector('.jobs-unified-top-card__job-title, h1')?.innerText) || seedData.title;
    const company = normalize(document.querySelector('.jobs-unified-top-card__company-name, .job-details-jobs-unified-top-card__company-name')?.innerText) || seedData.company;
    const location = normalize(document.querySelector('.jobs-unified-top-card__bullet, .job-details-jobs-unified-top-card__primary-description-container span')?.innerText) || seedData.location;
    const jdText = [
      title ? `Title: ${title}` : '',
      company ? `Company: ${company}` : '',
      location ? `Location: ${location}` : '',
      seedData.salary ? `Compensation: ${seedData.salary}` : '',
      applyButton ? `Apply button: ${applyButton}` : '',
      description || detailText,
    ].filter(Boolean).join('\n\n').slice(0, 15000);
    return {
      ...seedData,
      title,
      company,
      location,
      applyType: easyApply ? 'Easy Apply' : (applyButton || 'Apply type not detected'),
      applyHref,
      jdText,
      snippet: jdText || seedData.snippet,
      needsDetails: jdText.length < 900,
    };
  }, seed);

  if (!/easy apply/i.test(detail.applyType || '') && detail.applyHref && String(detail.jdText || '').length < 1200) {
    let externalPage;
    try {
      status({ state: 'extracting', currentUrl: page.url(), log: `Opening non-Easy-Apply link for more JD detail: ${detail.title}` });
      externalPage = await page.context().newPage();
      await externalPage.goto(detail.applyHref, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await externalPage.waitForTimeout(1600);
      const externalText = await externalPage.evaluate(() => String(document.body?.innerText || '').replace(/\s+/g, ' ').trim()).catch(() => '');
      if (externalText.length > 500) {
        detail.jdText = `${detail.jdText}\n\nExternal apply page detail:\n${externalText.slice(0, 9000)}`;
        detail.snippet = detail.jdText;
        detail.needsDetails = detail.jdText.length < 900;
        status({ state: 'extracting', currentUrl: page.url(), log: `Captured ${externalText.length} chars from non-Easy-Apply destination for ${detail.title}.` });
      }
    } catch (err) {
      status({ state: 'extracting', currentUrl: page.url(), log: `Could not extract non-Easy-Apply destination for ${detail.title}: ${err.message}` });
    } finally {
      await externalPage?.close().catch(() => {});
    }
  }

  return detail;
}

export async function extractLinkedInJobs(page, limit, options = {}) {
  const seenKeys = options.seenKeys instanceof Set ? options.seenKeys : new Set();
  const seedLimit = Math.max(
    Number(options.seedLimit || 0) || 0,
    Math.max(limit * 2, limit + 6),
  );
  const collected = await collectLinkedInJobSeeds(page, seedLimit, Array.from(seenKeys));
  const seeds = Array.isArray(collected) ? collected : collected.rows;
  const stats = {
    visibleCount: Array.isArray(collected) ? seeds.length : collected.visibleCount,
    newSeedCount: seeds.length,
    opened: 0,
    captured: 0,
    skippedBlocked: 0,
    skippedEasyApply: 0,
  };
  const enriched = [];
  for (const seed of seeds) {
    if (cancelled()) break;
    const key = seed.key || linkedInJobKey(seed);
    if (key) seenKeys.add(key);
    if (isBlockedSourceResult(seed)) {
      stats.skippedBlocked += 1;
      status({ state: 'extracting', currentUrl: page.url(), log: `Skipped blocked job-source result: ${seed.title}` });
      continue;
    }
    stats.opened += 1;
    status({ state: 'extracting', currentUrl: page.url(), log: `Opening LinkedIn result for detail extraction: ${seed.title}` });
    const detail = await enrichLinkedInJob(page, seed);
    detail.key = detail.key || key;
    if (isBlockedSourceResult(detail)) {
      stats.skippedBlocked += 1;
      status({ state: 'extracting', currentUrl: page.url(), log: `Skipped blocked job-source result: ${detail.title}` });
      continue;
    }
    if (/easy apply/i.test(detail.applyType || '')) {
      stats.skippedEasyApply += 1;
      status({ state: 'extracting', currentUrl: page.url(), log: `Skipped Easy Apply result: ${detail.title}` });
      continue;
    }
    enriched.push(detail);
    stats.captured += 1;
    status({ state: 'extracting', currentUrl: page.url(), log: `Captured LinkedIn detail for ${detail.title} (${detail.jdText?.length || 0} chars).` });
    if (enriched.length >= limit) break;
  }
  if (options.includeStats) return { items: enriched, stats };
  return enriched;
}

async function searchSingleLinkedInLane(page, laneQuery, limit, floors) {
  const results = [];
  await page.goto(linkedInSearchUrl(laneQuery), { waitUntil: 'domcontentloaded', timeout: 60000 });
  status({ state: 'searching', currentUrl: page.url(), log: `LinkedIn search page loaded for: ${laneQuery}` });
  await screenshot(page, `search loaded (${laneQuery})`);
  const diagnostics = await linkedInSessionDiagnostics(page);
  status({
    state: diagnostics.searchAllowed ? 'searching' : diagnostics.state,
    sessionState: diagnostics.sessionState,
    sessionLabel: diagnostics.label,
    sessionReason: diagnostics.reason,
    currentUrl: page.url(),
    log: `LinkedIn session check: ${diagnostics.label}. ${diagnostics.reason}`,
  });
  if (!diagnostics.searchAllowed) {
    const nextStep = diagnostics.sessionState === 'needs_login'
      ? 'Click Open LinkedIn Session, log in manually, close the browser, then run search again.'
      : 'Open LinkedIn manually in the profile-local browser session and resolve the page before searching again.';
    status({ state: diagnostics.state, currentUrl: page.url(), log: `${diagnostics.reason} ${nextStep}` });
    return { results: [], skippedBelowComp: [], inspectedUniqueCount: 0, filters: linkedInFilterSummary(), abortedSession: true };
  }
  const seenKeys = new Set();
  const inspectTarget = Math.max(limit, Math.min(Number(envValue('SUITOR_LINKEDIN_INSPECT_LIMIT', 'SUITOR_LINKEDIN_INSPECT_LIMIT', Math.max(25, limit * 5))) || Math.max(25, limit * 5), 50));
  let stagnantPasses = 0;
  for (let step = 0; step < LINKEDIN_MAX_PASSES; step += 1) {
    if (cancelled()) {
      status({ state: 'cancelled', currentUrl: page.url(), log: 'LinkedIn browser search was cancelled.' });
      return { results, skippedBelowComp: [], inspectedUniqueCount: seenKeys.size, filters: linkedInFilterSummary(), cancelled: true };
    }
    await page.waitForTimeout(1800 + step * 400);
    await screenshot(page, `search pass ${step + 1}`);
    const remainingEligibleSlots = Math.max(1, limit - results.length);
    const { items: batch, stats } = await extractLinkedInJobs(page, remainingEligibleSlots, {
      seenKeys,
      includeStats: true,
      seedLimit: Math.min(10, Math.max(remainingEligibleSlots * 2, 6)),
    });
    for (const item of batch) {
      const key = item.key || linkedInJobKey(item);
      if (!results.some(existing => (existing.key || linkedInJobKey(existing)) === key)) results.push(item);
    }
    const scroll = await scrollLinkedInResultsPane(page);
    const noNew = !stats.newSeedCount;
    stagnantPasses = noNew ? stagnantPasses + 1 : 0;
    status({
      state: 'searching',
      currentUrl: page.url(),
      log: `LinkedIn pass ${step + 1}: ${stats.visibleCount} visible, ${stats.newSeedCount} new, ${stats.opened} opened, ${stats.captured} captured, ${stats.skippedEasyApply} Easy Apply skipped, ${stats.skippedBlocked} blocked-source skipped. ${seenKeys.size}/${inspectTarget} unique inspected; ${results.length}/${limit} candidate details captured. Scroll ${scroll.moved ? 'advanced' : 'did not advance'}.`,
    });
    if (results.length >= limit) break;
    if (seenKeys.size >= inspectTarget) break;
    if (stagnantPasses >= LINKEDIN_STAGNANT_PASS_LIMIT) break;
  }
  const sourceFiltered = results.filter(result => !isBlockedSourceResult(result));
  const skippedBelowComp = sourceFiltered.filter(result => isKnownBelowCompFloor(result, floors));
  const eligibleResults = sourceFiltered.filter(result => !isKnownBelowCompFloor(result, floors));
  return {
    results: eligibleResults.slice(0, limit),
    skippedBelowComp: skippedBelowComp.map(result => ({
      title: result.title || '',
      company: result.company || '',
      location: result.location || '',
      url: result.url || '',
      compensation: compensationRangeFromText([result.compensation, result.salary, result.snippet, result.jdText].filter(Boolean).join('\n'))?.text || '',
    })),
    inspectedUniqueCount: seenKeys.size,
    filters: linkedInFilterSummary(),
    cancelled: cancelled(),
  };
}

async function searchLinkedIn(rawQuery, limit = 10) {
  // Clear stale cancel flag ONLY once before the multi-lane run begins so cancelling mid-lane stops all remaining lanes.
  try { if (existsSync(CANCEL_PATH)) rmSync(CANCEL_PATH, { force: true }); } catch {}
  const queries = splitQueries(rawQuery || DEFAULT_QUERY);
  const lanes = (queries.length ? queries : [DEFAULT_QUERY]).map(q => ({ query: q }));
  status({ activeSource: 'linkedin', sourceLabel: 'LinkedIn', state: 'launching', log: `Starting LinkedIn browser search (${lanes.length} lane${lanes.length === 1 ? '' : 's'}, up to ${limit} per lane)` });
  status({ activeSource: 'linkedin', sourceLabel: 'LinkedIn', state: 'launching', log: `Applying LinkedIn filters: ${linkedInFilterSummary()}` });
  const context = await launchContext(false);
  const page = context.pages()[0] || await context.newPage();
  const floors = configuredCompFloors();
  try {
    let abortedSession = false;
    const summary = await runSearchLanes(
      lanes,
      limit,
      async (laneQuery, perLane) => {
        const res = await searchSingleLinkedInLane(page, laneQuery, perLane, floors);
        if (res.abortedSession) {
          abortedSession = true;
          return { ...res, cancelled: true };
        }
        return res;
      },
      msg => status({ activeSource: 'linkedin', sourceLabel: 'LinkedIn', state: 'searching', log: msg }),
      () => cancelled(),
    );
    if (abortedSession) return [];
    const payload = {
      generatedAt: now(),
      source: 'linkedin',
      sourceLabel: 'LinkedIn',
      query: summary.query,
      lanes: summary.lanes,
      filters: summary.filters || linkedInFilterSummary(),
      compFloor: floors.defaultFloor,
      inspectedUniqueCount: summary.inspectedUniqueCount,
      skippedBelowComp: summary.skippedBelowComp,
      results: summary.results,
    };
    writeJsonAtomic(RESULTS_PATH, payload);
    status({
      activeSource: 'linkedin',
      sourceLabel: 'LinkedIn',
      state: summary.cancelled ? 'cancelled' : 'done',
      currentUrl: page.url(),
      resultCount: payload.results.length,
      log: `LinkedIn browser search saved ${payload.results.length} candidate results.${payload.skippedBelowComp.length ? ` Skipped ${payload.skippedBelowComp.length} result${payload.skippedBelowComp.length === 1 ? '' : 's'} with explicit below-floor compensation.` : ''}`,
    });
    return payload.results;
  } finally {
    await context.close().catch(() => {});
  }
}

async function main() {
  const args = parseArgs();
  const command = args.get('command') || args.get('cmd') || 'status';
  if (command === 'status') {
    console.log(JSON.stringify(status(), null, 2));
    return;
  }
  if (command === 'cancel') {
    writeTextAtomic(CANCEL_PATH, now());
    status({ state: 'cancelled', log: 'Cancel requested.' });
    return;
  }
  if (command === 'open-login') {
    await openLogin();
    return;
  }
  if (command === 'diagnose-linkedin') {
    await diagnoseLinkedInSession();
    return;
  }
  if (command === 'linkedin-search') {
    const query = args.get('query') || DEFAULT_QUERY;
    const limit = Number(args.get('limit') || envValue('SUITOR_LINKEDIN_LIMIT', 'SUITOR_LINKEDIN_LIMIT', 10));
    await searchLinkedIn(query, limit);
    return;
  }
  if (command === 'open-google') {
    await openGoogleSession();
    return;
  }
  if (command === 'diagnose-google') {
    await diagnoseGoogleSession();
    return;
  }
  if (command === 'google-search') {
    const query = args.get('query') || DEFAULT_QUERY;
    const limit = Number(args.get('limit') || 10);
    await searchGoogleCareers(query, limit);
    return;
  }
  throw new Error(`Unknown browser command: ${command}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    if (isProfileAlreadyOpenError(err)) {
      const message = profileAlreadyOpenMessage();
      status({ state: 'needs_close', log: message });
      console.error(message);
      process.exit(0);
    }
    status({ state: 'error', log: err.message });
    console.error(err.message);
    process.exit(1);
  });
}
