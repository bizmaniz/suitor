// @ts-check

export function asList(value) {
  if (Array.isArray(value)) return value.map(v => String(v || '').trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map(v => v.trim()).filter(Boolean);
  return [];
}

export function matchesAnyTerm(haystack, terms) {
  const values = asList(terms);
  if (values.length === 0) return false;
  const text = String(haystack || '').toLowerCase();
  return values.some(term => text.includes(String(term || '').toLowerCase()));
}

export function passesIncludeExclude(haystack, includeTerms, excludeTerms) {
  const includes = asList(includeTerms);
  const excludes = asList(excludeTerms);
  if (includes.length > 0 && !matchesAnyTerm(haystack, includes)) return false;
  if (excludes.length > 0 && matchesAnyTerm(haystack, excludes)) return false;
  return true;
}
