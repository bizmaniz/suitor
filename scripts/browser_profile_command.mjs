// Browser profile process identification for safe cancellation on POSIX & Windows.
// Only matches when the executable itself is Chrome, Chromium, or Edge AND the
// --user-data-dir flag points at Suitor's exact browser profile directory.

const ALLOWED_BROWSER_BASENAMES = new Set([
  'chrome',
  'chrome.exe',
  'chrome-headless-shell',
  'chrome-headless-shell.exe',
  'chromium',
  'chromium.exe',
  'chromium-browser',
  'google chrome',
  'google chrome for testing',
  'google chrome helper',
  'google chrome helper (renderer)',
  'google chrome helper (gpu)',
  'google chrome helper (plugin)',
  'chromium helper',
  'chromium helper (renderer)',
  'chromium helper (gpu)',
  'msedge',
  'msedge.exe',
  'microsoft edge',
  'microsoft edge helper',
]);

function extractExecutableToken(command = '') {
  const trimmed = String(command || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('"')) {
    const end = trimmed.indexOf('"', 1);
    return end > 0 ? trimmed.slice(1, end) : trimmed.slice(1);
  }
  if (trimmed.startsWith("'")) {
    const end = trimmed.indexOf("'", 1);
    return end > 0 ? trimmed.slice(1, end) : trimmed.slice(1);
  }
  // Unquoted macOS/Linux command lines from `ps -ax -o pid=,command=` may contain
  // spaces inside `.app/Contents/MacOS/Google Chrome ... --flag`. Split before the
  // first ` --` argument if it refers to a `.app/Contents/MacOS/` bundle, otherwise
  // take the first whitespace-delimited token.
  const appBundleMatch = trimmed.match(/^(\S.*?\.app\/Contents\/(?:MacOS|Frameworks\/[^/]+\.framework\/Helpers\/[^/]+\.app\/Contents\/MacOS)\/[^-]+?)(?=\s+--|\s*$)/i);
  if (appBundleMatch) return appBundleMatch[1].trim();
  return trimmed.split(/\s+/)[0] || '';
}

export function isBrowserExecutableCommand(command = '') {
  const executable = extractExecutableToken(command);
  if (!executable) return false;
  const normalized = executable.replace(/\\/g, '/').replace(/\/+$/, '');
  const base = (normalized.split('/').pop() || '').trim().toLowerCase();
  if (!base) return false;
  if (ALLOWED_BROWSER_BASENAMES.has(base)) return true;
  // Versioned Chromium/Chrome binaries on Linux distros, e.g. google-chrome-stable, microsoft-edge-stable
  return /^(?:google-chrome(?:-(?:stable|beta|unstable))?|chromium(?:-browser)?|microsoft-edge(?:-(?:stable|beta|dev))?)$/i.test(base);
}

export function isSuitorBrowserProfileCommand(command, profileDir, { platform = process.platform } = {}) {
  const cmd = String(command || '');
  const profile = String(profileDir || '').replace(/[\\/]+$/, '');
  if (!cmd || !profile) return false;
  if (!isBrowserExecutableCommand(cmd)) return false;

  const caseSensitive = platform === 'linux';
  const lower = cmd.toLowerCase();
  const flag = '--user-data-dir';
  let from = 0;
  while (from < lower.length) {
    const idx = lower.indexOf(flag, from);
    if (idx < 0) return false;
    // Must be at start or preceded by whitespace
    if (idx > 0 && !/\s/.test(cmd[idx - 1])) {
      from = idx + flag.length;
      continue;
    }
    const afterFlag = cmd.slice(idx + flag.length);
    if (afterFlag && !/^[\s=]/.test(afterFlag)) {
      from = idx + flag.length;
      continue;
    }
    const after = afterFlag.replace(/^[\s=]+/, '');
    const quoted = after.match(/^"([^"]+)"|^'([^']+)'|^(\S+)/);
    if (!quoted) return false;
    const value = String(quoted[1] || quoted[2] || quoted[3] || '').replace(/[\\/]+$/, '');
    if (caseSensitive ? value === profile : value.toLowerCase() === profile.toLowerCase()) {
      return true;
    }
    from = idx + flag.length;
  }
  return false;
}

export function posixBrowserProfileProcessIds(psStdout, profileDir, currentPid, { platform = process.platform } = {}) {
  return String(psStdout || '')
    .split(/\r?\n/)
    .flatMap(line => {
      const trimmed = line.trim();
      if (!trimmed) return [];
      const match = trimmed.match(/^(\d+)\s+(.*)$/);
      if (!match) return [];
      const pid = Number(match[1]);
      if (!Number.isFinite(pid) || pid <= 0 || pid === currentPid) return [];
      if (!isSuitorBrowserProfileCommand(match[2], profileDir, { platform })) return [];
      return [pid];
    });
}
