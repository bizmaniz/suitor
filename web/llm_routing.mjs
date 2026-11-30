// Unified provider-agnostic LLM routing for scoring and tailoring.
// Always tries ONLY the user's selected provider (openai, anthropic, or cursor)
// and falls back to the local heuristic/skeleton implementation if it fails.
// Never silently sends user data to another paid provider.

export function normalizeSelectedProvider(provider = '') {
  const value = String(provider || '').trim().toLowerCase();
  if (value === 'cursor' || value === 'anthropic' || value === 'openai') return value;
  return 'openai';
}

export function providerDisplayName(provider = '') {
  const selected = normalizeSelectedProvider(provider);
  if (selected === 'cursor') return 'Cursor';
  if (selected === 'anthropic') return 'Claude';
  return 'Codex';
}

export async function runSelectedScoring({
  provider = '',
  fetched = [],
  runCursor,
  runClaude,
  runCodex,
  fallback,
} = {}) {
  const selected = normalizeSelectedProvider(provider);
  const label = providerDisplayName(selected);
  const others = ['Codex', 'Claude', 'Cursor'].filter(name => name !== label).join(' or ');
  try {
    if (selected === 'cursor') {
      if (typeof runCursor !== 'function') throw new Error('Cursor scoring handler is unavailable.');
      return await runCursor(fetched);
    }
    if (selected === 'anthropic') {
      if (typeof runClaude !== 'function') throw new Error('Claude scoring handler is unavailable.');
      return await runClaude(fetched);
    }
    if (typeof runCodex !== 'function') throw new Error('Codex scoring handler is unavailable.');
    return await runCodex(fetched);
  } catch (err) {
    const reason = err?.message || String(err);
    const message = `${label} scoring failed: ${reason} Using heuristic fallback. Scores were not taken from ${others}.`;
    return fallback(fetched, message);
  }
}

export async function runSelectedTailoring({
  provider = '',
  payload = {},
  runCursor,
  runClaude,
  runCodex,
  fallback,
} = {}) {
  const selected = normalizeSelectedProvider(provider);
  const label = providerDisplayName(selected);
  const others = ['Codex', 'Claude', 'Cursor'].filter(name => name !== label).join(' or ');
  try {
    if (selected === 'cursor') {
      if (typeof runCursor !== 'function') throw new Error('Cursor tailoring is unavailable.');
      const res = await runCursor(payload);
      return { ...res, provider: selected, usedFallback: false };
    }
    if (selected === 'anthropic') {
      if (typeof runClaude !== 'function') throw new Error('Claude tailoring is unavailable.');
      const res = await runClaude(payload);
      return { ...res, provider: selected, usedFallback: false };
    }
    if (typeof runCodex !== 'function') throw new Error('Codex tailoring is unavailable.');
    const res = await runCodex(payload);
    return { ...res, provider: selected, usedFallback: false };
  } catch (err) {
    const reason = err?.message || String(err);
    const fallbackNotice = `${label} tailoring failed (${reason}). Using local profile draft skeleton fallback; data was not sent to ${others}.`;
    const res = await fallback(payload, fallbackNotice);
    return { ...res, provider: 'local-fallback', usedFallback: true, fallbackNotice };
  }
}

const ALLOWED_WEB_LLM_FIELDS = new Set(['provider', 'model', 'cursorModel', 'permissionMode']);
const ALLOWED_PERMISSION_MODES = new Set(['default', 'plan']);

export function sanitizeWebLlmPatch(existingLlm = {}, incomingLlm = {}) {
  const next = { ...(existingLlm || {}) };
  if (!incomingLlm || typeof incomingLlm !== 'object' || Array.isArray(incomingLlm)) {
    return next;
  }
  for (const [key, rawValue] of Object.entries(incomingLlm)) {
    if (!ALLOWED_WEB_LLM_FIELDS.has(key)) continue;
    const value = String(rawValue ?? '').trim();
    if (key === 'provider') {
      next.provider = normalizeSelectedProvider(value || next.provider || 'openai');
    } else if (key === 'permissionMode') {
      next.permissionMode = ALLOWED_PERMISSION_MODES.has(value) ? value : 'default';
    } else if (key === 'model' || key === 'cursorModel') {
      if (!value) {
        delete next[key];
      } else if (/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(value)) {
        next[key] = value;
      } else {
        throw new Error(`Invalid LLM ${key} identifier.`);
      }
    }
  }
  return next;
}
