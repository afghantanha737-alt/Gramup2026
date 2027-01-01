'use strict';

const assert = require('assert');
const { utcDateKey } = require('../utils/utcDateKey');
const { utcDayKey: referralUtcDayKey } = require('../utils/referralEligibility');

const date = '2026-03-10T23:59:59.999Z';
assert.strictEqual(utcDateKey(date), '2026-03-10');
assert.strictEqual(referralUtcDayKey(date), '2026-03-10');
assert.strictEqual(utcDateKey('not-a-date'), null);
assert.strictEqual(referralUtcDayKey('not-a-date'), null);

console.log('PASS utcDateKey: ISO UTC semantics and legacy invalid sentinels preserved');
