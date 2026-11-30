#!/usr/bin/env node

import assert from 'assert/strict';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { delay, waitForSuitorServer } from './regression_server_wait.mjs';
import {
  identityKeyFor,
  openJobDb,
  scoredUrlKeys,
  stopOwnedScoringProcess,
  upsertScoredRole,
} from '../web/job_db.mjs';
import { privateFileIsRestricted } from '../web/provider_secrets.mjs';

const APP_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const tempDir = mkdtempSync(join(tmpdir(), 'Suitor-board-unit-'));

try {
  // 1. Unit tests on job_db.mjs
  assert.equal(identityKeyFor('Acme & Co.', 'VP, Operations!'), 'acme and co::vp operations');

  const unitDb = openJobDb(join(tempDir, 'unit.sqlite'));
  upsertScoredRole(unitDb, {
    company: 'NeedsJd Corp',
    role: 'Chief of Staff',
    url: 'https://example.com/jobs/1',
    score: null,
  });
  const unscoredRow = unitDb.prepare('SELECT score FROM jobs WHERE normalized_company = ?').get('needsjd corp');
  assert.equal(unscoredRow.score, null, 'unscored role must persist score as SQL NULL, never 0');
  assert.equal(scoredUrlKeys(unitDb).size, 0, 'unscored role must not enter scoredUrlKeys');

  upsertScoredRole(unitDb, {
    company: 'Scored Corp',
    role: 'Director of Strategy',
    url: 'https://example.com/jobs/2',
    score: 86,
  });
  upsertScoredRole(unitDb, {
    company: 'Scored Corp',
    role: 'Director of Strategy',
    url: 'https://example.com/jobs/2',
    score: 71,
  });
  const bestRow = unitDb.prepare('SELECT score FROM jobs WHERE normalized_company = ?').get('scored corp');
  assert.equal(bestRow.score, 86, 'upsertScoredRole must retain highest verified score across rescans');
  assert.equal(scoredUrlKeys(unitDb).has('https://example.com/jobs/2'), true);
  unitDb.close();

  // 2. PID ownership verification on restart (prevents signaling a reused unrelated PID)
  let killedPid = 0;
  const refused = stopOwnedScoringProcess(42424, 'suitor-token-abc123', {
    platform: 'linux',
    execImpl: () => '/usr/bin/python3 /opt/other_service.py',
    killImpl: pid => { killedPid = pid; },
  });
  assert.equal(refused, false, 'must refuse to signal reused PID lacking expected process_token');
  assert.equal(killedPid, 0);

  const accepted = stopOwnedScoringProcess(42424, 'suitor-token-abc123', {
    platform: 'linux',
    execImpl: () => 'node scripts/verified_scan.mjs --jd-file /tmp/jd.txt --process-token suitor-token-abc123',
    killImpl: pid => { killedPid = pid; },
  });
  assert.equal(accepted, true, 'must signal owned scoring child whose command line carries process_token');
  assert.equal(killedPid, 42424);

  // 3. Live server test for /api/board, /api/score-jd background queue, and durable-save 500 error handling
  const profileRoot = mkdtempSync(join(tmpdir(), 'Suitor-board-srv-'));
  const configDir = resolve(profileRoot, 'config');
  const runtimeRoot = resolve(profileRoot, '.suitor-runtime');
  const port = 25600 + Math.floor(Math.random() * 1200);
  const tokenPath = resolve(runtimeRoot, 'boardtest.app-token');
  const cursorStubPath = resolve(profileRoot, 'cursor-score-stub.json');

  mkdirSync(configDir, { recursive: true });
  mkdirSync(runtimeRoot, { recursive: true });
  writeFileSync(cursorStubPath, JSON.stringify({
    rows: [{
      title: 'VP Operations',
      company: 'Northwind Labs',
      url: 'https://example.com/northwind/vp-ops',
      score: 89,
      scoreBreakdown: '23 role / 18 env / 20 comp / 14 geo / 8 growth / 6 risk',
      comp: '$190,000 - $220,000',
      location: 'Remote - US',
      recommendation: 'Shortlist',
      action: 'Tailor package and apply.',
    }],
  }), 'utf-8');
  writeFileSync(resolve(profileRoot, 'Candidate Search Profile.md'), '# Candidate Search Profile\n', 'utf-8');
  writeFileSync(resolve(profileRoot, 'Candidate Search Profile.json'), JSON.stringify({
    scoring: { thresholds: { shortlist: 75, manual_review_min: 65, reject_below: 65 } },
  }), 'utf-8');
  writeFileSync(resolve(profileRoot, 'Job Scan Prompt.md'), '# Job Scan Prompt\n', 'utf-8');
  writeFileSync(resolve(configDir, 'suitor.config.json'), JSON.stringify({
    onboarded: true,
    personKey: 'boardtest',
    candidateName: 'Sample Candidate',
    candidateFirst: 'Sample',
    assistantName: 'Scout',
    profileRoot,
    runtimeRoot,
    assessmentsRoot: resolve(profileRoot, 'Assessments'),
    host: '127.0.0.1',
    port,
    llm: { provider: 'cursor', cursorModel: 'composer-2.5' },
    intake: { tier1: { basics: 'Ops', targetRole: 'VP Ops', logistics: 'Remote', compensation: '$180k' } },
  }, null, 2), 'utf-8');

  const server = spawn(process.execPath, ['web/server.mjs'], {
    cwd: APP_ROOT,
    env: {
      ...process.env,
      SUITOR_CONFIG_DIR: configDir,
      CURSOR_API_KEY: 'cur_board_test',
      SUITOR_CURSOR_STUB: cursorStubPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  server.stdout.on('data', c => { stdout += c.toString(); });
  server.stderr.on('data', c => { stderr += c.toString(); });

  try {
    const token = await waitForSuitorServer({ port, tokenPath, child: server, getOutput: () => `${stdout}\n${stderr}` });
    const headers = { 'Content-Type': 'application/json', 'X-Suitor-App-Token': token };

    const fullJd = 'About Northwind Labs: We are hiring a VP Operations to lead cross-functional cadence, strategic planning, revenue operations alignment, and executive board preparation. Compensation: $190,000 - $220,000 base. Location: Remote - US.';
    const scoreRes = await fetch(`http://127.0.0.1:${port}/api/score-jd`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        company: 'Northwind Labs',
        role: 'VP Operations',
        url: 'https://example.com/northwind/vp-ops',
        jdText: fullJd,
      }),
    });
    assert.equal(scoreRes.status, 202, 'valid /api/score-jd request should enqueue with 202');

    // Poll until background job finishes and persists to /api/board
    let scoredRole = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await delay(300);
      const boardRes = await fetch(`http://127.0.0.1:${port}/api/board`, { headers });
      const boardJson = await boardRes.json();
      scoredRole = (boardJson.roles || []).find(r => r.company === 'Northwind Labs');
      if (scoredRole && scoredRole.score !== null) break;
    }
    assert.ok(scoredRole, 'background Add JD scoring should persist role to SQLite board');
    assert.equal(scoredRole.score, 89);

    // Inject a SQLite trigger that aborts inserts on jd_jobs to verify 500 + preserved restricted JD file
    const liveDb = openJobDb(resolve(runtimeRoot, 'suitor.sqlite'));
    liveDb.exec(`
      CREATE TRIGGER fail_jd_jobs_insert BEFORE INSERT ON jd_jobs
      BEGIN
        SELECT RAISE(ABORT, 'simulated disk/sqlite queue failure');
      END;
    `);
    liveDb.close();

    const failRes = await fetch(`http://127.0.0.1:${port}/api/score-jd`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        company: 'Trigger Fail Co',
        role: 'Director of Strategy',
        jdText: fullJd,
      }),
    });
    assert.equal(failRes.status, 500, 'durable queue save failure must return 500 instead of 202');
    const failJson = await failRes.json();
    assert.equal(failJson.jdPreserved, true);
    const preservedFiles = readdirSync(runtimeRoot).filter(f => f.startsWith('pasted-jd-') && f.endsWith('.txt'));
    assert.ok(preservedFiles.length >= 1, 'pasted JD file must be preserved on durable queue failure');
    assert.equal(privateFileIsRestricted(resolve(runtimeRoot, preservedFiles[0])), true, 'preserved JD file must remain ACL/mode restricted');
  } finally {
    if (server.exitCode === null) {
      server.kill();
      await new Promise(r => server.once('exit', r));
    }
    rmSync(profileRoot, { recursive: true, force: true });
  }

  console.log('job board and add-jd regression passed');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
