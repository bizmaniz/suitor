import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
import { dirname } from 'path';

// Provider credentials (Cursor API key, Adzuna App ID/Key) live in
// <runtimeRoot>/provider-secrets.json, never in suitor.config.json.
// POSIX uses mode 0600. Windows restricts ACLs with Modify (M) access for the
// current user only (dropping Everyone and BUILTIN\Users) BEFORE writing any
// secret payload so replacements succeed without EPERM and failed writes never
// leave plaintext temp files behind.

export function cursorApiKeyFrom(env = process.env, secrets = {}) {
  return String(env.CURSOR_API_KEY || secrets.cursor?.apiKey || '').trim();
}

export function adzunaCredentialsFrom(env = process.env, secrets = {}) {
  const appId = String(env.ADZUNA_APP_ID || secrets.adzuna?.appId || '').trim();
  const appKey = String(env.ADZUNA_APP_KEY || secrets.adzuna?.appKey || '').trim();
  const what = String(secrets.adzuna?.what || '').trim();
  const where = String(secrets.adzuna?.where || '').trim();
  const country = String(secrets.adzuna?.country || 'us').trim().toLowerCase() || 'us';
  return {
    appId,
    appKey,
    what,
    where,
    country,
    configured: Boolean(appId && appKey),
  };
}

export function loadProviderSecrets(filePath) {
  let raw;
  try {
    raw = readFileSync(filePath, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return { secrets: {}, error: '' };
    return { secrets: {}, error: `${err.code || 'read error'}: ${err.message}` };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { secrets: {}, error: 'corrupt file: not a JSON object' };
    }
    return { secrets: parsed, error: '' };
  } catch (err) {
    return { secrets: {}, error: `corrupt file: ${err.message}` };
  }
}

export function saveProviderSecretsFile(filePath, next, {
  writeImpl = writeFileSync,
  renameImpl = renameSync,
  restrictImpl = restrictPrivateFile,
} = {}) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const payload = `${JSON.stringify(next || {}, null, 2)}\n`;
  try {
    // 1. Create empty placeholder temp file first, then restrict ACL/mode BEFORE writing secret content.
    writeFileSync(tmp, '', { encoding: 'utf-8', mode: 0o600 });
    restrictImpl(tmp);
    // 2. Ensure existing target on Windows has Modify (Delete) permission so atomic rename replacement succeeds.
    if (existsSync(filePath)) {
      restrictImpl(filePath);
    }
    // 3. Write secret payload into the already-restricted temporary file, then atomically replace target.
    writeImpl(tmp, payload, { encoding: 'utf-8', mode: 0o600 });
    renameImpl(tmp, filePath);
    restrictImpl(filePath);
  } catch (err) {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {}
    throw err;
  }
}

export function restrictPrivateFile(filePath) {
  if (!filePath || !existsSync(filePath)) return;
  if (process.platform === 'win32') {
    restrictWindowsAcl(filePath);
    return;
  }
  chmodSync(filePath, 0o600);
}

export function privateFileIsRestricted(filePath) {
  if (!filePath || !existsSync(filePath)) return false;
  if (process.platform === 'win32') return windowsAclIsRestricted(filePath);
  return (statSync(filePath).mode & 0o777) === 0o600;
}

function currentWindowsPrincipal() {
  const user = String(process.env.USERNAME || process.env.USER || '').trim();
  const domain = String(process.env.USERDOMAIN || '').trim();
  if (domain && user) return `${domain}\\${user}`;
  return user;
}

function restrictWindowsAcl(filePath) {
  const principal = currentWindowsPrincipal();
  if (!principal) return;
  // Grant Modify (M = Read + Write + Delete) to current user first, then remove inheritance
  // so Everyone / BUILTIN\Users are stripped while preserving replacement (Delete) rights.
  const res = spawnSync('icacls', [filePath, '/inheritance:r', '/grant:r', `${principal}:(M)`], {
    encoding: 'utf-8',
    windowsHide: true,
  });
  if (res.status !== 0) {
    const fallbackUser = String(process.env.USERNAME || process.env.USER || '').trim();
    if (fallbackUser && fallbackUser !== principal) {
      spawnSync('icacls', [filePath, '/inheritance:r', '/grant:r', `${fallbackUser}:(M)`], {
        encoding: 'utf-8',
        windowsHide: true,
      });
    }
  }
}

function windowsAclIsRestricted(filePath) {
  const result = spawnSync('icacls', [filePath], {
    encoding: 'utf-8',
    windowsHide: true,
  });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  if (result.status !== 0) return false;
  if (/\bEveryone\b/i.test(output)) return false;
  if (/BUILTIN\\Users/i.test(output)) return false;
  return true;
}

// Generic CLI children (Claude, Codex, Python package generators, browser adapter, liveness)
// must never inherit provider API keys from process.env or provider-secrets.json.
export function childEnvForCli(baseEnv = {}, { provider = '' } = {}) {
  const env = { ...baseEnv };
  delete env.CURSOR_API_KEY;
  delete env.ADZUNA_APP_ID;
  delete env.ADZUNA_APP_KEY;
  if (provider) env.SUITOR_LLM_PROVIDER = String(provider);
  return env;
}

export function childEnvForCursorScan(baseEnv = {}, { cursorKey = '', provider = '' } = {}) {
  const env = childEnvForCli(baseEnv, { provider });
  const selected = String(provider || env.SUITOR_LLM_PROVIDER || '').trim().toLowerCase();
  const key = String(cursorKey || '').trim();
  if (selected === 'cursor' && key) env.CURSOR_API_KEY = key;
  return env;
}

export function childEnvForAdzunaScan(baseEnv = {}, { adzuna = null, provider = '' } = {}) {
  const env = childEnvForCli(baseEnv, { provider });
  if (adzuna?.appId && adzuna?.appKey) {
    env.ADZUNA_APP_ID = String(adzuna.appId).trim();
    env.ADZUNA_APP_KEY = String(adzuna.appKey).trim();
  }
  return env;
}

export function nodeVersionAtLeast(current, minimum = '22.13.0') {
  const parts = value => String(value || '').replace(/^v/i, '').split('.').map(part => Number(part) || 0);
  const left = parts(current);
  const right = parts(minimum);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    if ((left[i] || 0) > (right[i] || 0)) return true;
    if ((left[i] || 0) < (right[i] || 0)) return false;
  }
  return true;
}
