# Suitor

[![Latest release](https://img.shields.io/github/v/release/bizmaniz/suitor?label=release)](https://github.com/bizmaniz/suitor/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/bizmaniz/suitor/ci.yml?label=CI)](https://github.com/bizmaniz/suitor/actions/workflows/ci.yml)
[![CodeQL](https://img.shields.io/github/actions/workflow/status/bizmaniz/suitor/codeql.yml?label=CodeQL)](https://github.com/bizmaniz/suitor/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Suitor helps you decide which jobs are worth applying for. Describe the work you want, set your salary floor and location preferences, then compare openings against your experience. You can also paste a job description, draft a tailored resume and track what happens after you apply.

Your files and application history live on your computer. You choose the AI provider and submit each application yourself. [See how data and billing work](#ai-costs-and-privacy).

![Job Board comparing four roles by score, salary, location and next action](docs/assets/job-board.png)

[Install Suitor](#quickstart) · [Run your first scan](#your-first-scan) · [See the walkthrough](#screenshots) · [Latest release](https://github.com/bizmaniz/suitor/releases/latest)

## Quickstart

Install [Node.js 22.13.0 or newer](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads). For AI features, choose [Codex CLI, Claude Code or a Cursor API key](docs/INSTALL.md#ai-provider-authentication). Open a new terminal and check that both `node --version` and `npm --version` print version numbers.

Run these commands in PowerShell, macOS Terminal or a Linux shell. Choose a folder for your profile during setup.

```sh
git clone https://github.com/bizmaniz/suitor.git
cd suitor
npm install
npm run setup
npm start
```

Leave the terminal open. Open the address it prints (normally [http://127.0.0.1:8787](http://127.0.0.1:8787)). Find **Token file** in the same terminal, open that file and paste its contents into **Unlock Suitor**. Keep the token private. [Trouble finding it?](docs/TROUBLESHOOTING.md#cannot-unlock)

### Optional tools

- **Chromium** is required for LinkedIn and Google Careers browser sessions and searches, recovery of JavaScript-rendered pages and the full regression suite. Core Suitor runs without it. `npm install` adds Playwright separately from the browser. Run `npx playwright install chromium` from the project folder before using these features. You may need to repeat it after a Playwright upgrade.
- **Python 3** with `pypdf` and `python-docx` enables PDF and DOCX extraction and Word document generation. See the [platform instructions](docs/INSTALL.md).

## Your first scan

1. In **Candidate Profile**, answer the four Tier 1 questions about your background, target roles, location and compensation. You can return later to add evidence and writing preferences for tailoring.
2. In **Connections**, add a target company and its public job board. For example, enter `Stripe | https://boards.greenhouse.io/stripe` on one line. You can also add an RSS feed. Finish the wizard.
3. Open **Scans** and choose **Quick Scan** to check your sources. **Run Verified Scan** retrieves shortlisted postings, checks whether they are live and scores them against your profile.
4. Compare results on the **Job Board**. Already have a posting? Choose **Add JD to Score** and paste its full job description.

Suitor supports [34 providers](docs/SOURCES.md). Your configured companies, feeds, credentials and filters determine which postings it can find. A completed scan can return zero new roles. [Check your sources and filters](docs/TROUBLESHOOTING.md#empty-scan-results) before changing your preferences.

## Restart or update

After a shutdown, open a terminal in the folder containing Suitor's `package.json` and run `npm start`. If you use a Python virtual environment, [reactivate it first](docs/INSTALL.md#restart). Your saved profile loads automatically. Press Ctrl+C in the server terminal to stop Suitor.

To update a Git checkout on `main`, back up your database in Settings, stop Suitor and run these commands in the same folder.

```sh
git pull --ff-only origin main
npm install
npm start
```

## Screenshots

These examples use fictional data. Open a screenshot to see it at full size.

| Find and evaluate | Prepare and track |
| --- | --- |
| [![Guided interview about measurable results](docs/assets/onboarding-wizard.png)](docs/assets/onboarding-wizard.png) **Guided interview** | [![Master resume beside a job description](docs/assets/resume-studio.png)](docs/assets/resume-studio.png) **Resume Studio** |
| [![Verified shortlist with live roles and scores](docs/assets/verified-scan.png)](docs/assets/verified-scan.png) **Verified scan** | [![Applications grouped by hiring stage](docs/assets/dashboard.png)](docs/assets/dashboard.png) **Applications** |

![Learning Insights showing interviews, offers and response rates by source](docs/assets/learning.png)

<details>
<summary>Watch the workflow from verified scan to application outcomes</summary>

![A tour of Scans, Job Board, Resume Studio, Applications and Learning](docs/assets/walkthrough.gif)

</details>

## Workspaces

- **Applications** tracks interviews, offers and follow-ups. Add notes to a timeline or export interviews to your calendar.
- **Capture** saves opportunities from referrals, recruiter messages and pasted application emails.
- **Resume Studio** uses your master resume and the job description to prepare a draft for review.
- **Learning** shows which sources lead to interviews and which applications have gone unanswered for 21 days.
- **Assessments** and **Reference** keep supporting documents together. Use **Settings** to change providers, adjust sources, create backups and export your data.

See the [workspace guide](docs/WORKSPACES.md) for all nine views.

## AI costs and privacy

Suitor runs locally without a hosted Suitor account or telemetry. Your profile, resumes, scan reports, drafts and SQLite database are stored in your profile folder.

- **AI usage** depends on how you sign in. Codex and Claude Code can use an eligible subscription, subject to plan limits. API credentials or enabled extra usage can incur separate charges. Cursor uses your Cursor API key. [Check your sign-in and billing settings](docs/INSTALL.md#ai-provider-authentication).
- **AI requests** can send messages, profile details, job descriptions and resume excerpts to your selected provider for chat, scoring and tailoring. Review sensitive material before using these features.
- **Searches** contact job sites and configured services. LinkedIn uses manual sign-in and a local browser session. Suitor never submits applications for you.
- **Network access** defaults to your own computer. [LAN mode](docs/INSTALL.md#ports-firewall-and-lan-mode) requires explicit opt-in and a trusted network.
- **Saved Cursor and Adzuna keys** live in a restricted file under your profile's runtime directory. Keep that directory private.

Read [Scanning safely](docs/SCANNING_SAFELY.md) before using browser-based sources.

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
