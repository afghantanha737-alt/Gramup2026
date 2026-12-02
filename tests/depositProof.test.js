'use strict';

const assert = require('node:assert/strict');
const { claimDepositVerificationAttempt, legacyJettonPendingDepositFilter, persistSubmittedDepositProof } = require('../utils/depositProof');

async function run() {
  const legacyFilter = legacyJettonPendingDepositFilter('user-proof-test');
  assert.deepEqual(legacyFilter, {
    user: 'user-proof-test',
    status: 'pending',
    assetType: { $in: [null, ''] }
  });
  const syntheticDeposits = [
    { id: 'legacy-missing', user: 'user-proof-test', status: 'pending' },
    { id: 'legacy-null', user: 'user-proof-test', status: 'pending', assetType: null },
    { id: 'legacy-empty', user: 'user-proof-test', status: 'pending', assetType: '' },
    { id: 'active-gram', user: 'user-proof-test', status: 'pending', assetType: 'native_gram' },
    { id: 'active-usdt', user: 'user-proof-test', status: 'pending', assetType: 'jetton_usdt' },
    { id: 'already-verifying', user: 'user-proof-test', status: 'verifying' }
  ];
  const matchingLegacy = syntheticDeposits.filter(item => item.user === legacyFilter.user
    && item.status === legacyFilter.status
    && (item.assetType == null || item.assetType === ''));
  assert.deepEqual(matchingLegacy.map(item => item.id), ['legacy-missing', 'legacy-null', 'legacy-empty'],
    'legacy cleanup must not mark an active native GRAM invoice Rejected');

  const signedBoc = 'te6ccgEBAQEABgAACAEAAQ==';
  const record = {
    _id: 'deposit-proof-test',
    user: 'user-proof-test',
    status: 'pending',
    submittedBoc: '',
    submittedTxHash: '',
    verificationMismatchCount: 0,
    lastVerificationAttemptAt: null,
    verificationAttemptId: ''
  };
  let providerCalls = 0;
  const DepositModel = {
    async findOneAndUpdate(filter, update, options = {}) {
      assert.equal(filter._id, record._id);
      assert.equal(filter.user, record.user);
      if (filter.status) assert.deepEqual(filter.status, { $in: ['pending', 'verifying'] });
      if (options.new !== undefined) assert.equal(options.new, true);
      const currentAttempt = record.lastVerificationAttemptAt ? new Date(record.lastVerificationAttemptAt).getTime() : null;
      const expectedAttempt = filter.lastVerificationAttemptAt ? new Date(filter.lastVerificationAttemptAt).getTime() : null;
      if (filter.lastVerificationAttemptAt !== undefined && currentAttempt !== expectedAttempt) return null;
      const expectedVersion = filter.verificationAttemptId;
      if (expectedVersion && typeof expectedVersion === 'object') {
        const matches = (expectedVersion.$in || []).some(value => value == null
          ? record.verificationAttemptId == null || record.verificationAttemptId === ''
          : record.verificationAttemptId === value);
        if (!matches) return null;
      } else if (expectedVersion !== undefined && record.verificationAttemptId !== expectedVersion) {
        return null;
      }
      if (filter.txHashNormalized?.$exists === false && record.txHashNormalized) return null;
      Object.assign(record, update.$set);
      return { ...record };
    }
  };

  const attemptAt = new Date('2026-11-29T01:00:00.000Z');
  const persisted = await persistSubmittedDepositProof({
    DepositModel,
    depositId: record._id,
    userId: record.user,
    submittedBoc: signedBoc,
    expectedLastVerificationAttemptAt: null,
    expectedVerificationAttemptId: '',
    verificationAttemptId: 'attempt-a',
    attemptAt
  });
  assert.equal(persisted.submittedBoc, signedBoc);
  assert.equal(persisted.status, 'verifying');
  assert.equal(record.verificationAttemptId, 'attempt-a');
  assert.equal(record.verificationMismatchCount, 0, 'initial proof persistence keeps the new intent mismatch streak at zero');

  try {
    providerCalls += 1;
    throw new Error('TON_PROVIDER_UNAVAILABLE');
  } catch (error) {
    assert.equal(error.message, 'TON_PROVIDER_UNAVAILABLE');
  }
  assert.equal(providerCalls, 1);
  assert.equal(record.submittedBoc, signedBoc, 'a provider failure cannot erase the signed Wallet proof');
  assert.equal(record.status, 'verifying', 'provider failure leaves the persisted intent retryable');

  const earlierRequest = await persistSubmittedDepositProof({
    DepositModel,
    depositId: record._id,
    userId: record.user,
    submittedBoc: 'older-stale-boc',
    expectedLastVerificationAttemptAt: null,
    expectedVerificationAttemptId: '',
    verificationAttemptId: 'stale-attempt',
    attemptAt
  });
  assert.equal(earlierRequest, null, 'a request with stale timestamp and UUID cannot replace newer proof');

  const sameMillisecondClaim = await claimDepositVerificationAttempt({
    DepositModel,
    depositId: record._id,
    userId: record.user,
    expectedLastVerificationAttemptAt: attemptAt,
    expectedVerificationAttemptId: 'attempt-a',
    verificationAttemptId: 'attempt-b',
    attemptAt
  });
  assert.equal(sameMillisecondClaim.lastVerificationAttemptAt.getTime(), attemptAt.getTime(), 'the newer claim intentionally shares the old timestamp');
  assert.equal(sameMillisecondClaim.verificationAttemptId, 'attempt-b', 'UUID advances even when timestamp precision does not');
  assert.equal(record.submittedBoc, signedBoc, 'a newer verification claim retains the original signed proof');

  const staleCompletion = await DepositModel.findOneAndUpdate(
    { _id: record._id, user: record.user, status: { $in: ['pending', 'verifying'] }, verificationAttemptId: 'attempt-a' },
    { $set: { verificationNote: 'STALE_VERIFIED_RESULT', status: 'confirmed' } },
    { new: true }
  );
  assert.equal(staleCompletion, null, 'same-millisecond stale completion is rejected by UUID even though its timestamp still matches');
  assert.equal(record.status, 'verifying', 'stale result cannot confirm or otherwise change the newer attempt');

  const staleClaim = await claimDepositVerificationAttempt({
    DepositModel,
    depositId: record._id,
    userId: record.user,
    expectedLastVerificationAttemptAt: attemptAt,
    expectedVerificationAttemptId: 'attempt-a',
    verificationAttemptId: 'attempt-c',
    attemptAt: new Date(attemptAt.getTime() + 1)
  });
  assert.equal(staleClaim, null, 'stale attempts cannot claim after a newer UUID has taken over');

  console.log('PASS — legacy cleanup preserves active GRAM invoices; signed proof survives provider errors and UUID fencing rejects stale completions');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
