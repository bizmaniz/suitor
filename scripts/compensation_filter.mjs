function numeric(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function parseMoneyAmount(raw) {
  if (raw === null || raw === undefined) return 0;
  const value = String(raw).replace(/,/g, '').trim();
  const match = value.match(/\$?\s*(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return 0;
  const suffix = String(match[2] || '').toLowerCase();
  if (suffix === 'm') return Math.round(amount * 1000000);
  if (suffix === 'k') return Math.round(amount * 1000);
  return amount < 1000 ? Math.round(amount * 1000) : Math.round(amount);
}

export function compensationRangeFromText(text) {
  const value = String(text || '')
    .replace(/\u00A0/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;|&mdash;/gi, '-')
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-');
  const moneyToken = String.raw`\$?\s*\d+(?:,\d{3})*(?:\.\d+)?\s*[kKmM]?`;
  const perYear = String.raw`(?:\s*(?:\/\s*(?:yr|year)|per\s+year|annually))?`;
  const patterns = [
    new RegExp(`(?:compensation|salary|base\\s+salary|pay)\\s*(?:range|band)?\\s*:?\\s*(?:is|from)?\\s*(${moneyToken})${perYear}\\s*(?:-|to)\\s*(${moneyToken})${perYear}`, 'i'),
    new RegExp(`(${moneyToken})${perYear}\\s*(?:-|to)\\s*(${moneyToken})${perYear}\\s*(?:base|salary|compensation|annually|per\\s+year|\\/yr|\\/year)?`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (!match) continue;
    const min = parseMoneyAmount(match[1]);
    const max = parseMoneyAmount(match[2]);
    if (min && max) return { min: Math.min(min, max), max: Math.max(min, max), text: match[0] };
  }
  return null;
}

function matchesTokenOrPhrase(text, term) {
  const lower = String(text || '').toLowerCase();
  const clean = String(term || '').trim().toLowerCase();
  if (!clean) return false;
  if (/^[a-z0-9]{1,3}$/.test(clean)) {
    return new RegExp(`(^|[^a-z0-9])${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i').test(lower);
  }
  return lower.includes(clean);
}

export function compensationFloorForLocation(location, config = {}) {
  const floor = numeric(config.floor || config.default_floor || config.remote_floor);
  const overrides = Array.isArray(config.location_overrides) ? config.location_overrides : [];
  for (const entry of overrides) {
    const terms = Array.isArray(entry?.terms) ? entry.terms : [];
    const overrideFloor = numeric(entry?.floor);
    if (overrideFloor && terms.some(term => matchesTokenOrPhrase(location, term))) {
      return overrideFloor;
    }
  }
  return floor;
}

export function compensationTargetForLocation(location, config = {}) {
  const target = numeric(config.target || config.target_floor || config.default_target || config.remote_target);
  const overrides = Array.isArray(config.location_overrides) ? config.location_overrides : [];
  for (const entry of overrides) {
    const terms = Array.isArray(entry?.terms) ? entry.terms : [];
    const overrideTarget = numeric(entry?.target);
    if (overrideTarget && terms.some(term => matchesTokenOrPhrase(location, term))) {
      return overrideTarget;
    }
  }
  return target;
}

export function compensationDecision({ compensation = '', location = '' } = {}, config = {}) {
  if (!config || Object.keys(config).length === 0 || config.enabled === false) {
    return { passes: true, reason: 'No compensation filter configured.' };
  }
  const range = compensationRangeFromText(compensation);
  if (!range?.max) {
    return { passes: true, reason: 'No parsable compensation range.' };
  }
  const floor = compensationFloorForLocation(location, config);
  if (!floor) {
    return { passes: true, range, reason: 'No compensation floor configured.' };
  }
  if (range.max < floor) {
    return {
      passes: false,
      range,
      floor,
      reason: `Known compensation max ${range.max} is below configured floor ${floor}.`,
    };
  }
  const target = compensationTargetForLocation(location, config);
  if (target && range.max < target) {
    return {
      passes: true,
      range,
      floor,
      target,
      warning: `Known compensation max ${range.max} clears floor ${floor} but is below target ${target}.`,
      reason: 'Compensation clears configured floor but is below target.',
    };
  }
  return { passes: true, range, floor, target, reason: 'Compensation clears configured floor.' };
}

export function buildCompensationFilter(config) {
  return (job = {}) => compensationDecision({
    compensation: job.compensation || job.salary || job.postedComp || '',
    location: job.location || '',
  }, config);
}
