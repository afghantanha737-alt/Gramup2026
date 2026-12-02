'use strict';

const assert = require('node:assert/strict');

function query(value) {
  return {
    select() { return this; },
    session() { return this; },
    then(resolve, reject) { return Promise.resolve(typeof value === 'function' ? value() : value).then(resolve, reject); }
  };
}

const paths = {
  User: require.resolve('../models/User'), Settings: require.resolve('../models/Settings'),
  Relationship: require.resolve('../models/ReferralRelationship'), PointsLedger: require.resolve('../models/PointsLedger'),
  Notification: require.resolve('../utils/notificationDelivery'), Mongo: require.resolve('../utils/mongoTransaction'),
  Ledger: require.resolve('../utils/ledger'), Messages: require.resolve('../utils/botMessages')
};
const referrer = { _id: 'referrer', telegramId: '200', referredBy: null, isBanned: false, accountReviewStatus: 'normal', referralRiskScore: 0, referralRiskBlocked: false, points: 0, language: 'en', referralMessageConsent: 'granted' };
const cutoff = new Date('2026-12-01T15:36:06+04:30');
const invitee = { _id: 'invitee', telegramId: '100', createdAt: new Date(cutoff.getTime() + 1000), referredBy: null, referralInitialRewardEligible: false, isBanned: false, accountReviewStatus: 'normal', referralRiskScore: 0, referralRiskBlocked: false, points: 0, firstName: 'New User' };
const legacyInvitee = { ...invitee, _id: 'legacy', createdAt: new Date(cutoff.getTime() - 1000) };
const users = new Map([[referrer._id, referrer], [invitee._id, invitee], [legacyInvitee._id, legacyInvitee]]);
const ledgerRows = [];
const userModel = {
  findById(id) { return query(users.get(String(id)) || null); },
  findOneAndUpdate(filter, update) {
    const user = users.get(String(filter._id));
    if (!user || (filter.referredBy === null && user.referredBy !== null)) return query(null);
    Object.assign(user, update.$set || {}); return query({ ...user });
  },
  async findByIdAndUpdate(id, update) { const user = users.get(String(id)); if (!user) return null; Object.assign(user, update.$set || {}); user.points += Number(update.$inc?.points || 0); return { ...user }; },
  async updateOne(filter, update) { const user = users.get(String(filter._id)); if (user) Object.assign(user, update.$set || {}); return { acknowledged: true }; }
};
const relationshipModel = { findOneAndUpdate(filter, update) { return query({ referrerId: filter.referrerId, referredUserId: filter.referredUserId, status: update.$set.status, initialRewardStatus: update.$setOnInsert.initialRewardStatus }); } };
const mocks = {
  User: userModel,
  Settings: { findOne: () => query({ referralLevelRates: [10, 5, 3, 2] }) },
  Relationship: relationshipModel,
  PointsLedger: { findOne: () => query(null) },
  Notification: { sendNotificationOnce: async () => ({ status: 'sent' }) },
  Mongo: { withMongoTransaction: async work => work({ id: 'tx' }) },
  Ledger: { recordLedgerRequired: async payload => { ledgerRows.push(payload); return { created: true, entry: payload }; } },
  Messages: { botText: () => 'test' }
};
for (const [name, model] of Object.entries(mocks)) require.cache[paths[name]] = { id: paths[name], filename: paths[name], loaded: true, exports: model };

const { linkReferral } = require('../utils/referralSystem');
(async () => {
  const legacy = await linkReferral({ referredUserId: legacyInvitee._id, referrerId: referrer._id });
  assert.equal(legacy.linked, false);
  assert.equal(legacy.reason, 'legacy_exempt');
  assert.equal(referrer.points, 0);
  assert.equal(ledgerRows.length, 0);

  const result = await linkReferral({ referredUserId: invitee._id, referrerId: referrer._id });
  assert.equal(result.created, true);
  assert.equal(result.initialPaid, false);
  assert.equal(result.welcomePaid, false);
  assert.equal(referrer.points, 0, 'linking never pays the retired initial reward');
  assert.equal(ledgerRows.length, 0, 'linking creates no initial/welcome ledger row');
  assert.equal(invitee.referralPolicyVersion, 4);
  console.log('PASS — legacy invitees are exempt and new links receive no initial/welcome reward; stage rewards are handled only by the three-step contract');
})().catch(error => { console.error(error); process.exitCode = 1; });
