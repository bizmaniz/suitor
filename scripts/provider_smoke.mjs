#!/usr/bin/env node

import { readFileSync, readdirSync } from 'fs';
import { pathToFileURL } from 'url';
import { basename, resolve } from 'path';
import { makeHttpCtx } from '../providers/_http.mjs';

const APP_ROOT = resolve(import.meta.dirname, '..');
const PROVIDERS_DIR = resolve(APP_ROOT, 'providers');
const REGRESSION_PROVIDER_ADAPTERS_PATH = resolve(APP_ROOT, 'scripts', 'regression_provider_adapters.mjs');
const CRITICAL_DIRECT_PROVIDER_LIVE_SMOKE_CANDIDATES = [
  'greenhouse',
  'ashby',
  'lever',
  'builtin',
  'chiefofstaffjob',
  'cosnetwork',
  'ycombinator',
  'himalayas',
];

const smokeEntries = {
  greenhouse: {
    name: 'HubSpot',
    api: 'https://boards-api.greenhouse.io/v1/boards/hubspotjobs/jobs',
  },
  ashby: {
    name: 'Mercor',
    careers_url: 'https://jobs.ashbyhq.com/mercor',
  },
  lever: {
    name: 'Highspot',
    careers_url: 'https://jobs.lever.co/highspot',
  },
  builtin: {
    name: 'BuiltIn Operations',
    provider: 'builtin',
    search: 'Business Operations',
    builtin_include_terms: ['Operations'],
    limit: 5,
  },
  chiefofstaffjob: {
    name: 'Chief of Staff Job',
    provider: 'chiefofstaffjob',
    limit: 5,
  },
  cosnetwork: {
    name: 'Chief of Staff Network',
    provider: 'cosnetwork',
    limit: 5,
  },
  ycombinator: {
    name: 'YC Operations Remote',
    provider: 'ycombinator',
    yc_role: 'operations',
    remote: true,
    yc_exclude_terms: ['Intern'],
    limit: 5,
  },
  himalayas: {
    name: 'Himalayas Operations',
    provider: 'himalayas',
    himalayas_query: 'business operations',
    himalayas_country: 'US',
    himalayas_seniority: ['Director', 'Executive'],
    himalayas_exclude_terms: ['Intern'],
    limit: 5,
  },
  smartrecruiters: {
    name: 'M3 USA',
    smartrecruiters_company: 'M3USA',
  },
  workable: {
    name: '2070 Health',
    workable_account: '2070health',
  },
  workday: {
    name: 'Aspen Dental',
    workday_host: 'aspendental.wd1.myworkdayjobs.com',
    workday_tenant: 'aspendental',
    workday_site: 'Careers_Aspen_Dental',
    workday_search_texts: ['Director Operations'],
  },
  websearch: {
    name: 'Lever Websearch',
    careers_url: 'https://jobs.lever.co/',
    scan_method: 'websearch',
    scan_query: 'site:jobs.lever.co "Operations"',
  },
  adzuna: {
    name: 'Adzuna Remote Ops',
    scan_method: 'adzuna',
    adzuna_what: 'Director Operations',
    adzuna_where: 'Remote',
  },
  rippling: {
    name: 'Karoo Health',
    careers_url: 'https://ats.rippling.com/karoo-health/jobs',
  },
};

function providerNames() {
  return readdirSync(PROVIDERS_DIR, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.mjs') && !entry.name.startsWith('_'))
    .map(entry => basename(entry.name, '.mjs'))
    .sort();
}

function regressionCoveredProviderNames() {
  let source = '';
  try {
    source = readFileSync(REGRESSION_PROVIDER_ADAPTERS_PATH, 'utf-8');
  } catch {
    return [];
  }
  const names = new Set();
  for (const match of source.matchAll(/from\s+['"]\.\.\/providers\/([^/'"]+)\.mjs['"]/g)) {
    const name = String(match[1] || '').trim();
    if (name && !name.startsWith('_')) names.add(name);
  }
  return [...names].sort();
}

function usageText() {
  return `Suitor provider smoke

Usage:
  node scripts/provider_smoke.mjs [provider]
  node scripts/provider_smoke.mjs --coverage
  node scripts/provider_smoke.mjs --list

Notes:
  The default smoke run intentionally exercises only stable public live targets.
  Use --coverage to see which shared provider adapters are live-smoke covered,
  regression covered, or not yet covered by either check. Missing live-smoke
  entries do not mean the adapter is disabled; scan.mjs auto-loads every
  provider in providers/.
`;
}

function coverageReport() {
  const providers = providerNames();
  const liveSmokeProviders = Object.keys(smokeEntries).sort();
  const liveSmokeSet = new Set(liveSmokeProviders);
  const regressionCoveredProviders = regressionCoveredProviderNames();
  const regressionCoveredSet = new Set(regressionCoveredProviders);
  const notLiveSmokeConfigured = providers.filter(name => !liveSmokeSet.has(name));
  const notRegressionCovered = providers.filter(name => !regressionCoveredSet.has(name));
  const notCoveredByAnyCheck = providers.filter(name => !liveSmokeSet.has(name) && !regressionCoveredSet.has(name));
  const notLiveSmokeButRegressionCovered = providers.filter(name => !liveSmokeSet.has(name) && regressionCoveredSet.has(name));
  const criticalDirectProvidersWithoutLiveSmoke = CRITICAL_DIRECT_PROVIDER_LIVE_SMOKE_CANDIDATES
    .filter(name => providers.includes(name) && !liveSmokeSet.has(name));
  return {
    providerCount: providers.length,
    liveSmokeProviderCount: liveSmokeProviders.length,
    regressionCoveredProviderCount: regressionCoveredProviders.length,
    notCoveredByAnyCheckCount: notCoveredByAnyCheck.length,
    criticalDirectProvidersWithoutLiveSmokeCount: criticalDirectProvidersWithoutLiveSmoke.length,
    liveSmokeProviders,
    regressionCoveredProviders,
    criticalDirectProvidersWithoutLiveSmoke,
    notLiveSmokeConfigured,
    notLiveSmokeButRegressionCovered,
    notRegressionCovered,
    notCoveredByAnyCheck,
  };
}

function smokeEnvValue(name) {
  if (process.env[name]) return process.env[name];
  try {
    const text = readFileSync(resolve(APP_ROOT, '.env'), 'utf-8');
    const match = text.match(new RegExp(`^\\s*${name}\\s*=\\s*(.+?)\\s*$`, 'm'));
    return match ? match[1].replace(/^["']|["']$/g, '') : '';
  } catch {
    return '';
  }
}

function providerSmokeNote(name) {
  if (name === 'adzuna' && !(smokeEnvValue('ADZUNA_APP_ID') && smokeEnvValue('ADZUNA_APP_KEY'))) {
    return {
      disabled: true,
      disabledReason: 'ADZUNA_APP_ID and ADZUNA_APP_KEY are not configured',
    };
  }
  return {};
}

async function loadProvider(name) {
  const mod = await import(pathToFileURL(resolve(APP_ROOT, 'providers', `${name}.mjs`)).href);
  return mod.default;
}

async function smokeProvider(name) {
  if (!providerNames().includes(name)) {
    throw new Error(`Unknown provider "${name}". Run --list to see available providers.`);
  }
  const provider = await loadProvider(name);
  const entry = smokeEntries[name];
  if (!entry) throw new Error(`No smoke entry configured for provider "${name}"`);
  const jobs = await provider.fetch(entry, makeHttpCtx());
  return {
    provider: name,
    count: jobs.length,
    ...providerSmokeNote(name),
    sample: jobs.slice(0, 5),
  };
}

async function main() {
  const providerArg = process.argv[2];
  if (providerArg === '--help' || providerArg === '-h') {
    console.log(usageText());
    return;
  }
  if (providerArg === '--list') {
    console.log(providerNames().join('\n'));
    return;
  }
  if (providerArg === '--coverage') {
    console.log(JSON.stringify(coverageReport(), null, 2));
    return;
  }
  const names = providerArg ? [providerArg] : Object.keys(smokeEntries);
  for (const name of names) {
    const result = await smokeProvider(name);
    console.log(JSON.stringify(result, null, 2));
    if (result.count < 1 && result.provider !== 'adzuna') process.exitCode = 1;
  }
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
