# Suitor

[![Latest release](https://img.shields.io/github/v/release/bizmaniz/suitor?label=release)](https://github.com/bizmaniz/suitor/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/bizmaniz/suitor/ci.yml?label=CI)](https://github.com/bizmaniz/suitor/actions/workflows/ci.yml)
[![CodeQL](https://img.shields.io/github/actions/workflow/status/bizmaniz/suitor/codeql.yml?label=CodeQL)](https://github.com/bizmaniz/suitor/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Suitor is a local-first job-search assistant. It helps you build a candidate profile, scan 34 job sources, score full job descriptions against your constraints, draft tailored application materials, and track applications, timelines, interviews, and offers in a local SQLite database.

Suitor runs on your machine. There is no hosted Suitor service, no telemetry, and no account with us. Your assistant runs through your own OpenAI Codex CLI (`codex`), Anthropic Claude Code CLI (`claude`), or Cursor Agent SDK (`@cursor/sdk`).

## Highlights

- **Unified React + TypeScript interface** covering first-run onboarding and all nine Work, Knowledge, and System workspaces.
- **34 job-discovery providers** across ATS boards (Greenhouse, Ashby, Lever, Workday, Rippling, SmartRecruiters, Workable, Personio, Pinpoint, Recruitee, Comeet, BambooHR, Breezy, Paylocity, Avature, Sage), curated job boards (Built In, Himalayas, Y Combinator, The Muse, Rock Health, Getro, Niceboard, JobBoardly, JBoard, Consider, Chief of Staff Network, Health Tech Nerds), direct Apple & Google Careers adapters, Adzuna API, RSS feeds, and web-search fallback.
- **Durable Job Board & Add JD queue** backed by SQLite (schema v5) with background JD scoring, retry controls, and cross-scan deduplication.
- **Multi-lane LinkedIn & Google Careers browser sessions** with manual login, per-lane quotas, SDUI card harvesting, and safe profile-local process cancellation.
- **Resume Studio ("Tailor for This JD")** with canonical master resume management, multi-provider AI tailoring, factual guardrails, and optional DOCX export.
- **Identity-keyed Application Notes & Timelines** plus `.ics` interview calendar export, 21-day mature cohort conversion analytics, and one-click Source Audits.
- **Localhost-only defaults**, profile isolation, ACL-restricted secret storage, authenticated requests, and zero automatic job submissions.

## Quickstart

Requirements:

- [Node.js 22.13.0 or newer](https://nodejs.org/en/download) (required for built-in `node:sqlite` and modern ESM packages)
- Git
- At least one AI backend: OpenAI Codex CLI (`codex`), Anthropic Claude Code CLI (`claude`), or a Cursor API key

Confirm Node and npm are available before cloning:

```bash
node --version
npm --version
```

Windows PowerShell:

```powershell
git clone https://github.com/bizmaniz/suitor.git
cd suitor
npm install
npm run setup
npm start
```

macOS or Linux:

```bash
git clone https://github.com/bizmaniz/suitor.git
cd suitor
npm install
npm run setup
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787), unlock with the token in `<profile root>/.suitor-runtime/local.app-token`, and complete the onboarding wizard.

Core Suitor runs without a Playwright browser. Chromium is required for LinkedIn and Google Careers browser sessions, browser recovery on JavaScript-rendered pages, and the full regression suite. Install Chromium with:

```bash
npx playwright install chromium
```

Optional Python 3 packages (`pypdf` and `python-docx`) enable PDF/DOCX text extraction and tailored `.docx` resume exports. See [docs/INSTALL.md](docs/INSTALL.md) for platform instructions.

## Latest Release

**[Suitor v1.2.0](https://github.com/bizmaniz/suitor/releases/tag/v1.2.0)** introduces the unified React + TypeScript frontend, expands discovery from 9 to **34 job providers**, adds **Cursor Agent SDK** support alongside Codex and Claude Code, ships the **Job Board + Add JD** background scoring queue (SQLite schema v5), adds multi-lane LinkedIn search, structured target-company ATS board classification, identity-keyed application notes & timelines, and 21-day cohort conversion analytics with Source Audits.

To upgrade an existing checkout:

```bash
git pull origin main
npm install
npm start
```

Existing profiles migrate automatically from earlier SQLite schemas to v5 on startup. Back up your profile database from Settings before upgrading.

## Screenshots

![Suitor onboarding wizard](docs/assets/onboarding-wizard.png)

![Suitor dashboard](docs/assets/dashboard.png)

## First Run

The six-step onboarding wizard walks through:

1. **Environment check** for Node 22.13+, Codex CLI, Claude Code CLI, and Cursor SDK configuration.
2. **AI Provider choice:** ChatGPT via Codex CLI, Claude via Claude Code CLI, or Cursor Agent SDK (with local heuristic fallback and no cross-vendor data sharing).
3. **Identity:** Candidate display name and assistant name.
4. **Candidate Search Profile:** Structured form or guided interview capturing baseline facts, target roles, location, compensation floor/target, verified proof, and dealbreakers.
5. **Discovery Sources:** Multi-lane LinkedIn queries (`;` separated), target companies with optional direct ATS board URLs, and custom RSS feeds.
6. **Launch:** Writes `Candidate Search Profile.md`, `Candidate Search Profile.json`, `Job Scan Prompt.md`, `Intake Status.md`, and `portals.yml` inside your profile folder.

## Workspaces

Suitor organizes daily execution, profile knowledge, and system controls into nine focused views:

- **Work:** Applications (with Notes & Timeline drawer), Job Board (with Add JD background scoring), Scans (Quick Scan, Verified Scan, Search Lanes, LinkedIn & Google Careers browser activity), Capture (manual roles & pasted application emails), and Resume Studio.
- **Knowledge:** Learning Insights (21-day cohort conversion & Source Audit), Assessments, and Reference Docs.
- **System:** Settings (AI provider & Cursor key, Adzuna credentials, structured target companies, 34 provider toggles, Light/Dark theme, backups, and JSON/CSV exports).

## Security And Your Data

- **Local-only:** Profile Markdown, resumes, scans, generated drafts, browser state, and SQLite database stay inside your local profile root.
- **Localhost by default:** Binds to `127.0.0.1`. Non-loopback binding requires both `SUITOR_HOST` and `SUITOR_ALLOW_LAN=1`.
- **Isolated optional API keys:** Codex and Claude use your local CLI login. Optional Cursor and Adzuna keys are stored outside config in `<profile root>/.suitor-runtime/provider-secrets.json` with owner-only permissions (`0600` on POSIX, current-user Modify ACL on Windows) and stripped from unrelated child processes.
- **No stored LinkedIn password & no auto-apply:** LinkedIn uses a real profile-local browser session with manual login, and Suitor never submits applications on your behalf.

Read [docs/SCANNING_SAFELY.md](docs/SCANNING_SAFELY.md) before using browser-based sources.

## Documentation

- [docs/INSTALL.md](docs/INSTALL.md)
- [docs/CONFIG.md](docs/CONFIG.md)
- [docs/SOURCES.md](docs/SOURCES.md)
- [docs/SCANNING_SAFELY.md](docs/SCANNING_SAFELY.md)
- [docs/SECURITY.md](docs/SECURITY.md)
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)
- [docs/WORKSPACES.md](docs/WORKSPACES.md)
- [docs/MIGRATIONS.md](docs/MIGRATIONS.md)

## Useful Commands

```bash
npm run setup
npm start
npm run doctor
npm run react:check
npm run check
npm run check:clean
npm run test:regression
```

## License

MIT. You are responsible for complying with the terms of any site or service you connect to Suitor.
