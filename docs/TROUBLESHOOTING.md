# Troubleshooting

## Wrong Node Version

Suitor requires Node.js 22.13.0 or newer. Check both Node and npm in the terminal where you start Suitor.

```bash
node --version
npm --version
```

If either command is missing, install [Node.js](https://nodejs.org/en/download), reopen the terminal and check again.

## npm Cannot Find package.json or a Package

If npm reports `ENOENT` for `package.json`, open the folder containing the cloned Suitor repository in your terminal. Check that `package.json` and `web` are both present. If a scan reports `ERR_MODULE_NOT_FOUND`, stop the server and run `npm install` followed by `npm start` from that same folder.

## Python Is Not Available

Suitor looks for `python3` first and then `python`. Python is required for PDF and DOCX text extraction and for application package generation.

Windows:

```powershell
python --version
```

macOS or Linux:

```bash
python3 --version
```

If the command is not found, install Python 3 and make sure it is on `PATH`. On Windows, enable the installer option that adds `python.exe` to `PATH`. On Ubuntu or Debian, install the required packages:

```bash
sudo apt update
sudo apt install python3 python3-pip python3-venv
```

Then open a new terminal and restart Suitor.

## Missing pypdf Or docx Module

Errors such as `No module named 'pypdf'` or `No module named 'docx'` mean the extraction packages are not installed for the Python interpreter Suitor found. The `docx` module is installed from the package named `python-docx`.

Windows:

```powershell
python -m pip install pypdf python-docx
```

macOS or Linux:

```bash
mkdir -p "$HOME/.venvs"
python3 -m venv "$HOME/.venvs/suitor"
source "$HOME/.venvs/suitor/bin/activate"
python3 -m pip install pypdf python-docx
```

Run the command with the same interpreter shown by the version check. Keep the virtual environment active when starting Suitor, then retry the PDF or DOCX upload.

## CLI Not Found

Check:

```bash
codex --version
claude --version
```

Only the command for your selected CLI needs to work. If installed somewhere unusual, set `SUITOR_CODEX_BIN` or `SUITOR_CLAUDE_BIN`. Cursor users can skip both commands and [configure their Cursor API key](INSTALL.md#ai-provider-authentication).

## CLI Login Probe Fails

Check the selected provider from the terminal where you start Suitor.

- For Codex, run `codex login status`. To sign in, run `codex login`.
- For Claude Code, run `claude auth status`. To sign in, run `claude auth login`.

Restart Suitor after signing in. Avoid sharing authentication output or keys in screenshots.

## Port In Use

Change the port in `suitor.config.json` or set:

```bash
SUITOR_PORT=8788 npm start
```

PowerShell:

```powershell
$env:SUITOR_PORT="8788"; npm start
```

## Cannot Unlock

Look for **Token file** in the terminal running Suitor. Open that exact path in a text editor. If you accepted the setup defaults, you can open it from a second terminal with the command for your system.

Windows PowerShell

```powershell
notepad "$HOME\Suitor Profile\.suitor-runtime\local.app-token"
```

macOS

```bash
open -t "$HOME/Suitor Profile/.suitor-runtime/local.app-token"
```

Linux

```bash
xdg-open "$HOME/Suitor Profile/.suitor-runtime/local.app-token"
```

Paste only the file contents into **Unlock Suitor**. Keep this token private. A custom profile location or person key changes the path.

## Playwright Browser Missing

Core Suitor can run without Chromium. Chromium is required for LinkedIn and Google Careers browser sessions and searches, browser recovery on JavaScript-rendered pages, and the full regression test suite.

`npm install` installs the Playwright package but not the separate Chromium browser. Install Chromium with:

```bash
npx playwright install chromium
```

If this error appears after a Playwright upgrade, run the command again so the installed Chromium revision matches Playwright.

## Empty Scan Results

1. Finish Tier 1 onboarding. Check that `portals.yml` exists in the profile folder printed at startup.
2. In **Settings**, check **Target Companies & Direct ATS Boards**. Add an employer's public job board URL or a feed and enable its [provider](SOURCES.md). An enabled provider alone does not specify which companies to search.
3. Run **Quick Scan**. If it finds no candidates, check the board for open roles matching your title, location and pay filters.
4. Choose **Run Verified Scan** to check shortlisted postings. Previously tracked or dismissed roles may be filtered out. A scan with no new candidates can leave your previous report visible.

## Database Locked

Stop duplicate Suitor servers, wait a few seconds, and restart. The database is `<profile root>/.suitor-runtime/suitor.sqlite`.

## Tailoring Is Disabled

Finish Tier 2 intake and upload a resume. Scanning unlocks at Tier 1; tailored materials unlock at Tier 2.

## LinkedIn Checkpoint

Stop the scan, solve the checkpoint manually in the browser, and slow down. Do not try to bypass security controls.
