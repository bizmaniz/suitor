# Configuration

Normal users should run `npm run setup` and then complete or update settings from the web UI. Power users can override settings with environment variables.

Config file: `suitor.config.json` in `SUITOR_CONFIG_DIR` or `~/.suitor`.

## Core Fields

| Config field | Env var | Default |
|---|---|---|
| `profileRoot` | `SUITOR_PROFILE_ROOT` | `<repo>/.suitor-profile` before setup |
| `runtimeRoot` | `SUITOR_RUNTIME_ROOT` | `<profileRoot>/.suitor-runtime` |
| `assessmentsRoot` | `SUITOR_ASSESSMENTS_ROOT` | `<profileRoot>/Assessments` |
| `host` | `SUITOR_HOST` | `127.0.0.1` |
| `port` | `SUITOR_PORT` | `8787` |
| `personKey` | `SUITOR_PERSON_KEY` | `local` |

## Assistant And LLM

| Config field | Env var | Notes |
|---|---|---|
| `assistantName` | `SUITOR_ASSISTANT_NAME` | 1 to 80 characters |
| `llm.provider` | `SUITOR_LLM_PROVIDER` | `openai`, `anthropic`, or `cursor` |
| `llm.model` | `SUITOR_LLM_MODEL` | Optional Codex or Claude model override |
| `llm.cursorModel` | `SUITOR_CURSOR_MODEL` | Optional Cursor model override (default `composer-2.5`) |
| `llm.codexBin` | `SUITOR_CODEX_BIN` | Local config/env only (not writable via HTTP) |
| `llm.claudeBin` | `SUITOR_CLAUDE_BIN` | Local config/env only (not writable via HTTP) |
| `llm.permissionMode` | `SUITOR_CLAUDE_PERMISSION_MODE` | `default` or `plan` |

Chat, Verified Scan scoring, Add JD scoring, and Resume Studio tailoring all honor `llm.provider`. If the chosen provider fails, Suitor falls back locally without sending your profile or job description to another AI vendor.

## Candidate Summary

| Env var | Use |
|---|---|
| `SUITOR_CANDIDATE_NAME` | Display and draft name |
| `SUITOR_CANDIDATE_FIRST` | Short display name |
| `SUITOR_CANDIDATE_INITIALS` | Sidebar monogram |
| `SUITOR_LOCKED_TARGET` | Target role summary |
| `SUITOR_LOCATION_SUMMARY` | Location and work-mode summary |
| `SUITOR_COMP_SUMMARY` | Compensation summary |
| `SUITOR_COMP_DETAIL` | Compensation detail |
| `SUITOR_COMP_FLOOR` | Local scorer and compensation filter floor |

## Intake And Target Companies

The wizard and Settings persist `intake.tier1`, `intake.tier2`, `intake.tier3`, and `connections.targetCompanies`.

- Target companies accept either plain names (`"Stripe"`) or structured entries (`{ "name": "Stripe", "boards": ["https://boards.greenhouse.io/stripe"] }`).
- Recognized ATS board URLs replace guessed Greenhouse/Lever/Ashby slugs in `portals.yml`; unrecognized careers URLs retain slug fallbacks and LinkedIn company-lane hints.

## Document Paths

| Env var | Default |
|---|---|
| `SUITOR_PROFILE_MD` | `<profileRoot>/Candidate Search Profile.md` |
| `SUITOR_SCAN_PROMPT` | `<profileRoot>/Job Scan Prompt.md` |
| `SUITOR_INSTRUCTIONS_MD` | `<profileRoot>/Project Instructions.md` |
| `SUITOR_VERIFICATION_MD` | `<profileRoot>/URL Verification Protocol.md` |
| `SUITOR_INTAKE_MD` | `<profileRoot>/Intake Status.md` |
| `SUITOR_TRACKER_PATH` | `<profileRoot>/Applications Tracker.md` |
| `SUITOR_PORTALS_PATH` | `<profileRoot>/portals.yml` |

## Scanning

| Env var | Use |
|---|---|
| `SUITOR_SKIP_WEBSEARCH` | Skip web-search fallback |
| `SUITOR_WEBSEARCH_DELAY_MS` | Delay between web-search requests |
| `SUITOR_VERIFIED_SCAN_LIMIT` | Max verified scan candidates |
| `SUITOR_VERIFY_FETCH_CONCURRENCY` | Verified scan fetch concurrency |
| `SUITOR_SCORING_MODEL` | Override model used during batch scoring |
| `SUITOR_SCORING_BATCH` | Batch size for verified scoring (`4`–`25`, default `10`) |

## LinkedIn & Google Careers Browser

| Env var | Use |
|---|---|
| `SUITOR_LINKEDIN_QUERY` | Default LinkedIn query or `;`-separated search lanes |
| `SUITOR_LINKEDIN_LOCATION` | Location filter (default `United States`) |
| `SUITOR_LINKEDIN_GEO_ID` | Optional LinkedIn `geoId` (`none` omits; US default `103644278` only applies to US locations) |
| `SUITOR_LINKEDIN_WORKPLACE` | Workplace type (`2` = Remote) |
| `SUITOR_LINKEDIN_EXPERIENCE` | Experience levels |
| `SUITOR_LINKEDIN_RECENCY` | Recency filter (`r604800` = Past week) |
| `SUITOR_LINKEDIN_SALARY_BUCKET` | Salary bucket (`none` omits `f_SB2`) |
| `SUITOR_LINKEDIN_LIMIT` | Per-lane result cap |
| `SUITOR_LINKEDIN_INSPECT_LIMIT` | Card inspection cap |
| `SUITOR_BROWSER_RECOVERY` | Browser recovery toggle for JS-rendered ATS pages |

## Keyed Providers (`provider-secrets.json`)

- **Cursor:** `CURSOR_API_KEY` or saved via UI in `<runtimeRoot>/provider-secrets.json`.
- **Adzuna:** `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` or saved via UI in `<runtimeRoot>/provider-secrets.json`.
