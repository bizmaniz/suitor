# Workspaces

Suitor serves a unified React + TypeScript interface at `/` separating daily job-search execution, profile knowledge, and system controls.

## Work

- **Applications** tracks active applications, interviews, offers, rejections, and withdrawn roles, with `.ics` interview calendar export and an **Application Notes & Timeline** drawer (keyed on normalized `company::role` so notes and events survive tracker re-imports).
- **Job Board** displays all durable SQLite roles across **Active Scored**, **Needs Full JD**, and **Passed** tabs, plus **Add JD to Score** for background scoring of pasted job descriptions with live queue status and retry controls.
- **Scans** runs Quick Scan across 34 providers and Verified Scan for full-JD rubric scoring, manages multi-lane LinkedIn search chips (`;` separated), and provides **Browser Activity** controls for both LinkedIn and Google Careers.
- **Capture** saves outside roles (referrals, recruiter outreach, direct links) with soft-delete support and imports pasted application update emails without connecting to an inbox.
- **Resume Studio** manages your canonical master resume, editable Markdown working copy, **Tailor for This JD** streaming generation (with `.md` and optional `.docx` export), and searchable package library.

## Knowledge

- **Learning Insights** tracks source counts, durable suppressions, **21-day mature cohort conversion** (separating `<21d` recent open roles from `21d+` silent applications and highlighting silent-rate cautions), and one-click **Source Audits**.
- **Assessments** stores PDF, DOCX, Markdown, and text work-style assessments inside the profile as soft context for chat and interview prep.
- **Reference** displays the generated `Candidate Search Profile.md`, `Job Scan Prompt.md`, and `Intake Status.md`.

## System

- **Settings** houses AI Provider & Cursor SDK configuration, Adzuna API credentials, structured Target Companies & ATS board URLs, 34 provider toggles, custom RSS feeds, Light/Dark theme switching, Setup Wizard access, SQLite backups, and JSON/CSV exports.
