'use strict';
const assert = require('assert');

const now = Date.now();
const activeDay1 = new Date(now - 2 * 86400000).toISOString().slice(0, 10);
const activeDay2 = new Date(now - 86400000).toISOString().slice(0, 10);
const referrerId = 'referrer-1';
const invitedUsers = [
  { _id: 'invitee-banned', referredBy: referrerId, createdAt: new Date(now - 10 * 86400000), updatedAt: new Date(now - 1000), isBanned: true, referralRiskScore: 0, referralRiskBlocked: false, referralEligibilityStatus: 'eligible', referralInitialRewardEligible: false },
  { _id: 'invitee-active', referredBy: referrerId, createdAt: new Date(now - 10 * 86400000), updatedAt: new Date(now - 1000), isBanned: false, referralRiskScore: 0, referralRiskBlocked: false, referralEligibilityStatus: 'pending', referralInitialRewardEligible: false }
];
const referrer = { _id: referrerId, updatedAt: new Date(now - 1000), invitedCount: 0, activeInvitedCount: 0, activeReferralIds: [] };
const bulkWrites = [];

const User = {
  find(filter) {
    const rows = Array.isArray(filter?.$or) ? [referrer] : invitedUsers;
    return { select() { return { lean: async () => rows }; } };
  },
  async bulkWrite(operations) { bulkWrites.push(operations); }
};
const TaskCompletion = {
  async aggregate() {
    return invitedUsers.map(user => ({ _id: user._id, count: 4, days: [activeDay1, activeDay2] }));
  }
};
for (const [request, exports] of [
  ['../models/User', User],
  ['../models/TaskCompletion', TaskCompletion]
]) {
  const resolved = require.resolve(request);
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
}

(async () => {
  const runReferralSweep = require('../utils/referralSweep');
  await runReferralSweep();

  const inviteeOps = bulkWrites[0] || [];
  const bannedUpdate = inviteeOps.find(operation => operation.updateOne.filter._id === 'invitee-banned');
  assert.ok(bannedUpdate, 'banned invitee eligibility is refreshed by the sweep');
  assert.strictEqual(bannedUpdate.updateOne.update.$set.referralEligibilityStatus, 'blocked');
  assert.ok(bannedUpdate.updateOne.update.$set.referralEligibilityReasons.includes('USER_BANNED'));

  const referrerOps = bulkWrites[1] || [];
  const referrerUpdate = referrerOps.find(operation => operation.updateOne.filter._id === referrerId);
  assert.ok(referrerUpdate, 'referrer counters are reconciled');
  assert.strictEqual(referrerUpdate.updateOne.update.$set.invitedCount, 2, 'total signups remain visible in the all-invited count');
  assert.strictEqual(referrerUpdate.updateOne.update.$set.activeInvitedCount, 1, 'banned invitees do not count as active referrals');
  assert.deepStrictEqual(referrerUpdate.updateOne.update.$set.activeReferralIds, ['invitee-active']);
  console.log('PASS — referral sweep blocks banned invitees and excludes them from active referral rewards');
})().catch(error => { console.error(error); process.exitCode = 1; });
