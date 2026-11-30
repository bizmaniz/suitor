#!/usr/bin/env node

import { extractAppActions, fitLabel, hasUiScore, scanDecisionIsHidden } from '../web/app_actions.mjs';

function assert(condition, message, evidence = '') {
  if (!condition) throw new Error(`${message}${evidence ? `\n${evidence}` : ''}`);
}

const sample = [
  'Done. I updated the tracker.',
  '',
  '  [app-action] {"type":"application-stage-update","company":"Product.AI","role":"Chief of Staff to the CEO","status":"screen_scheduled","notes":"Interview scheduled."}',
  '- [app-action] {"type":"scan-decision","decision":"passed","company":"Canopy","role":"Strategic Partnerships Director","reason":"User passed due to direct ecosystem conflict."}',
  '[app-action] {"type":"application-submitted","company":"Example AI","role":"Chief of Staff","notes":"Path includes brace-like text: {not json} inside a string."}',
  '[app-action] {"type":"malformed",',
].join('\n');

const actions = extractAppActions(sample);

assert(actions.length === 3, 'parser should extract valid app actions while ignoring malformed actions', JSON.stringify(actions));
assert(actions[0].type === 'application-stage-update' && actions[0].company === 'Product.AI', 'parser should handle indented actions', JSON.stringify(actions[0]));
assert(actions[1].type === 'scan-decision' && actions[1].decision === 'passed', 'parser should handle bullet-prefixed actions', JSON.stringify(actions[1]));
assert(actions[2].type === 'application-submitted' && /\{not json\}/.test(actions[2].notes), 'parser should respect braces inside JSON strings', JSON.stringify(actions[2]));
assert(scanDecisionIsHidden({ decision: 'screen_scheduled' }), 'scan visibility should hide screen-scheduled roles');
assert(scanDecisionIsHidden({ decision: 'interviewing' }), 'scan visibility should hide interviewing roles');
assert(scanDecisionIsHidden({ decision: 'accepted' }), 'scan visibility should hide accepted roles');

function emptyCard(score) {
  return { score, fields: { Status: '', Notes: '', 'Next action': '' } };
}

function applicationScoreDisplay(score) {
  return hasUiScore(score) ? `${score}/100` : 'Not scored';
}

function userPassedCardDisplay(decisionScore, roleScore = null) {
  const score = hasUiScore(decisionScore) ? Number(decisionScore) : roleScore;
  return hasUiScore(score) ? `${score}/100` : 'Score withheld';
}

for (const unscored of [null, undefined, '', '  ']) {
  const fit = fitLabel(emptyCard(unscored));
  assert(fit.label !== 'Low fit', `unscored ${JSON.stringify(unscored)} must not show Low fit`, JSON.stringify(fit));
  assert(fit.label === 'Needs score', `unscored ${JSON.stringify(unscored)} should stay Needs score`, JSON.stringify(fit));
  const appDisplay = applicationScoreDisplay(unscored);
  assert(appDisplay !== '0/100', `unscored application ${JSON.stringify(unscored)} must not show 0/100`, appDisplay);
  const scanDisplay = userPassedCardDisplay(unscored, null);
  assert(scanDisplay !== '0/100', `passed unscored card ${JSON.stringify(unscored)} must not show 0/100`, scanDisplay);
}

const zeroFit = fitLabel(emptyCard(0));
assert(zeroFit.label === 'Low fit', 'a real score of 0 should still be Low fit', JSON.stringify(zeroFit));
assert(applicationScoreDisplay(0) === '0/100', 'a real score of 0 should still display 0/100');
assert(userPassedCardDisplay(0, null) === '0/100', 'a real passed score of 0 should still display 0/100');

console.log('app-action parser regression passed');
