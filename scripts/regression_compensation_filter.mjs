#!/usr/bin/env node

import assert from 'assert/strict';
import {
  buildCompensationFilter,
  compensationDecision,
  compensationFloorForLocation,
  compensationRangeFromText,
  parseMoneyAmount,
} from './compensation_filter.mjs';

assert.equal(parseMoneyAmount('$165,000'), 165000);
assert.equal(parseMoneyAmount('$180K'), 180000);
assert.equal(parseMoneyAmount('1.2M'), 1200000);

assert.deepEqual(
  compensationRangeFromText('Base Salary Range: $155,000 - $185,000 annually'),
  { min: 155000, max: 185000, text: 'Base Salary Range: $155,000 - $185,000 annually' },
);
assert.deepEqual(
  compensationRangeFromText('Pay band is $140k to $165k/yr'),
  { min: 140000, max: 165000, text: 'Pay band is $140k to $165k/yr' },
);
assert.equal(compensationRangeFromText('Competitive salary and equity'), null);

const cfg = {
  floor: 150000,
  target: 175000,
  location_overrides: [
    { terms: ['san francisco', 'new york', 'nyc'], floor: 185000, target: 210000 },
  ],
};

assert.equal(compensationFloorForLocation('Remote - US', cfg), 150000);
assert.equal(compensationFloorForLocation('Hybrid - New York, NY', cfg), 185000);

const rejected = compensationDecision({ compensation: '$120,000 - $145,000', location: 'Remote' }, cfg);
assert.equal(rejected.passes, false);
assert.equal(rejected.floor, 150000);

const warning = compensationDecision({ compensation: '$155,000 - $168,000', location: 'Remote' }, cfg);
assert.equal(warning.passes, true);
assert.match(warning.warning || '', /below target 175000/);

const nycReject = compensationDecision({ compensation: '$160,000 - $180,000', location: 'San Francisco, CA' }, cfg);
assert.equal(nycReject.passes, false);
assert.equal(nycReject.floor, 185000);

const filter = buildCompensationFilter(cfg);
assert.equal(filter({ salary: '$180k - $200k', location: 'Remote' }).passes, true);
assert.equal(filter({ salary: '', location: 'Remote' }).passes, true, 'unlisted comp must pass without false rejection');

console.log('compensation filter regression passed');
