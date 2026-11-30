#!/usr/bin/env node

/**
 * Profile-local application liveness audit for Suitor.
 * Checks active application URLs stored in SQLite without mutating application status.
 */

import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { checkOfferLiveness } from '../liveness-core.mjs';
import { config as appConfig } from '../web/config.mjs';
import { openJobDb } from '../web/job_db.mjs';

export async function auditApplicationLiveness({
  runtimeRoot = process.env.SUITOR_RUNTIME_ROOT || appConfig.runtimeRoot,
} = {}) {
  const dbPath = resolve(runtimeRoot, 'suitor.sqlite');
  let rows = [];
  let db;
  try {
    db = openJobDb(dbPath, { readOnly: true });
    rows = db.prepare(`
      SELECT a.company, a.role, a.status, COALESCE(j.url, '') AS url
      FROM applications a
      LEFT JOIN jobs j ON j.id = a.job_id
      WHERE LOWER(a.status) NOT IN ('rejected', 'withdrawn', 'withdrew', 'lost', 'declined')
    `).all();
  } catch {
    rows = [];
  } finally {
    try { db?.close(); } catch {}
  }

  const results = [];
  for (const row of rows) {
    if (!row.url || !/^https?:\/\//i.test(row.url)) continue;
    const outcome = await checkOfferLiveness(row.url);
    results.push({
      company: row.company,
      role: row.role,
      status: row.status,
      url: row.url,
      alive: Boolean(outcome?.alive),
      reason: outcome?.reason || '',
    });
  }
  return { checkedAt: new Date().toISOString(), count: results.length, results };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  auditApplicationLiveness().then(summary => {
    console.log(JSON.stringify(summary, null, 2));
  }).catch(err => {
    console.error(err.message);
    process.exit(1);
  });
}
