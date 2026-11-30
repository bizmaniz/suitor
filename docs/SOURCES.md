# Job Sources

Suitor loads provider adapters automatically from `providers/*.mjs` (excluding `_`-prefixed shared helpers). Run `npm run check:sources` to verify this page documents every shipped provider adapter.

## Built-In Provider Adapters

| Provider | Category | Login / Key | Configuration / Toggle |
|---|---|---|---|
| `greenhouse` | Direct ATS API | No login | `connections.providers.greenhouse` or `careers_url` (`boards.greenhouse.io`, `job-boards.greenhouse.io`, `job-boards.eu.greenhouse.io`) |
| `lever` | Direct ATS API | No login | `connections.providers.lever` or `careers_url` (`jobs.lever.co/<slug>`) |
| `ashby` | Direct ATS API | No login | `connections.providers.ashby` or `careers_url` (`jobs.ashbyhq.com/<slug>`) |
| `smartrecruiters` | Direct ATS API | No login | `connections.providers.smartrecruiters`, `smartrecruiters_company`, or `careers_url` |
| `workable` | Direct ATS API | No login | `connections.providers.workable`, `workable_account`, or `careers_url` |
| `workday` | Direct ATS feed | No login | `connections.providers.workday` or `careers_url` (`*.wd*.myworkdayjobs.com`) |
| `rippling` | Direct ATS API | No login | `rippling_slug` or `careers_url` (`ats.rippling.com/<slug>/jobs`) |
| `pinpoint` | Direct ATS feed | No login | `pinpoint_subdomain` or `careers_url` (`<company>.pinpointhq.com`) |
| `bamboohr` | Direct ATS feed | No login | `bamboohr_subdomain` or `careers_url` (`<company>.bamboohr.com/careers`) |
| `breezy` | Direct ATS feed | No login | `breezy_company` or `careers_url` (`<company>.breezy.hr`) |
| `comeet` | Direct ATS API | No login | `comeet_uid` or `comeet_company_uid` |
| `paylocity` | Direct ATS page | No login | `provider: paylocity` or `careers_url` (`recruiting.paylocity.com/recruiting/jobs/...`) |
| `personio` | Direct ATS XML | No login | `personio_account`, `personio_xml`, or `careers_url` (`*.jobs.personio.com` / `.de`) |
| `recruitee` | Direct ATS API | No login | `recruitee_account` or `careers_url` (`<company>.recruitee.com`) |
| `avature` | Enterprise ATS search | No login | `provider: avature`, `avature_base_url`, or `careers_url` (`.../careers/SearchJobs`) |
| `apple` | Company careers adapter | No login | `provider: apple` or `careers_url` (`jobs.apple.com`) |
| `google` | Company careers adapter | No login | `provider: google` or `careers_url` (`www.google.com/about/careers/applications/jobs/results/`) |
| `sage` | Company careers API | No login | `provider: sage` or `careers_url` (`www.sage.com/.../company/careers/career-search/`) |
| `builtin` | Curated job queries | No login | `connections.providers.builtin` or `builtin_queries` in `portals.yml` |
| `himalayas` | Remote job API | No login | `provider: himalayas` or `himalayas_queries` in `portals.yml` |
| `muse` | Public job API | No login | `connections.providers.muse` or `muse_queries` in `portals.yml` |
| `ycombinator` | Startup job board | No login | `provider: ycombinator` or `careers_url` (`www.ycombinator.com/jobs/role/...`) |
| `getro` | VC / portfolio board | No login | `provider: getro` and `careers_url` |
| `consider` | VC / portfolio board | No login | `provider: consider` and `careers_url` |
| `chiefofstaffjob` | Niche role board | No login | `provider: chiefofstaffjob` |
| `cosnetwork` | Niche role board | No login | `provider: cosnetwork` |
| `healthtechnerds` | Ecosystem job feed | No login | `provider: healthtechnerds` |
| `rockhealth` | Portfolio job board | No login | `provider: rockhealth` |
| `jboard` | Embedded job board | No login | `provider: jboard` and `careers_url` |
| `jobboardly` | Niche job board | No login | `provider: jobboardly` and `careers_url` |
| `niceboard` | Niche job board API | No login | `provider: niceboard` and `careers_url` |
| `rss` | RSS / Atom feeds | No login | `connections.providers.rss` and `connections.rssFeeds` |
| `adzuna` | Keyed job search API | `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` | `connections.providers.adzuna` |
| `websearch` | Supplemental web search | No login, rate-limited | `connections.providers.websearch` |

## Provider Filtering & Metadata

- **Source-level filtering:** Adapters support optional per-entry `include_terms` and `exclude_terms` (as well as provider-prefixed variants such as `greenhouse_include_terms`, `ashby_include_terms`, `lever_include_terms`, `workday_include_terms`, `avature_include_terms`, `google_title_include_terms`, `consider_include_terms`, `getro_include_terms`, `himalayas_include_terms`, `jboard_include_terms`, and matching `*_exclude_terms`) to narrow broad boards before profile-wide title, location, compensation, and quality filters run.
- **Compensation extraction:** Direct ATS and structured adapters (`greenhouse`, `lever`, `ashby`, `rippling`, `pinpoint`, `google`, `builtin`, `himalayas`, `adzuna`, `consider`, `getro`, `jboard`, `niceboard`, `rss`, and `websearch` ATS enrichment) preserve source-disclosed salary ranges when available so downstream compensation checks can evaluate postings before full JD verification.
- **Supplemental web-search enrichment:** When `websearch` discovers a direct `lever`, `greenhouse`, `ashby`, `rippling`, `smartrecruiters`, or `workable` posting URL, it attempts a bounded lookup against that ATS's public endpoint to populate canonical title, location, and compensation metadata.
- **Coverage and smoke checks:** Run `npm run provider:coverage` (`node scripts/provider_smoke.mjs --coverage`) to inspect offline regression coverage (`scripts/regression_provider_adapters.mjs`) and live smoke targets (`scripts/provider_smoke.mjs`).

## Browser Source

LinkedIn is handled by `scripts/browser_adapter.mjs` through Playwright. It opens a real browser profile, and you log in manually. Suitor stores only local browser session files under `.suitor-runtime/browser`; it does not store your password.

Use LinkedIn carefully and at human pace. Prefer API/feed providers for volume.

## Custom Target Companies

The wizard can save target companies and RSS feeds. Generated `portals.yml` lives in the profile root and is read by `scan.mjs`.

Roles found through referrals, recruiters, or outside research can be saved in the Capture workspace. A capture is local source memory, not a network provider: Suitor stores the supplied metadata and text without fetching the URL automatically.

## Calendar Export

The calendar connector is local-only. It exports scheduled interviews from the local SQLite database as an ICS file at `/api/calendar/interviews.ics`. It does not connect to a calendar account or upload events; import the file into your calendar app yourself.

## Email Import

The email connector is also local-only. Paste text from an exported rejection or interview email in Settings > Connections > Email import. Suitor reads that pasted text on your machine, detects rejection/interview language, updates the local tracker, and records a small local import log under `.suitor-runtime`. It does not connect to IMAP, Gmail, Outlook, or any inbox account.
