# Security Notes

Suitor is designed as a single-user local app. It binds to `127.0.0.1` by default and stores profile data, resumes, generated drafts, browser state, and the local SQLite database inside your chosen profile directory.

## Credential Isolation (`provider-secrets.json`)

- OpenAI Codex and Anthropic Claude Code use your own local CLI authentication—no API keys are stored.
- If you configure optional **Cursor Agent SDK** (`CURSOR_API_KEY`) or **Adzuna** (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`) credentials in the UI, Suitor writes them to `<runtimeRoot>/provider-secrets.json` (never `suitor.config.json`).
- Temporary files are ACL/mode-restricted **before** any secret bytes are written (`0600` on POSIX; current-user Modify `(M)` ACL with inheritance removed on Windows so `Everyone` and `BUILTIN\Users` have no access), and failed writes unlink temporary files cleanly.
- Unrelated child processes (Codex, Claude, Python resume helpers, browser sessions, liveness checks) receive a sanitized environment with `CURSOR_API_KEY`, `ADZUNA_APP_ID`, and `ADZUNA_APP_KEY` stripped.

## Subprocess & Attachment Hardening

- HTTP endpoints (`/api/onboarding`) allowlist editable configuration fields and reject binary-path overrides (`claudeBin`, `codexBin`, `runtimeRoot`, `profileRoot`).
- Non-interactive scoring and tailoring calls disable LLM tool execution (`--tools "" --no-session-persistence` for Claude, `--sandbox read-only` for Codex, `tools: []` for Cursor).
- Chat attachments must resolve inside `<runtimeRoot>/uploads`.
- Background Add JD scoring jobs record a per-spawn `--process-token` and verify the live OS command line before signaling any saved PID on server restart, preventing accidental signals to reused PIDs.
- Browser session cancellation matches only when the executable basename itself is Chrome, Chromium, or Edge and `--user-data-dir` matches the active profile's browser directory (case-sensitive on Linux).

## LAN Mode

Non-loopback binding is refused unless you explicitly set `SUITOR_ALLOW_LAN=1` with a non-loopback `SUITOR_HOST`:

```bash
SUITOR_HOST=0.0.0.0 SUITOR_ALLOW_LAN=1 SUITOR_ALLOWED_HOSTS="192.168.1.20:8787,suitor.local" npm start
```

Use LAN mode only on a trusted private network. LAN mode enables strict SSRF protection across RSS feeds, provider fetches, verified-scan URLs, browser recovery, and liveness checks, blocking loopback, private, link-local, and cloud-metadata IP ranges across redirects.

## Authentication

The browser session uses an `HttpOnly`, `SameSite=Strict` cookie (or `X-Suitor-App-Token` header), enforces same-origin `Origin`/`Referer` checks on state-changing requests, and rate-limits repeated failed unlock attempts.

Report vulnerabilities privately through GitHub Security Advisories rather than public issues.
