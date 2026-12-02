'use strict';

const assert = require('node:assert/strict');
const { creditVerifiedDeposit } = require('../utils/depositFinance');
const { DEPOSIT_MISMATCH_REJECTION_ATTEMPTS, isAutoRejectedLegacyGramDeposit, isAutoRejectedSignedUsdtDeposit } = require('../utils/depositProof');

function makeRecord(overrides = {}) {
  return {
    _id: 'deposit-rejected-test',
    user: 'user-test',
    token: 'USDT',
    assetType: 'jetton_usdt',
    status: 'rejected',
    verificationMismatchCount: DEPOSIT_MISMATCH_REJECTION_ATTEMPTS,
    submittedBoc: 'signed-boc-test',
    submittedTxHash: '',
    verificationAttemptId: 'current-attempt',
    txHashNormalized: undefined,
    ...overrides
  };
}

function mockDependencies(record) {
  const balanceField = String(record.token || '').toUpperCase() === 'GRAM' ? 'gramBalance' : 'usdtBalance';
  const user = { _id: record.user, [balanceField]: 0 };
  let ledgerCalls = 0;
  let adminLogCalls = 0;
  let userUpdateCalls = 0;
  const DepositModel = {
    async findOneAndUpdate(filter, update) {
      assert.equal(filter._id, record._id);
      assert.equal(filter.txHashNormalized.$exists, false);
      const [activeBranch, rejectedBranch, legacyGramBranch] = filter.$or;
      assert.deepEqual(activeBranch.status.$in, ['pending', 'verifying']);
      assert.equal(rejectedBranch.status, 'rejected');
      assert.equal(rejectedBranch.assetType, 'jetton_usdt');
      assert.equal(rejectedBranch.token, 'USDT');
      assert.equal(legacyGramBranch.status, 'rejected');
      assert.equal(legacyGramBranch.assetType, 'native_gram');
      assert.equal(legacyGramBranch.token, 'GRAM');
      assert.equal(legacyGramBranch.verificationNote, 'legacy_jetton_deposit_disabled');
      const hasProof = Boolean(record.submittedBoc || record.submittedTxHash);
      const autoRejectedUsdt = record.status === 'rejected'
        && record.assetType === 'jetton_usdt'
        && record.token === 'USDT'
        && record.verificationMismatchCount >= DEPOSIT_MISMATCH_REJECTION_ATTEMPTS
        && hasProof;
      const autoRejectedLegacyGram = record.status === 'rejected'
        && record.assetType === 'native_gram'
        && record.token === 'GRAM'
        && record.verificationNote === 'legacy_jetton_deposit_disabled';
      if (record.txHashNormalized || (!['pending', 'verifying'].includes(record.status) && !autoRejectedUsdt && !autoRejectedLegacyGram)) return null;
      if (filter.verificationAttemptId && record.verificationAttemptId !== filter.verificationAttemptId) return null;
      Object.assign(record, update.$set);
      return { ...record };
    },
    findById() {
      return { session: async () => ({ ...record }) };
    }
  };
  const UserModel = {
    async findByIdAndUpdate(_id, update) {
      userUpdateCalls += 1;
      user[balanceField] += update.$inc[balanceField];
      return { ...user };
    }
  };
  return {
    user,
    counts: () => ({ ledgerCalls, adminLogCalls, userUpdateCalls }),
    DepositModel,
    UserModel,
    transactionRunner: callback => callback({ id: 'test-session' }),
    recordLedger: async () => { ledgerCalls += 1; return { created: true }; },
    recordAdminLog: async () => { adminLogCalls += 1; }
  };
}

async function run() {
  for (const invalidAmount of [0, -0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
    const invalidDeps = mockDependencies(makeRecord());
    await assert.rejects(
      creditVerifiedDeposit({
        depositId: 'deposit-invalid-amount',
        verification: { status: 'verified', txHash: 'f'.repeat(64), amount: invalidAmount },
        ...invalidDeps
      }),
      error => error.code === 'INVALID_VERIFIED_DEPOSIT'
    );
    assert.deepEqual(invalidDeps.counts(), { ledgerCalls: 0, adminLogCalls: 0, userUpdateCalls: 0 },
      'non-positive or non-finite verified amounts must not reach accounting writes');
  }

  const unsupportedTokenRecord = makeRecord({ token: 'BTC', status: 'pending' });
  const unsupportedTokenDeps = mockDependencies(unsupportedTokenRecord);
  await assert.rejects(
    creditVerifiedDeposit({
      depositId: unsupportedTokenRecord._id,
      verification: { status: 'verified', txHash: 'f'.repeat(64), amount: 1 },
      ...unsupportedTokenDeps
    }),
    error => error.code === 'UNSUPPORTED_DEPOSIT_TOKEN'
  );
  assert.deepEqual(unsupportedTokenDeps.counts(), { ledgerCalls: 0, adminLogCalls: 0, userUpdateCalls: 0 },
    'unsupported assets must not reach balance, ledger, or audit writes');

  const accepted = makeRecord();
  assert.equal(isAutoRejectedSignedUsdtDeposit(accepted), true);
  assert.equal(isAutoRejectedSignedUsdtDeposit(makeRecord({ verificationMismatchCount: 2 })), false);
  assert.equal(isAutoRejectedSignedUsdtDeposit(makeRecord({ submittedBoc: '', submittedTxHash: '' })), false);
  assert.equal(isAutoRejectedSignedUsdtDeposit(makeRecord({ token: 'GRAM' })), false);

  const legacyGramRecord = makeRecord({
    _id: 'deposit-legacy-gram-test',
    user: 'user-gram-test',
    token: 'GRAM',
    assetType: 'native_gram',
    status: 'rejected',
    verificationMismatchCount: 0,
    submittedBoc: '',
    submittedTxHash: '',
    verificationNote: 'legacy_jetton_deposit_disabled'
  });
  assert.equal(isAutoRejectedLegacyGramDeposit(legacyGramRecord), true);
  assert.equal(isAutoRejectedLegacyGramDeposit({ ...legacyGramRecord, verificationNote: 'below_minimum' }), false,
    'a below-minimum GRAM deposit is never eligible for legacy-cleanup recovery');
  assert.equal(isAutoRejectedLegacyGramDeposit({ ...legacyGramRecord, assetType: 'jetton_usdt' }), false,
    'a Jetton USDT deposit is never eligible for legacy-GRAM recovery');

  const gramDependencies = mockDependencies(legacyGramRecord);
  const gramRecovery = await creditVerifiedDeposit({
    depositId: legacyGramRecord._id,
    verification: { status: 'verified', txHash: 'e'.repeat(64), amountRaw: '800000000', amount: 0.8, sourceAddress: 'EQ-source' },
    actor: 'admin:test',
    ...gramDependencies
  });
  assert.equal(gramRecovery.alreadyConfirmed, false);
  assert.equal(legacyGramRecord.status, 'confirmed');
  assert.equal(gramDependencies.user.gramBalance, 0.8);
  assert.deepEqual(gramDependencies.counts(), { ledgerCalls: 1, adminLogCalls: 1, userUpdateCalls: 1 });

  const dependencies = mockDependencies(accepted);
  const input = {
    depositId: accepted._id,
    verification: { status: 'verified', txHash: 'a'.repeat(64), amountRaw: '1250000', amount: 1.25, sourceAddress: 'EQ-source' },
    submittedHash: 'b'.repeat(64),
    actor: 'admin:test',
    expectedVerificationAttemptId: 'current-attempt',
    ...dependencies
  };
  const results = await Promise.all([creditVerifiedDeposit(input), creditVerifiedDeposit(input)]);
  assert.equal(results.filter(result => !result.alreadyConfirmed).length, 1, 'one verified approval wins the conditional claim');
  assert.equal(results.filter(result => result.alreadyConfirmed).length, 1, 'the concurrent replay observes the already-confirmed record');
  assert.equal(accepted.status, 'confirmed');
  assert.equal(dependencies.user.usdtBalance, 1.25);
  assert.deepEqual(dependencies.counts(), { ledgerCalls: 1, adminLogCalls: 1, userUpdateCalls: 1 });

  const newerAttemptRecord = makeRecord({ status: 'verifying', verificationMismatchCount: 0, verificationAttemptId: 'newer-attempt' });
  const staleDependencies = mockDependencies(newerAttemptRecord);
  await assert.rejects(
    creditVerifiedDeposit({
      depositId: newerAttemptRecord._id,
      verification: { status: 'verified', txHash: 'd'.repeat(64), amountRaw: '1250000', amount: 1.25 },
      expectedVerificationAttemptId: 'stale-attempt',
      ...staleDependencies
    }),
    error => error.code === 'DEPOSIT_ALREADY_PROCESSED'
  );
  assert.deepEqual(staleDependencies.counts(), { ledgerCalls: 0, adminLogCalls: 0, userUpdateCalls: 0 }, 'a superseded worker token cannot credit or write accounting records');

  for (const invalid of [
    makeRecord({ verificationMismatchCount: 2 }),
    makeRecord({ submittedBoc: '', submittedTxHash: '' }),
    makeRecord({ token: 'GRAM' })
  ]) {
    const deniedDeps = mockDependencies(invalid);
    await assert.rejects(
      creditVerifiedDeposit({
        depositId: invalid._id,
        verification: { status: 'verified', txHash: 'c'.repeat(64), amountRaw: '1250000', amount: 1.25 },
        ...deniedDeps
      }),
      error => error.code === 'DEPOSIT_ALREADY_PROCESSED'
    );
    assert.deepEqual(deniedDeps.counts(), { ledgerCalls: 0, adminLogCalls: 0, userUpdateCalls: 0 }, 'ineligible rejected records cannot reach balance, ledger, or audit writes');
  }

  console.log('PASS — only eligible auto-rejected USDT and legacy-cleanup GRAM are recoverable after strict atomic verification');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
