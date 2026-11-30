# Install Suitor

## Prerequisites

- **Node.js 22.13.0 or newer** (required for built-in `node:sqlite` and ESM dependencies)
- **Git**
- **At least one AI provider:** OpenAI Codex CLI (`codex`), Anthropic Claude Code CLI (`claude`), or a Cursor API key (`@cursor/sdk`)
- **Python 3** *(optional but recommended)* with `pypdf` and `python-docx` for PDF/DOCX resume text extraction and `.docx` resume package export

## Windows

PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
python --version
python -m pip install pypdf python-docx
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

Create a Python virtual environment outside the repository (optional), clone Suitor, and start:

```bash
nvm install 22
nvm use 22
mkdir -p "$HOME/.venvs"
python3 -m venv "$HOME/.venvs/suitor"
source "$HOME/.venvs/suitor/bin/activate"
python3 -m pip install pypdf python-docx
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

Core Suitor runs without Chromium. Chromium is required for LinkedIn and Google Careers browser sessions, browser recovery on JavaScript-rendered pages, and the full Playwright regression suite. Install Chromium with:

```bash
npx playwright install chromium
```

Re-run `npx playwright install chromium` after upgrading Playwright if a newer browser revision is requested.

## Setup And First Run

Run:

```bash
npm run setup
npm start
```

Open `http://127.0.0.1:8787`, unlock with the generated token from `<profile root>/.suitor-runtime/local.app-token`, and complete the six-step onboarding wizard. Tier 1 unlocks scanning; Tier 2 unlocks Resume Studio tailoring.

## AI Provider Authentication

Codex CLI:

```bash
codex --version
codex login
```

Claude Code CLI:

```bash
claude --version
claude login
```

Cursor Agent SDK:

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

```bash
git pull origin main
npm install
npm start
```

SQLite migrations (up to schema v5) run idempotently on startup.
