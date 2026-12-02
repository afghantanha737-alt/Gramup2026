'use strict';

const assert = require('assert');
const { utcDateKey } = require('../utils/utcDateKey');
const { utcDayKey: referralUtcDayKey } = require('../utils/referralEligibility');
const { utcDayKey: teamBoostUtcDayKey } = require('../utils/teamBoost');

const date = '2026-03-10T23:59:59.999Z';
assert.strictEqual(utcDateKey(date), '2026-03-10');
assert.strictEqual(referralUtcDayKey(date), '2026-03-10');
assert.strictEqual(teamBoostUtcDayKey(date), '2026-03-10');
assert.strictEqual(utcDateKey('not-a-date'), null);
assert.strictEqual(referralUtcDayKey('not-a-date'), null);
assert.strictEqual(teamBoostUtcDayKey('not-a-date'), '');
assert.strictEqual(teamBoostUtcDayKey(), new Date().toISOString().slice(0, 10));

console.log('PASS utcDateKey: ISO UTC semantics and legacy invalid sentinels preserved');
