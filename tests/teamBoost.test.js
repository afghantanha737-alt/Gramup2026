'use strict';
const assert = require('assert');
const fs = require('fs');
const { utcDayKey, featureConfig, eligibleRelationship, accruedForInstance, addDays, DEFAULTS } = require('../utils/teamBoost');

const rollout = new Date('2026-01-01T00:00:00.000Z');
const config = featureConfig({ teamBoostEnabled: true, teamBoostRolloutActivatedAt: rollout });
assert.deepStrictEqual(config, { enabled: true, rolloutActivatedAt: rollout, dailyRate: 30, durationDays: 10, referralsPerInstance: 10 });
assert.strictEqual(DEFAULTS.dailyRate, 30);
assert.strictEqual(DEFAULTS.durationDays, 10);
assert.strictEqual(DEFAULTS.referralsPerInstance, 10);

assert.strictEqual(utcDayKey('2026-02-03T23:59:59.999Z'), '2026-02-03');
assert.strictEqual(utcDayKey('2026-02-04T00:00:00.000Z'), '2026-02-04');
assert.strictEqual(utcDayKey('not-a-date'), '');
assert.strictEqual(eligibleRelationship({ level: 1, status: 'active', createdAt: '2026-01-01T00:00:00.000Z' }, config), true);
assert.strictEqual(eligibleRelationship({ level: 1, status: 'active', createdAt: '2025-12-31T23:59:59.999Z' }, config), false);
assert.strictEqual(eligibleRelationship({ level: 2, status: 'active', createdAt: '2026-01-02T00:00:00.000Z' }, config), false);
assert.strictEqual(eligibleRelationship({ level: 1, status: 'inactive', createdAt: '2026-01-02T00:00:00.000Z' }, config), false);

const start = new Date('2026-03-01T00:00:00.000Z');
assert.strictEqual(addDays(start, 10).toISOString(), '2026-03-11T00:00:00.000Z');
const miner = { startedAt: start, expiresAt: addDays(start, 10), lastClaimedAt: start, dailyRate: 30, totalYield: 300, totalEarned: 0 };
assert.strictEqual(accruedForInstance(miner, new Date('2026-03-02T12:00:00.000Z')), 45);
assert.strictEqual(accruedForInstance(miner, new Date('2026-03-20T00:00:00.000Z')), 300);
assert.strictEqual(accruedForInstance({ ...miner, totalEarned: 299.999999 }, new Date('2026-03-20T00:00:00.000Z')), 0.000001);
const afterPartial = { ...miner, lastClaimedAt: new Date('2026-03-02T00:00:00.000Z'), totalEarned: 60 };
assert.strictEqual(accruedForInstance(afterPartial, new Date('2026-03-03T00:00:00.000Z')), 30);

const route = fs.readFileSync(require.resolve('../routes/teamBoost'), 'utf8');
const service = fs.readFileSync(require.resolve('../utils/teamBoost'), 'utf8');
assert.ok(service.includes("'connectedWallet.address'"));
assert.ok(service.includes("'connectedWallet.network': '-239'"));
assert.ok(service.includes('checklist.walletConnected'));
assert.ok(!service.includes("require('../models/TaskCompletion')"));
assert.ok(!service.includes('activeDaysCount >= 3'));
assert.ok(route.includes('claimVersion: instance.claimVersion'));
assert.ok(route.includes('lastClaimedAt: instance.lastClaimedAt || null'));
assert.ok(route.includes('type: \'team_boost_claim\''));
assert.ok(!route.includes('withMongoTransaction('), 'claim must not open a nested transaction');
assert.ok(route.includes('execute: async transactionSession =>'));
console.log('teamBoost.test.js passed');
