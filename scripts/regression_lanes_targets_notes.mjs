#!/usr/bin/env node

import assert from 'assert/strict';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { runSearchLanes, splitQueries } from './linkedin_lanes.mjs';
import {
  classifyBoardUrl,
  generatedTargetCompanyEntries,
  linkedInFallbackCompanies,
} from '../web/target_companies.mjs';
import {
  addTimelineEntry,
  applicationNoteCounts,
  deleteTimelineEntry,
  ensureApplicationNotesSchema,
  identityKeyFor,
  readApplicationNotes,
  upsertApplicationNotes,
} from '../web/application_notes.mjs';
import { openJobDb } from '../web/job_db.mjs';

// 1. Multi-lane LinkedIn search: deduplication, per-lane quota, and mid-run cancellation
const lanes = splitQueries('Chief of Staff; Director of Operations; chief of staff; Strategy Lead');
assert.deepEqual(lanes, ['Chief of Staff', 'Director of Operations', 'Strategy Lead'], 'case-insensitive lane dedupe');

let cancelNow = false;
const executedLanes = [];
const laneResult = await runSearchLanes(
  lanes.map(q => ({ query: q })),
  4,
  async (query, perLane) => {
    executedLanes.push({ query, perLane });
    if (query === 'Director of Operations') {
      cancelNow = true;
    }
    return {
      results: [
        { title: `${query} Role`, company: 'Acme Inc.', url: `https://www.linkedin.com/jobs/view/${encodeURIComponent(query)}` },
        { title: 'Shared Role', company: 'Shared Co', url: 'https://www.linkedin.com/jobs/view/999' },
      ],
      inspectedUniqueCount: 2,
    };
  },
  () => {},
  () => cancelNow,
);

assert.equal(executedLanes.length, 2, 'cancellation during lane 2 must prevent lane 3 from running');
assert.equal(executedLanes[0].perLane, 4, 'each lane receives full per-lane quota');
assert.equal(laneResult.cancelled, true);

// 2. Target companies & ATS board URL classification
assert.equal(classifyBoardUrl('https://boards.greenhouse.io/stripe'), 'greenhouse');
assert.equal(classifyBoardUrl('https://jobs.ashbyhq.com/linear'), 'ashby');
assert.equal(classifyBoardUrl('https://jobs.lever.co/plaid'), 'lever');
assert.equal(classifyBoardUrl('https://acme.wd5.myworkdayjobs.com/Acme_Careers'), 'workday');
assert.equal(classifyBoardUrl('https://example.com/about-us'), '');

const entries = generatedTargetCompanyEntries([
  { name: 'Stripe', boards: ['https://boards.greenhouse.io/stripe'] },
  { name: 'Mystery Startup', boards: ['https://mysterystartup.example/careers'] },
]);
const stripeEntries = entries.filter(e => e.name.startsWith('Stripe'));
assert.equal(stripeEntries.length, 1, 'explicit ATS board URL replaces guessed Greenhouse/Lever/Ashby trio');
assert.equal(stripeEntries[0].provider, 'greenhouse');

const mysteryEntries = entries.filter(e => e.name.startsWith('Mystery Startup'));
assert.equal(mysteryEntries.length, 3, 'unrecognized careers URL preserves slug fallback guesses');

assert.deepEqual(
  linkedInFallbackCompanies([
    { name: 'Stripe', boards: ['https://boards.greenhouse.io/stripe'] },
    { name: 'Mystery Startup', boards: ['https://mysterystartup.example/careers'] },
  ]),
  ['Mystery Startup'],
);

// 3. Application notes & timeline survive `DELETE FROM applications` tracker re-imports
const tempDir = mkdtempSync(join(tmpdir(), 'Suitor-notes-'));
try {
  const db = openJobDb(join(tempDir, 'suitor.sqlite'));
  ensureApplicationNotesSchema(db);

  const key = identityKeyFor('Northstar Systems', 'Chief of Staff');
  upsertApplicationNotes(db, key, {
    company: 'Northstar Systems',
    role: 'Chief of Staff',
    salaryAsked: '$190,000 base',
    contact: 'Alex Kim',
    appliedVia: 'Referral',
    notes: 'Strong founder alignment.',
  });
  addTimelineEntry(db, key, { entryAt: '2026-05-01', kind: 'applied', note: 'Submitted via referral' });
  addTimelineEntry(db, key, { entryAt: '2026-05-06', kind: 'screen', note: '30m talent partner screen' });

  // Simulate full tracker rebuild wiping `applications` table
  db.exec('DELETE FROM applications;');

  const afterWipe = readApplicationNotes(db, key);
  assert.equal(afterWipe.notes.salary_asked, '$190,000 base');
  assert.equal(afterWipe.notes.contact, 'Alex Kim');
  assert.equal(afterWipe.timeline.length, 2);

  const counts = applicationNoteCounts(db).get(key);
  assert.deepEqual(counts, { notes: 1, timeline: 2 });

  deleteTimelineEntry(db, key, afterWipe.timeline[0].id);
  assert.equal(readApplicationNotes(db, key).timeline.length, 1);

  db.close();
  console.log('lanes, target companies, and application notes regression passed');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
