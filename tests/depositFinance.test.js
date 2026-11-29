'use strict';

const assert = require('node:assert/strict');
const { creditVerifiedDeposit } = require('../utils/depositFinance');
const { DEPOSIT_MISMATCH_REJECTION_ATTEMPTS, isAutoRejectedSignedUsdtDeposit } = require('../utils/depositProof');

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
  const user = { _id: record.user, usdtBalance: 0 };
  let ledgerCalls = 0;
  let adminLogCalls = 0;
  let userUpdateCalls = 0;
  const DepositModel = {
    async findOneAndUpdate(filter, update) {
      assert.equal(filter._id, record._id);
      assert.equal(filter.txHashNormalized.$exists, false);
      const [activeBranch, rejectedBranch] = filter.$or;
      assert.deepEqual(activeBranch.status.$in, ['pending', 'verifying']);
      assert.equal(rejectedBranch.status, 'rejected');
      assert.equal(rejectedBranch.assetType, 'jetton_usdt');
      assert.equal(rejectedBranch.token, 'USDT');
      const hasProof = Boolean(record.submittedBoc || record.submittedTxHash);
      const autoRejected = record.status === 'rejected'
        && record.assetType === 'jetton_usdt'
        && record.token === 'USDT'
        && record.verificationMismatchCount >= DEPOSIT_MISMATCH_REJECTION_ATTEMPTS
        && hasProof;
      if (record.txHashNormalized || (!['pending', 'verifying'].includes(record.status) && !autoRejected)) return null;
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
      user.usdtBalance += update.$inc.usdtBalance;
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
  const accepted = makeRecord();
  assert.equal(isAutoRejectedSignedUsdtDeposit(accepted), true);
  assert.equal(isAutoRejectedSignedUsdtDeposit(makeRecord({ verificationMismatchCount: 2 })), false);
  assert.equal(isAutoRejectedSignedUsdtDeposit(makeRecord({ submittedBoc: '', submittedTxHash: '' })), false);
  assert.equal(isAutoRejectedSignedUsdtDeposit(makeRecord({ token: 'GRAM' })), false);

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

  console.log('PASS — auto-rejected signed USDT is re-credited only after a verified atomic one-time claim');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
