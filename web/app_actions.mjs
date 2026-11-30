export function extractJsonObjectAt(text, start) {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escape) escape = false;
      else if (character === '\\') escape = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '{') depth += 1;
    else if (character === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return '';
}

export function extractAppActions(value) {
  const actions = [];
  const source = String(value || '');
  const marker = /(?:^|\n)\s*(?:[-*]\s*)?\[app-action\]\s*/g;
  for (const match of source.matchAll(marker)) {
    let objectStart = Number(match.index) + match[0].length;
    while (/\s/.test(source[objectStart] || '')) objectStart += 1;
    if (source[objectStart] !== '{') continue;
    const json = extractJsonObjectAt(source, objectStart);
    if (!json) continue;
    try {
      actions.push(JSON.parse(json));
    } catch {}
  }
  return actions;
}

export function scanDecisionIsHidden(entry) {
  const decision = String(entry?.decision || '').trim().toLowerCase();
  return /^(pass|passed|skip|skipped|dismiss|dismissed|remove|removed|submitted|applied|rejected|closed|screen_scheduled|interviewing|interview|offer|accepted|withdrawn)$/.test(decision);
}

export function hasUiScore(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string' && !value.trim()) return false;
  const num = Number(value);
  return Number.isFinite(num);
}

export function fitLabel(card, shortlistFloor = 75) {
  const raw = card?.score;
  if (!hasUiScore(raw)) return { label: 'Needs score', tone: 'neutral' };
  const num = Number(raw);
  if (num >= shortlistFloor) return { label: 'Strong fit', tone: 'good' };
  if (num >= 65) return { label: 'Needs decision', tone: 'warn' };
  return { label: 'Low fit', tone: 'low' };
}
