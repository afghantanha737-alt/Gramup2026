'use strict';

const assert = require('node:assert/strict');
const { Address, beginCell } = require('@ton/core');
const { createDepositReconciler, DEPOSIT_MISMATCH_REJECTION_ATTEMPTS } = require('../utils/depositReconciler');
const { USDT_MASTER_ADDRESS, messageHashFromBoc } = require('../utils/tonUsdt');
const { normalizeTonAddress } = require('../utils/tonNativeDepositVerify');

const source = Address.parseRaw(`0:${'2'.repeat(64)}`).toString({ urlSafe: true, bounceable: true });
const destination = Address.parseRaw(`0:${'3'.repeat(64)}`).toString({ urlSafe: true, bounceable: true });
const signedCell = beginCell().storeUint(0xabcdef, 24).endCell();
const signedBoc = signedCell.toBoc().toString('base64');
const signedMessageHash = signedCell.hash().toString('hex');
const canonicalTxHash = 'a'.repeat(64);
const initialTime = new Date('2026-11-29T01:00:00.000Z');

function deposit(overrides = {}) {
  return {
    _id: 'deposit-1',
    status: 'verifying',
    token: 'USDT',
    assetType: 'jetton_usdt',
    reference: 'GRAMUP:USDT:TEST-REFERENCE',
    depositAddressSnapshot: destination,
    walletAddressSnapshot: source,
    minimumDepositSnapshot: 0.1,
    requestedAmountRaw: '1250000',
    submittedBoc: signedBoc,
    submittedTxHash: '',
    lastVerificationAttemptAt: null,
    verificationAttemptId: '',
    verificationMismatchCount: 0,
    ...overrides
  };
}

function fakeModel(records) {
  function isDue(record, filter) {
    if (String(record._id) !== String(filter._id)) return false;
    if (!['pending', 'verifying'].includes(record.status)) return false;
    if (record.assetType !== 'jetton_usdt' || record.token !== 'USDT') return false;
    if (!record.submittedBoc && !record.submittedTxHash) return false;
    const dueGroup = filter.$and?.find(group => group.$or?.some(item => item.lastVerificationAttemptAt?.$lte));
    const cutoff = dueGroup?.$or?.find(item => item.lastVerificationAttemptAt?.$lte)?.lastVerificationAttemptAt.$lte;
    return !record.lastVerificationAttemptAt || !cutoff || new Date(record.lastVerificationAttemptAt) <= new Date(cutoff);
  }
  return {
    find(filter) {
      const rows = records.filter(record => record.assetType === filter.assetType
        && record.token === filter.token
        && ['pending', 'verifying'].includes(record.status)
        && Boolean(record.submittedBoc || record.submittedTxHash)
        && (!record.lastVerificationAttemptAt || new Date(record.lastVerificationAttemptAt) <= new Date(filter.$and[1].$or.find(item => item.lastVerificationAttemptAt?.$lte).lastVerificationAttemptAt.$lte)));
      return {
        sort() { return this; },
        limit(value) { this.max = value; return this; },
        lean: async function () { return rows.slice(0, this.max); }
      };
    },
    async updateOne(filter, update) {
      const record = records.find(item => isDue(item, filter));
      if (!record) return { modifiedCount: 0 };
      const expectedVersion = filter.verificationAttemptId;
      if (expectedVersion && typeof expectedVersion === 'object') {
        const matches = (expectedVersion.$in || []).some(value => value == null
          ? record.verificationAttemptId == null || record.verificationAttemptId === ''
          : record.verificationAttemptId === value);
        if (!matches) return { modifiedCount: 0 };
      } else if (expectedVersion !== undefined && record.verificationAttemptId !== expectedVersion) {
        return { modifiedCount: 0 };
      }
      if (filter.lastVerificationAttemptAt
        && new Date(record.lastVerificationAttemptAt).getTime() !== new Date(filter.lastVerificationAttemptAt).getTime()) {
        return { modifiedCount: 0 };
      }
      Object.assign(record, update.$set || {});
      return { modifiedCount: 1 };
    }
  };
}

function validVerification(overrides = {}) {
  return {
    status: 'verified',
    txHash: canonicalTxHash,
    amountRaw: '1250000',
    amount: 1.25,
    sourceAddress: normalizeTonAddress(source),
    destinationAddress: normalizeTonAddress(destination),
    jettonMaster: normalizeTonAddress(USDT_MASTER_ADDRESS),
    confirmedAt: initialTime,
    ...overrides
  };
}

async function run() {
  const bocOnlyRecord = deposit();
  const calls = [];
  const credits = [];
  const reconciler = createDepositReconciler({
    DepositModel: fakeModel([bocOnlyRecord]),
    verifyTransfer: async query => { calls.push(query); return validVerification(); },
    creditDeposit: async input => { credits.push(input); return { alreadyConfirmed: false }; },
    logger: { warn() {} }
  });
  const result = await reconciler(initialTime);
  assert.equal(messageHashFromBoc(signedBoc), signedMessageHash);
  assert.equal(calls[0].txHash, signedMessageHash, 'BOC-only deposit uses its root message hash for direct lookup');
  assert.equal(result.confirmed, 1, 'fully verified BOC-only deposit is credited');
  assert.equal(credits.length, 1);
  assert.equal(credits[0].verification.txHash, canonicalTxHash);
  assert.equal(credits[0].actor, 'system: USDT deposit reconciler');

  const zeroMinimumRecord = deposit({ _id: 'deposit-zero-minimum', minimumDepositSnapshot: 0 });
  const zeroMinimumCredits = [];
  const zeroMinimumWorker = createDepositReconciler({
    DepositModel: fakeModel([zeroMinimumRecord]),
    verifyTransfer: async () => validVerification(),
    creditDeposit: async input => { zeroMinimumCredits.push(input); return { alreadyConfirmed: false }; },
    logger: { warn() {} }
  });
  const zeroMinimumResult = await zeroMinimumWorker(initialTime);
  assert.equal(zeroMinimumResult.confirmed, 1, 'a positive signed transfer is accepted when the saved minimum is zero');
  assert.equal(zeroMinimumCredits.length, 1);

  const zeroValueRecord = deposit({ _id: 'deposit-zero-transfer', minimumDepositSnapshot: 0 });
  const zeroValueWorker = createDepositReconciler({
    DepositModel: fakeModel([zeroValueRecord]),
    verifyTransfer: async () => validVerification({ amountRaw: '0', amount: 0 }),
    creditDeposit: async () => { throw new Error('zero transfer must never be credited'); },
    logger: { warn() {} }
  });
  const zeroValueResult = await zeroValueWorker(initialTime);
  assert.equal(zeroValueResult.mismatches, 1, 'a zero-value transfer remains invalid when the minimum is zero');
  assert.equal(zeroValueRecord.verificationNote, 'INVALID_VERIFIED_USDT_TRANSFER');

  const transientRecord = deposit({ _id: 'deposit-transient' });
  const retryCredits = [];
  let providerCalls = 0;
  const retryWorker = createDepositReconciler({
    DepositModel: fakeModel([transientRecord]),
    verifyTransfer: async () => {
      providerCalls += 1;
      if (providerCalls === 1) throw new Error('TON_PROVIDER_UNAVAILABLE');
      return validVerification();
    },
    creditDeposit: async input => { retryCredits.push(input); return { alreadyConfirmed: false }; },
    logger: { warn() {} }
  });
  const firstAttempt = await retryWorker(initialTime);
  assert.equal(firstAttempt.providerErrors, 1, 'temporary provider errors are recorded but do not cancel the deposit');
  assert.equal(transientRecord.status, 'verifying');
  assert.equal(transientRecord.verificationNote, 'TON_PROVIDER_UNAVAILABLE');
  assert.equal(retryCredits.length, 0, 'provider error never credits funds');
  const secondAttempt = await retryWorker(new Date(initialTime.getTime() + 31_000));
  assert.equal(secondAttempt.confirmed, 1, 'signed verification retries after the retry delay');
  assert.equal(retryCredits.length, 1);

  const mismatchRecord = deposit({ _id: 'deposit-mismatch' });
  const mismatchCredits = [];
  const mismatchWorker = createDepositReconciler({
    DepositModel: fakeModel([mismatchRecord]),
    verifyTransfer: async () => validVerification({ sourceAddress: normalizeTonAddress(destination) }),
    creditDeposit: async input => { mismatchCredits.push(input); return { alreadyConfirmed: false }; },
    logger: { warn() {} }
  });
  const mismatchResult = await mismatchWorker(initialTime);
  assert.equal(mismatchResult.mismatches, 1);
  assert.equal(mismatchRecord.verificationNote, 'DEPOSIT_SOURCE_WALLET_MISMATCH');
  assert.equal(mismatchRecord.status, 'verifying', 'a single mismatch remains retryable while indexers may disagree');
  assert.equal(mismatchRecord.verificationMismatchCount, 1);
  assert.equal(mismatchCredits.length, 0, 'source mismatch cannot credit a balance');
  await mismatchWorker(new Date(initialTime.getTime() + 31_000));
  assert.equal(mismatchRecord.status, 'verifying', 'two consecutive mismatches still allow one more verification');
  await mismatchWorker(new Date(initialTime.getTime() + 62_000));
  assert.equal(DEPOSIT_MISMATCH_REJECTION_ATTEMPTS, 3);
  assert.equal(mismatchRecord.status, 'rejected', 'three repeated definitive mismatches release the active deposit slot');
  assert.equal(mismatchCredits.length, 0, 'terminal mismatch never calls the credit helper');

  const uncertainAfterMismatch = deposit({ _id: 'deposit-uncertain', verificationMismatchCount: 2 });
  const uncertaintyWorker = createDepositReconciler({
    DepositModel: fakeModel([uncertainAfterMismatch]),
    verifyTransfer: async () => ({ status: 'pending', code: 'TON_TRANSACTION_NOT_INDEXED' }),
    creditDeposit: async () => { throw new Error('unexpected credit'); },
    logger: { warn() {} }
  });
  await uncertaintyWorker(initialTime);
  assert.equal(uncertainAfterMismatch.verificationMismatchCount, 0, 'a pending/unindexed result resets the consecutive mismatch streak');
  assert.equal(uncertainAfterMismatch.status, 'verifying');

  const concurrentRecord = deposit({ _id: 'deposit-concurrent' });
  let releaseVerification;
  let verificationStarted;
  const started = new Promise(resolve => { verificationStarted = resolve; });
  const concurrentCredits = [];
  const concurrentWorker = createDepositReconciler({
    DepositModel: fakeModel([concurrentRecord]),
    verifyTransfer: async () => {
      verificationStarted();
      return new Promise(resolve => { releaseVerification = resolve; });
    },
    creditDeposit: async input => { concurrentCredits.push(input); return { alreadyConfirmed: false }; },
    logger: { warn() {} }
  });
  const firstConcurrentRun = concurrentWorker(initialTime);
  await started;
  const competingRun = await concurrentWorker(initialTime);
  assert.equal(competingRun.scanned, 0, 'the claim timestamp prevents an overlapping run from selecting the same fresh record');
  releaseVerification(validVerification());
  const firstConcurrentResult = await firstConcurrentRun;
  assert.equal(firstConcurrentResult.confirmed, 1);
  assert.equal(concurrentCredits.length, 1, 'only one concurrent run reaches the atomic credit helper');

  const staleWorkerRecord = deposit({ _id: 'deposit-stale-worker' });
  let resolveOldVerification;
  let oldVerificationStarted;
  const oldVerificationStartedPromise = new Promise(resolve => { oldVerificationStarted = resolve; });
  let staleProviderCalls = 0;
  const staleCredits = [];
  const staleWorker = createDepositReconciler({
    DepositModel: fakeModel([staleWorkerRecord]),
    verifyTransfer: async () => {
      staleProviderCalls += 1;
      if (staleProviderCalls === 1) {
        oldVerificationStarted();
        return new Promise(resolve => { resolveOldVerification = resolve; });
      }
      return { status: 'mismatch', code: 'DEPOSIT_SOURCE_WALLET_MISMATCH' };
    },
    creditDeposit: async input => {
      if (staleWorkerRecord.verificationAttemptId !== input.expectedVerificationAttemptId) {
        throw new Error('DEPOSIT_ALREADY_PROCESSED');
      }
      staleCredits.push(input);
      return { alreadyConfirmed: false };
    },
    logger: { warn() {} }
  });
  const oldWorkerRun = staleWorker(initialTime);
  await oldVerificationStartedPromise;
  const newerWorkerRun = await staleWorker(new Date(initialTime.getTime() + 31_000));
  assert.equal(newerWorkerRun.mismatches, 1, 'a delayed job can be superseded after its retry lease expires');
  const winningAttemptId = staleWorkerRecord.verificationAttemptId;
  assert.ok(winningAttemptId, 'the newer worker owns a unique claim token');
  resolveOldVerification(validVerification());
  const oldWorkerResult = await oldWorkerRun;
  assert.equal(oldWorkerResult.providerErrors, 1, 'the old credit attempt fails closed after losing its token');
  assert.equal(staleCredits.length, 0, 'a stale fully verified response cannot credit the balance');
  assert.equal(staleWorkerRecord.verificationAttemptId, winningAttemptId, 'stale completion cannot replace the newer token');
  assert.equal(staleWorkerRecord.verificationNote, 'DEPOSIT_SOURCE_WALLET_MISMATCH', 'stale result cannot overwrite the newer outcome');

  const recentRecord = deposit({ _id: 'deposit-recent', lastVerificationAttemptAt: new Date(initialTime.getTime() - 5_000) });
  let recentCalls = 0;
  const recentWorker = createDepositReconciler({
    DepositModel: fakeModel([recentRecord]),
    verifyTransfer: async () => { recentCalls += 1; return validVerification(); },
    creditDeposit: async () => ({ alreadyConfirmed: false }),
    logger: { warn() {} }
  });
  const recentResult = await recentWorker(initialTime);
  assert.equal(recentResult.scanned, 0, 'recently attempted deposits are throttled');
  assert.equal(recentCalls, 0);

  console.log('PASS — zero minima accept only positive reconciled transfers; BOC lookup, retry, mismatch, and concurrency protections remain intact');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
