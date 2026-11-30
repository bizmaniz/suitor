#!/usr/bin/env node

import assert from 'assert/strict';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { waitForSuitorServer } from './regression_server_wait.mjs';
import { buildSourceAuditSummary } from './source_tuning.mjs';

const APP_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

// 1. Unit test buildSourceAuditSummary
const auditSummary = buildSourceAuditSummary({
  companiesScanned: 4,
  totalFound: 18,
  totalDupes: 10,
  totalFilteredTitle: 3,
  totalFilteredLocation: 1,
  totalFilteredComp: 2,
  newOffers: [
    { company: 'Acme', title: 'Director of Operations', location: 'Remote', url: 'https://boards.greenhouse.io/acme/jobs/1', source: 'greenhouse' },
    { company: 'Orbit', title: 'Chief of Staff', location: 'Remote', url: 'https://jobs.ashbyhq.com/orbit/2', source: 'ashby' },
  ],
  bySource: {
    greenhouse: { targets: 2, found: 12, added: 1, filtered: 4, dupes: 7, errors: 0 },
    ashby: { targets: 2, found: 6, added: 1, filtered: 2, dupes: 3, errors: 1 },
  },
  errors: [{ company: 'Orbit2', error: 'HTTP 404' }],
});
assert.equal(auditSummary.freshCount, 2);
assert.equal(auditSummary.totalFilteredComp, 2);
assert.equal(auditSummary.sourceRows.length, 2);
assert.ok(auditSummary.nextActions.some(a => a.id === 'verify-fresh-samples'));
assert.ok(auditSummary.nextActions.some(a => a.id === 'review-source-errors'));

// 2. End-to-end cohort conversion (21+ day stale silent vs <21 day recent open + cautions) & /api/source-tuning/audit
const profileRoot = mkdtempSync(join(tmpdir(), 'Suitor-learning-'));
const configDir = resolve(profileRoot, 'config');
const runtimeRoot = resolve(profileRoot, '.suitor-runtime');
const port = 26900 + Math.floor(Math.random() * 1000);
const tokenPath = resolve(runtimeRoot, 'learntest.app-token');

mkdirSync(configDir, { recursive: true });
mkdirSync(runtimeRoot, { recursive: true });
writeFileSync(resolve(profileRoot, 'Candidate Search Profile.md'), '# Candidate Search Profile\n', 'utf-8');
writeFileSync(resolve(profileRoot, 'Candidate Search Profile.json'), JSON.stringify({
  scoring: { thresholds: { shortlist: 75, manual_review_min: 65, reject_below: 65 } },
}), 'utf-8');
writeFileSync(resolve(profileRoot, 'Job Scan Prompt.md'), '# Job Scan Prompt\n', 'utf-8');
writeFileSync(resolve(profileRoot, 'portals.yml'), 'providers: {}\ntracked_companies: []\nsearch_queries: []\n', 'utf-8');
writeFileSync(resolve(configDir, 'suitor.config.json'), JSON.stringify({
  onboarded: true,
  personKey: 'learntest',
  candidateName: 'Sample Candidate',
  candidateFirst: 'Sample',
  assistantName: 'Scout',
  profileRoot,
  runtimeRoot,
  assessmentsRoot: resolve(profileRoot, 'Assessments'),
  host: '127.0.0.1',
  port,
  llm: { provider: 'openai' },
  intake: { tier1: { basics: 'Ops', targetRole: 'Director', logistics: 'Remote', compensation: '$150k' } },
}, null, 2), 'utf-8');

const server = spawn(process.execPath, ['web/server.mjs'], {
  cwd: APP_ROOT,
  env: { ...process.env, SUITOR_CONFIG_DIR: configDir },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let stdout = '';
let stderr = '';
server.stdout.on('data', c => { stdout += c.toString(); });
server.stderr.on('data', c => { stderr += c.toString(); });

try {
  const token = await waitForSuitorServer({ port, tokenPath, child: server, getOutput: () => `${stdout}\n${stderr}` });
  const headers = { 'Content-Type': 'application/json', 'X-Suitor-App-Token': token };

  const daysAgoIso = days => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

  // Submit 5 stale (>21d) silent applications on NoisyBoard and 1 recent (<21d) referral + 1 interview on Referral
  for (let idx = 1; idx <= 5; idx += 1) {
    const res = await fetch(`http://127.0.0.1:${port}/api/application-submitted`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        company: `Silent Co ${idx}`,
        role: 'Operations Lead',
        source: 'NoisyBoard',
        dateSubmitted: daysAgoIso(30 + idx),
      }),
    });
    assert.equal(res.status, 200);
  }

  await fetch(`http://127.0.0.1:${port}/api/application-submitted`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      company: 'Recent Co',
      role: 'Chief of Staff',
      source: 'Referral',
      dateSubmitted: daysAgoIso(4),
    }),
  });

  await fetch(`http://127.0.0.1:${port}/api/application-stage-update`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      company: 'Warm Intro Co',
      role: 'VP Operations',
      source: 'Referral',
      status: 'screen_scheduled',
      interviewAt: daysAgoIso(-2),
    }),
  });

  const learnRes = await fetch(`http://127.0.0.1:${port}/api/learning-summary`, { headers });
  assert.equal(learnRes.status, 200);
  const learn = await learnRes.json();

  assert.equal(learn.cohortConversion.staleWindowDays, 21);
  assert.equal(learn.cohortConversion.staleNoResponse, 5, '5 applications older than 21d with no response should be staleNoResponse');
  assert.equal(learn.cohortConversion.recentOpen, 1, '4-day-old application should remain recentOpen');
  assert.equal(learn.cohortConversion.interviewsOrOffers, 1);

  const noisyRow = learn.cohortConversion.bySource.find(r => r.source.toLowerCase() === 'noisyboard');
  assert.ok(noisyRow, 'bySource should include NoisyBoard');
  assert.equal(noisyRow.silentRate, 100);
  assert.ok(learn.cohortConversion.cautions.some(c => /noisyboard/i.test(c)), '100% silent rate across 3+ mature attempts should emit a caution');

  const auditRes = await fetch(`http://127.0.0.1:${port}/api/source-tuning/audit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ includeWebsearch: false }),
  });
  assert.equal(auditRes.status, 200);
  const auditBody = await auditRes.json();
  assert.equal(auditBody.ok, true);
  assert.equal(auditBody.audit.companiesScanned, 0);

  console.log('learning cohort conversion and source tuning regression passed');
} finally {
  if (server.exitCode === null) {
    server.kill();
    await new Promise(r => server.once('exit', r));
  }
  rmSync(profileRoot, { recursive: true, force: true });
}
