# Data Migrations

Suitor applies additive, idempotent profile-local SQLite migrations automatically on startup (`web/job_db.mjs`). Back up your database from **Settings → Create SQLite Backup** before downgrading to an older release.

## Schema 5 (`v1.2.0`)

Schema 5 upgrades earlier profile databases (`v1`–`v4`) in place without data loss:

- **`jobs` table:** Adds durable scoring metadata (`report_file`, `recommended_action`, `apply_type`, `verification`, `scored_at`) and `idx_jobs_scored`, keeping unscored roles as SQL `NULL` rather than `0` and retaining the highest verified score across rescans.
- **`jd_jobs` table:** Persists background **Add JD** scoring jobs (`identity`, `company`, `role`, `url`, `jd_path`, `status`, `error`, `pid`, `process_token`, timestamps) with `process_token` ownership verification on server restart.
- **`application_notes` & `application_timeline` tables:** Created idempotently via `web/application_notes.mjs` keyed on normalized `company::role` (`identity_key`), preserving private salary/contact notes and chronological events even when `Applications Tracker.md` is rebuilt or re-imported.

## Schema 3 (`v1.1.0`)

- Added the `captures` table with normalized identity deduplication and `deleted_at` soft deletion, plus `company` and `role` columns on `interviews`.

## Compatibility

Markdown application trackers (`Applications Tracker.md`), `scan-state.json`, and `scan-history.tsv` remain supported alongside SQLite. Quick Scan unions `scan-history.tsv` with SQLite `jobs` URLs so roles scored via Verified Scan or Add JD are never re-flagged as net-new duplicates.
