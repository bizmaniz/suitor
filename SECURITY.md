# Security Policy

Please report vulnerabilities privately through GitHub Security Advisories for this repository. Do not open a public issue for security reports.

## Supported Versions

| Version | Supported |
|---|---|
| Latest `main` and newest release (`v1.2.x`) | Yes |
| Older releases | No; update first |

## Threat Model

Suitor is a single-user local app. It stores profile data, resumes, generated drafts, browser state, and a SQLite database on your machine.

Important boundaries:

- The web server binds to `127.0.0.1` by default.
- LAN exposure is refused unless you set both a non-loopback `SUITOR_HOST` and `SUITOR_ALLOW_LAN=1`.
- LAN mode is trusted-network only. Suitor does not provide TLS; put it behind your own secure network controls if you expose it beyond your machine.
- `SUITOR_ALLOWED_HOSTS` restricts accepted Host headers in LAN mode.
- In LAN mode, Suitor blocks user-controlled URL fetches to private, loopback, link-local, and metadata IP ranges and re-validates redirects.
- Repeated failed authentication attempts are throttled.
- The assistant reads untrusted job-posting text. Suitor frames that text as data, disables tool use for non-interactive scoring and tailoring calls, confines chat attachments to `<runtimeRoot>/uploads`, and runs CLI agents inside the profile folder.
- Codex and Claude use your local CLI login. Optional Cursor (`CURSOR_API_KEY`) and Adzuna (`ADZUNA_APP_ID` / `ADZUNA_APP_KEY`) keys entered in the UI are stored outside `suitor.config.json` in `<runtimeRoot>/provider-secrets.json` with owner-only permissions (`0600` on POSIX, current-user Modify ACL on Windows) and stripped from unrelated child processes.
- Background scoring and browser cancellation verify process command-line ownership before signaling saved PIDs.
- Suitor does not store LinkedIn passwords or job-board passwords, and never auto-submits applications or messages.

## Reporting

Include:

- Affected commit or version.
- Steps to reproduce.
- Expected and actual behavior.
- Impact and suggested fix, if known.

We aim to acknowledge reports within 5 business days.
