#!/usr/bin/env node

/**
 * Profile-agnostic Source Audit & Tuning summary for Suitor.
 * Runs `scan.mjs --dry-run --json` against the active profile's `portals.yml`
 * and summarizes source yield, duplicate pressure, filter pressure, and next actions.
 */

import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { config as appConfig } from '../web/config.mjs';
import { childEnvForCli } from '../web/provider_secrets.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function writeJsonAtomic(filePath, value) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf-8');
  renameSync(tmp, filePath);
}

export function buildSourceAuditSummary(scanPayload = {}, { includeWebsearch = false } = {}) {
  const bySource = scanPayload?.bySource || {};
  const sourceRows = Object.entries(bySource)
    .map(([source, stats]) => ({
      source,
      targets: Number(stats.targets || 0),
      found: Number(stats.found || 0),
      added: Number(stats.added || 0),
      filtered: Number(stats.filtered || 0),
      dupes: Number(stats.dupes || 0),
      errors: Number(stats.errors || 0),
    }))
    .sort((a, b) => b.added - a.added || b.found - a.found || a.source.localeCompare(b.source));

  const freshSamples = (scanPayload?.newOffers || []).slice(0, 10).map(item => ({
    company: item.company || '',
    title: item.title || '',
    location: item.location || '',
    url: item.url || '',
    source: item.source || '',
  }));

  const nextActions = [];
  if (freshSamples.length > 0) {
    nextActions.push({
      id: 'verify-fresh-samples',
      title: `Verify ${Math.min(8, freshSamples.length)} of ${scanPayload?.newOffers?.length || freshSamples.length} fresh role sample(s)`,
      detail: 'Run Verified Scan to fetch full job descriptions and score candidate fit.',
    });
  }
  const errorSources = sourceRows.filter(row => row.errors > 0);
  if (errorSources.length > 0) {
    nextActions.push({
      id: 'review-source-errors',
      title: `Review ${errorSources.length} source(s) returning fetch errors`,
      detail: errorSources.map(row => `${row.source} (${row.errors})`).join(', '),
    });
  }
  if (!freshSamples.length) {
    nextActions.push({
      id: 'expand-target-boards',
      title: 'Add direct ATS board URLs or run a LinkedIn lane search',
      detail: 'Structured sources returned 0 net-new roles after deduplication and profile filters.',
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    scope: includeWebsearch ? 'structured + websearch' : 'structured sources only',
    companiesScanned: Number(scanPayload?.companiesScanned || 0),
    totalFound: Number(scanPayload?.totalFound || 0),
    freshCount: Number(scanPayload?.newOffers?.length || 0),
    totalDupes: Number(scanPayload?.totalDupes || 0),
    totalFilteredTitle: Number(scanPayload?.totalFilteredTitle || 0),
    totalFilteredLocation: Number(scanPayload?.totalFilteredLocation || 0),
    totalFilteredComp: Number(scanPayload?.totalFilteredComp || 0),
    sourceRows,
    freshSamples,
    errors: Array.isArray(scanPayload?.errors) ? scanPayload.errors.slice(0, 20) : [],
    nextActions,
  };
}

export function runSourceAudit({
  profileRoot = process.env.SUITOR_PROFILE_ROOT || appConfig.profileRoot,
  runtimeRoot = process.env.SUITOR_RUNTIME_ROOT || appConfig.runtimeRoot,
  portalsPath = process.env.SUITOR_PORTALS_PATH || resolve(profileRoot, 'portals.yml'),
  includeWebsearch = false,
  noWrite = false,
  extraEnv = {},
} = {}) {
  const args = [resolve(APP_ROOT, 'scan.mjs'), '--dry-run', '--json'];
  if (!includeWebsearch) args.push('--no-websearch');
  const result = spawnSync(process.execPath, args, {
    cwd: APP_ROOT,
    encoding: 'utf-8',
    env: {
      ...childEnvForCli(process.env),
      SUITOR_PROFILE_ROOT: profileRoot,
      SUITOR_RUNTIME_ROOT: runtimeRoot,
      SUITOR_PORTALS_PATH: portalsPath,
      ...extraEnv,
    },
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || 'Source audit scan failed.').trim().slice(0, 800));
  }
  const scanPayload = JSON.parse(result.stdout || '{}');
  const summary = buildSourceAuditSummary(scanPayload, { includeWebsearch });
  if (!noWrite && runtimeRoot) {
    writeJsonAtomic(resolve(runtimeRoot, 'source-audit.json'), summary);
  }
  return summary;
}

export function readCachedSourceAudit(runtimeRoot = process.env.SUITOR_RUNTIME_ROOT || appConfig.runtimeRoot) {
  if (!runtimeRoot) return null;
  const cachePath = resolve(runtimeRoot, 'source-audit.json');
  if (!existsSync(cachePath)) return null;
  try {
    return JSON.parse(readFileSync(cachePath, 'utf-8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const includeWebsearch = process.argv.includes('--with-websearch');
  const noWrite = process.argv.includes('--no-write');
  const summary = runSourceAudit({ includeWebsearch, noWrite });
  console.log(JSON.stringify(summary, null, 2));
}
