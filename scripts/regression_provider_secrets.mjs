#!/usr/bin/env node

import assert from 'assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  adzunaCredentialsFrom,
  childEnvForAdzunaScan,
  childEnvForCli,
  childEnvForCursorScan,
  cursorApiKeyFrom,
  loadProviderSecrets,
  privateFileIsRestricted,
  saveProviderSecretsFile,
} from '../web/provider_secrets.mjs';

const tempDir = mkdtempSync(join(tmpdir(), 'Suitor-secrets-'));
const secretsPath = join(tempDir, 'provider-secrets.json');

try {
  // 1. Create -> replace -> add second provider -> remove one (must never throw EPERM on Windows or POSIX)
  saveProviderSecretsFile(secretsPath, { cursor: { apiKey: 'test-key-1' } });
  assert.equal(privateFileIsRestricted(secretsPath), true, 'created provider-secrets.json must have restricted ACL/mode');
  assert.equal(loadProviderSecrets(secretsPath).secrets.cursor.apiKey, 'test-key-1');

  // Replace existing key (tests Modify/Delete permission on Windows)
  saveProviderSecretsFile(secretsPath, { cursor: { apiKey: 'test-key-2' } });
  assert.equal(loadProviderSecrets(secretsPath).secrets.cursor.apiKey, 'test-key-2');

  // Add second provider (Adzuna)
  saveProviderSecretsFile(secretsPath, {
    cursor: { apiKey: 'test-key-2' },
    adzuna: { appId: 'adz_id_99', appKey: 'adz_key_99' },
  });
  const both = loadProviderSecrets(secretsPath);
  assert.equal(cursorApiKeyFrom({}, both.secrets), 'test-key-2');
  assert.equal(adzunaCredentialsFrom({}, both.secrets).configured, true);

  // Remove one provider and keep the other
  saveProviderSecretsFile(secretsPath, { adzuna: { appId: 'adz_id_99', appKey: 'adz_key_99' } });
  assert.equal(cursorApiKeyFrom({}, loadProviderSecrets(secretsPath).secrets), '');
  assert.equal(privateFileIsRestricted(secretsPath), true);

  // 2. Forced write/rename failure must unlink temporary files and leave zero .tmp files behind
  assert.throws(() => {
    saveProviderSecretsFile(
      secretsPath,
      { cursor: { apiKey: 'test-key-fail' } },
      {
        renameImpl: () => {
          throw new Error('simulated atomic rename failure');
        },
      },
    );
  }, /simulated atomic rename failure/);

  const leftovers = readdirSync(tempDir).filter(name => name.endsWith('.tmp'));
  assert.deepEqual(leftovers, [], 'failed saveProviderSecretsFile must clean up temporary files');
  assert.equal(
    adzunaCredentialsFrom({}, loadProviderSecrets(secretsPath).secrets).appId,
    'adz_id_99',
    'original file must survive failed replacement intact',
  );

  // 3. Corrupt file surfaces explicit error instead of silently wiping
  const corruptPath = join(tempDir, 'corrupt-secrets.json');
  writeFileSync(corruptPath, '{not-valid-json', 'utf-8');
  const corrupt = loadProviderSecrets(corruptPath);
  assert.match(corrupt.error, /corrupt file/i);

  // 4. Child environment isolation: generic CLI / Python / chat children strip provider secrets
  const dirtyBase = {
    PATH: process.env.PATH || '',
    CURSOR_API_KEY: 'cur_host_env',
    ADZUNA_APP_ID: 'adz_host_id',
    ADZUNA_APP_KEY: 'adz_host_key',
  };
  const cliEnv = childEnvForCli(dirtyBase, { provider: 'openai' });
  assert.equal('CURSOR_API_KEY' in cliEnv, false, 'Codex/Claude/Python child env must strip CURSOR_API_KEY');
  assert.equal('ADZUNA_APP_ID' in cliEnv, false, 'Codex/Claude/Python child env must strip ADZUNA_APP_ID');
  assert.equal('ADZUNA_APP_KEY' in cliEnv, false, 'Codex/Claude/Python child env must strip ADZUNA_APP_KEY');

  const cursorOnly = childEnvForCursorScan(dirtyBase, { cursorKey: 'cur_stored', provider: 'cursor' });
  assert.equal(cursorOnly.CURSOR_API_KEY, 'cur_stored');
  assert.equal('ADZUNA_APP_KEY' in cursorOnly, false);

  const nonCursorScan = childEnvForCursorScan(dirtyBase, { cursorKey: 'cur_stored', provider: 'anthropic' });
  assert.equal('CURSOR_API_KEY' in nonCursorScan, false, 'non-Cursor scan must never receive CURSOR_API_KEY');

  const adzunaOnly = childEnvForAdzunaScan(dirtyBase, { adzuna: { appId: 'id1', appKey: 'key1' }, provider: 'cursor' });
  assert.equal(adzunaOnly.ADZUNA_APP_ID, 'id1');
  assert.equal(adzunaOnly.ADZUNA_APP_KEY, 'key1');
  assert.equal('CURSOR_API_KEY' in adzunaOnly, false, 'quick scan must never receive CURSOR_API_KEY');

  console.log('provider secrets regression passed');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
