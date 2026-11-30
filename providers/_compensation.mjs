// @ts-check

import { decodeHtmlEntities, stripHtmlTags } from './_html_text.mjs';

export function salaryFromText(text) {
  const normalized = decodeHtmlEntities(String(text || ''))
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const amount = String.raw`\d[\dk.,]*(?:\s*[kK])?(?![A-Za-z])(?!(?:\s*(?:m|mm|b|bn|million|billion)\b))`;
  const money = String.raw`(?:\$|USD\s*)${amount}`;
  const period = String.raw`(?:\s*(?:\/\s*(?:yr|year)|per\s+year|annually|annual|yearly))?`;
  const suffix = String.raw`(?:\s*(?:base(?:\s+salary)?|salary|OTE|total\s+comp(?:ensation)?|compensation|plus\s+bonus|plus\s+equity|and\s+equity|bonus\s+and\s+equity))*`;
  const match = normalized.match(new RegExp(`${money}${period}(?:\\s*(?:-|to)\\s*(?:\\$|USD\\s*)?${amount}${period})?${suffix}`, 'i'));
  const salary = match ? match[0].replace(/\s+/g, ' ').trim() : '';
  return salaryLooksUseful(salary) ? salary : '';
}

export function salaryLooksUseful(value = '') {
  const text = String(value || '').trim();
  if (!text) return false;
  if (/(?:-|to).*(?:\$|USD\s*)?\d/i.test(text)) return true;
  if (/\d\s*[kKmM]\b/.test(text)) return true;
  if (/\d{3},\d{3}/.test(text)) return true;
  const match = text.replace(/,/g, '').match(/(?:\$|USD\s*)\s*(\d+(?:\.\d+)?)/i);
  if (!match) return false;
  return Number(match[1]) >= 1000;
}

export function stripTags(value = '') {
  return decodeHtmlEntities(stripHtmlTags(value))
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}
