#!/usr/bin/env node

import assert from 'assert/strict';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { waitForSuitorServer } from './regression_server_wait.mjs';
import { claudeBinFrom, claudeTextOnlyArgs } from '../web/claude_cli.mjs';
import { collectCursorContext } from '../web/cursor_context.mjs';
import { runSelectedScoring, runSelectedTailoring, sanitizeWebLlmPatch } from '../web/llm_routing.mjs';

const APP_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

// 1. Claude CLI args disable tools & session persistence and honor config.llm.claudeBin
const claudeArgs = claudeTextOnlyArgs({ model: 'sonnet' });
assert.deepEqual(claudeArgs, ['-p', '--tools', '', '--no-session-persistence', '--model', 'sonnet']);
assert.equal(claudeBinFrom({ llm: { claudeBin: '/opt/claude/bin/claude' } }, {}), '/opt/claude/bin/claude');

// 2. LLM routing honors selected provider and falls back locally without cross-vendor hop
let called = [];
const cursorScore = await runSelectedScoring({
  provider: 'cursor',
  fetched: [{ title: 'Ops Lead' }],
  runCursor: async () => { called.push('cursor'); return { rows: [{ score: 88 }] }; },
  runClaude: async () => { called.push('claude'); return { rows: [] }; },
  runCodex: async () => { called.push('codex'); return { rows: [] }; },
  fallback: (_f, msg) => ({ rows: [], fallbackMsg: msg }),
});
assert.deepEqual(called, ['cursor']);
assert.equal(cursorScore.rows[0].score, 88);

called = [];
const failedAnthropic = await runSelectedScoring({
  provider: 'anthropic',
  fetched: [{ title: 'Ops Lead' }],
  runCursor: async () => { called.push('cursor'); return {}; },
  runClaude: async () => { called.push('claude'); throw new Error('CLI missing'); },
  runCodex: async () => { called.push('codex'); return {}; },
  fallback: (_f, msg) => ({ rows: [], fallbackMsg: msg }),
});
assert.deepEqual(called, ['claude'], 'failure on Claude must NOT invoke Codex or Cursor');
assert.match(failedAnthropic.fallbackMsg, /Scores were not taken from Codex or Cursor/);

called = [];
const cursorTailor = await runSelectedTailoring({
  provider: 'cursor',
  payload: { company: 'Acme', role: 'Lead', jdText: 'Full JD' },
  runCursor: async () => { called.push('cursor'); return { resumeMarkdown: '# Tailored Resume' }; },
  runClaude: async () => { called.push('claude'); return {}; },
  runCodex: async () => { called.push('codex'); return {}; },
  fallback: async () => ({ resumeMarkdown: '# Fallback' }),
});
assert.equal(cursorTailor.usedFallback, false);
assert.equal(cursorTailor.provider, 'cursor');

// 3. sanitizeWebLlmPatch blocks claudeBin / codexBin / shell metacharacter model injection
const sanitized = sanitizeWebLlmPatch(
  { provider: 'openai', claudeBin: '/usr/local/bin/claude' },
  { provider: 'anthropic', model: 'claude-sonnet-4-5', claudeBin: '/tmp/evil.sh', codexBin: '/tmp/evil2.sh', permissionMode: 'bypassPermissions' },
);
assert.equal(sanitized.provider, 'anthropic');
assert.equal(sanitized.model, 'claude-sonnet-4-5');
assert.equal(sanitized.claudeBin, '/usr/local/bin/claude', 'claudeBin from HTTP body must be ignored');
assert.equal('codexBin' in sanitized, false, 'codexBin from HTTP body must be ignored');
assert.equal(sanitized.permissionMode, 'default', 'disallowed permissionMode must clamp to default');
assert.throws(() => sanitizeWebLlmPatch({}, { model: 'sonnet; rm -rf /' }), /Invalid LLM model/);

// 4. collectCursorContext rejects attachments outside uploadsRoot
const tempRoot = mkdtempSync(join(tmpdir(), 'Suitor-llm-ctx-'));
const uploadsRoot = join(tempRoot, 'uploads');
mkdirSync(uploadsRoot, { recursive: true });
const outsideSecret = join(tempRoot, 'outside-secret.txt');
writeFileSync(outsideSecret, 'TOP SECRET', 'utf-8');
assert.throws(() => {
  collectCursorContext({
    profilePaths: [],
    attachments: [{ name: 'secret.txt', path: outsideSecret }],
    uploadsRoot,
  });
}, /Attachment path must reference a file uploaded into Suitor/);

// 5. End-to-end server test: /api/onboarding allowlist + /api/chat attachment guard + SUITOR_CURSOR_STUB chat & tailoring
const profileRoot = mkdtempSync(join(tmpdir(), 'Suitor-llm-srv-'));
const configDir = resolve(profileRoot, 'config');
const runtimeRoot = resolve(profileRoot, '.suitor-runtime');
const port = 24000 + Math.floor(Math.random() * 1500);
const personKey = 'llmtest';
const tokenPath = resolve(runtimeRoot, 'llmtest.app-token');
const cursorStubPath = resolve(profileRoot, 'cursor-stub.json');

mkdirSync(configDir, { recursive: true });
mkdirSync(runtimeRoot, { recursive: true });
writeFileSync(
  cursorStubPath,
  '# Sample Candidate\n\n## Summary\nTailored executive operations leader.\n\nScore: 86/100\n',
  'utf-8',
);
writeFileSync(resolve(profileRoot, 'Candidate Search Profile.md'), '# Candidate Search Profile\nOperations leader.\n', 'utf-8');
writeFileSync(resolve(profileRoot, 'Candidate Search Profile.json'), JSON.stringify({
  scoring: { thresholds: { shortlist: 75, manual_review_min: 65, reject_below: 65 } },
}), 'utf-8');
writeFileSync(resolve(profileRoot, 'Job Scan Prompt.md'), '# Job Scan Prompt\n', 'utf-8');
writeFileSync(resolve(configDir, 'suitor.config.json'), JSON.stringify({
  onboarded: true,
  personKey,
  candidateName: 'Sample Candidate',
  candidateFirst: 'Sample',
  assistantName: 'Scout',
  profileRoot,
  runtimeRoot,
  assessmentsRoot: resolve(profileRoot, 'Assessments'),
  host: '127.0.0.1',
  port,
  llm: { provider: 'cursor', cursorModel: 'composer-2.5' },
  intake: {
    tier1: { basics: 'Ops', targetRole: 'Director', logistics: 'Remote', compensation: '$150k' },
    tier2: { experience: '10 yrs', strengths: 'Execution', voice: 'Direct' },
  },
}, null, 2), 'utf-8');

const server = spawn(process.execPath, ['web/server.mjs'], {
  cwd: APP_ROOT,
  env: {
    ...process.env,
    SUITOR_CONFIG_DIR: configDir,
    CURSOR_API_KEY: 'cur_test_stub_key',
    SUITOR_CURSOR_STUB: cursorStubPath,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let stdout = '';
let stderr = '';
server.stdout.on('data', c => { stdout += c.toString(); });
server.stderr.on('data', c => { stderr += c.toString(); });

try {
  const token = await waitForSuitorServer({ port, tokenPath, child: server, getOutput: () => `${stdout}\n${stderr}` });
  const headers = { 'Content-Type': 'application/json', 'X-Suitor-App-Token': token };

  // /api/onboarding ignores injected claudeBin and runtimeRoot
  const obRes = await fetch(`http://127.0.0.1:${port}/api/onboarding`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      runtimeRoot: '/tmp/hijack',
      llm: { provider: 'cursor', claudeBin: '/tmp/evil-bin' },
    }),
  });
  assert.equal(obRes.status, 200);
  const obJson = await obRes.json();
  assert.equal(obJson.config.runtimeRoot, runtimeRoot, 'runtimeRoot must not be overwritable via /api/onboarding');
  assert.equal(obJson.config.llm.claudeBin, '', 'claudeBin must not be writable via /api/onboarding');

  // /api/chat rejects out-of-uploads attachment path with 400
  const badChat = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: 'Summarize this attachment',
      attachments: [{ name: 'token', path: tokenPath }],
    }),
  });
  assert.equal(badChat.status, 400, '/api/chat must reject attachments outside UPLOAD_ROOT');

  // /api/chat streams via Cursor stub cleanly
  const goodChat = await fetch(`http://127.0.0.1:${port}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'Hello Scout' }),
  });
  assert.equal(goodChat.status, 200);
  const chatText = await goodChat.text();
  assert.match(chatText, /Tailored executive operations leader/);

  // /api/tailor runs through Cursor stub and writes tailored Markdown
  const tailorRes = await fetch(`http://127.0.0.1:${port}/api/tailor`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      company: 'Example Corp',
      role: 'Director of Operations',
      jdText: 'Lead cross-functional strategy and operations across product and GTM teams.',
    }),
  });
  assert.equal(tailorRes.status, 200);
  const tailorText = await tailorRes.text();
  assert.match(tailorText, /Download:.*\.md\s*\|\s*\/api\/download\?path=/i);

  console.log('llm providers regression passed');
} finally {
  if (server.exitCode === null) {
    server.kill();
    await new Promise(r => server.once('exit', r));
  }
  rmSync(tempRoot, { recursive: true, force: true });
  rmSync(profileRoot, { recursive: true, force: true });
}
