# Install Suitor

## Prerequisites

- **Node.js 22.13.0 or newer** (required for built-in `node:sqlite` and ESM dependencies)
- **Git**
- **At least one AI provider:** OpenAI Codex CLI (`codex`), Anthropic Claude Code CLI (`claude`), or a Cursor API key (`@cursor/sdk`)
- **Python 3** *(optional but recommended)* with `pypdf` and `python-docx` for PDF/DOCX resume text extraction and `.docx` resume package export

## Windows

Install Node.js from PowerShell if needed, then reopen PowerShell so it can find npm.

```powershell
winget install OpenJS.NodeJS.LTS
```

For document features, install [Python 3](https://www.python.org/downloads/) with Python on PATH and run these commands.

```powershell
python --version
python -m pip install pypdf python-docx
```

Install and start Suitor.

```powershell
git clone https://github.com/bizmaniz/suitor.git
cd suitor
npm install
npm run setup
npm start
```

To set a temporary port override:

```powershell
$env:SUITOR_PORT="8788"; npm start
```

## macOS And Linux

Use your package manager or `nvm` to install Node 22.13.0 or newer. On Ubuntu or Debian, install Python and virtual-environment support if using PDF/DOCX helpers:

```bash
sudo apt update
sudo apt install python3 python3-pip python3-venv
```

If you use nvm, run `nvm install 22` and `nvm use 22`. For document features, create a Python virtual environment outside the repository.

```bash
mkdir -p "$HOME/.venvs"
python3 -m venv "$HOME/.venvs/suitor"
source "$HOME/.venvs/suitor/bin/activate"
python3 -m pip install pypdf python-docx
```

Install and start Suitor in the same terminal.

```bash
git clone https://github.com/bizmaniz/suitor.git
cd suitor
npm install
npm run setup
npm start
```

To set a temporary port override:

```bash
SUITOR_PORT=8788 npm start
```

On headless Linux, keep LinkedIn browser scanning disabled unless a desktop display is available; all 34 HTTP/API/feed providers work headlessly.

## Chromium For Browser Features And Tests

Core Suitor runs without Chromium. LinkedIn and Google Careers browser sessions and searches, browser recovery on JavaScript-rendered pages and the full regression suite require it. `npm install` provides the Playwright package. Install the browser separately from the Suitor folder in a second terminal.

```bash
npx playwright install chromium
```

Re-run `npx playwright install chromium` after upgrading Playwright if a newer browser revision is requested.

## Setup And First Run

Leave the server running. Open the URL printed by `npm start` (usually `http://127.0.0.1:8787`). The **Token file** line points to the file containing your private unlock token. [Find your token](TROUBLESHOOTING.md#cannot-unlock) and paste its contents into the unlock dialog.

Complete the wizard once. Tier 1 unlocks scanning and Tier 2 unlocks tailoring. [Run your first scan](../README.md#your-first-scan).

## Restart

After a reboot, open a terminal in the Suitor folder containing `package.json`. If you followed the macOS or Linux Python steps above, run `source "$HOME/.venvs/suitor/bin/activate"` in that terminal first.

```bash
npm start
```

Leave that terminal open while using Suitor. Stop the server with Ctrl+C. Run `npm run setup` again only if you intend to reconfigure the installation.

## AI Provider Authentication

Choose one provider. Suitor uses the credentials available to that provider. A subscription login can use your plan allowance. API billing and paid extra usage may incur additional charges. Check the active sign-in and your provider's usage settings before running a large scan.

**[Codex CLI](https://developers.openai.com/codex/auth/)** supports account sign-in and API keys. Check which mode is active after signing in.

```bash
codex --version
codex login
codex login status
```

**[Claude Code](https://code.claude.com/docs/en/costs)** supports subscription and API billing. Check the [authentication status](https://code.claude.com/docs/en/cli-reference) in the same shell you use for Suitor.

```bash
claude --version
claude auth login
claude auth status
```

**Cursor Agent SDK** uses a Cursor API key. Check usage in your Cursor account. You can skip both CLI setups.

Save your Cursor API key in Step 2 of the Onboarding Wizard or in **Settings → AI Provider & Cursor SDK** (stored in ACL-restricted `<profile root>/.suitor-runtime/provider-secrets.json`), or set `CURSOR_API_KEY` in your shell environment.

## Frontend Development & Production Build

`web/static/` ships pre-built from the React + TypeScript source in `web/client/`. If you edit files under `web/client/`, validate and rebuild with:

```bash
npm run react:check
```

## Ports, Firewall, And LAN Mode

Suitor defaults to `127.0.0.1:8787`. LAN mode requires explicit opt-in because Suitor does not provide TLS:

```bash
SUITOR_HOST=0.0.0.0 SUITOR_ALLOW_LAN=1 SUITOR_ALLOWED_HOSTS="192.168.1.20:8787,suitor.local" npm start
```

## Data Locations

- Config: `~/.suitor/suitor.config.json` (or `SUITOR_CONFIG_DIR`)
- Profile root: chosen during setup
- Runtime state: `<profile root>/.suitor-runtime/`
- SQLite database: `<profile root>/.suitor-runtime/suitor.sqlite`
- Optional provider keys: `<profile root>/.suitor-runtime/provider-secrets.json`
- Generated materials: `<profile root>/Applications/`

## Update

In Settings, choose **Create SQLite Backup** before updating. Stop the server, then run the following from a checkout on `main`. Reactivate your Python environment first if applicable.

```bash
git pull --ff-only origin main
npm install
npm start
```

SQLite migrations (up to schema v5) run idempotently on startup.
