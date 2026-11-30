'use strict';

const crypto = require('crypto');
const Deposit = require('../models/Deposit');
const { normalizeTonAddress, normalizeTonTxHash } = require('./tonNativeDepositVerify');
const { USDT_MASTER_ADDRESS, findUsdtTransfer, messageHashFromBoc } = require('./tonUsdt');
const { usdtMinimumToBaseUnits } = require('./tonAmountThresholds');
const { creditVerifiedDeposit } = require('./depositFinance');
const { DEPOSIT_MISMATCH_REJECTION_ATTEMPTS } = require('./depositProof');

const DEPOSIT_RECONCILE_BATCH_SIZE = 20;
const DEPOSIT_RECONCILE_RETRY_MS = 30 * 1000;

function createDepositReconciler({
  DepositModel = Deposit,
  verifyTransfer = findUsdtTransfer,
  creditDeposit = creditVerifiedDeposit,
  logger = console,
  batchSize = DEPOSIT_RECONCILE_BATCH_SIZE,
  retryDelayMs = DEPOSIT_RECONCILE_RETRY_MS
} = {}) {
  return async function reconcileSignedDeposits(now = new Date()) {
    const attemptTime = now instanceof Date ? now : new Date(now);
    const retryCutoff = new Date(attemptTime.getTime() - retryDelayMs);
    const dueFilter = {
      assetType: 'jetton_usdt',
      token: 'USDT',
      status: { $in: ['pending', 'verifying'] },
      $and: [
        { $or: [
          { submittedBoc: { $type: 'string', $ne: '' } },
          { submittedTxHash: { $type: 'string', $ne: '' } }
        ] },
        { $or: [
          { lastVerificationAttemptAt: { $exists: false } },
          { lastVerificationAttemptAt: null },
          { lastVerificationAttemptAt: { $lte: retryCutoff } }
        ] }
      ]
    };
    const candidates = await DepositModel.find(dueFilter)
      .sort({ lastVerificationAttemptAt: 1, createdAt: 1 })
      .limit(batchSize)
      .lean();
    const report = { scanned: candidates.length, claimed: 0, confirmed: 0, alreadyConfirmed: 0, pending: 0, mismatches: 0, providerErrors: 0, skipped: 0 };

    for (const record of candidates) {
      const verificationAttemptId = crypto.randomUUID();
      // Claim before a provider call. Rechecking both due time and active status
      // prevents a slow earlier worker or user request from duplicating work.
      const claim = await DepositModel.updateOne({
        _id: record._id,
        assetType: 'jetton_usdt',
        token: 'USDT',
        status: { $in: ['pending', 'verifying'] },
        $and: [
          { $or: [
            { submittedBoc: { $type: 'string', $ne: '' } },
            { submittedTxHash: { $type: 'string', $ne: '' } }
          ] },
          { $or: [
            { lastVerificationAttemptAt: { $exists: false } },
            { lastVerificationAttemptAt: null },
            { lastVerificationAttemptAt: { $lte: retryCutoff } }
          ] }
        ],
        verificationAttemptId: record.verificationAttemptId
          ? record.verificationAttemptId
          : { $in: ['', null] }
      }, { $set: { status: 'verifying', lastVerificationAttemptAt: attemptTime, verificationAttemptId } });
      const claimed = Number(claim?.modifiedCount ?? claim?.nModified ?? claim?.matchedCount ?? 0) > 0;
      if (!claimed) {
        report.skipped += 1;
        continue;
      }
      report.claimed += 1;

      const bocHash = messageHashFromBoc(record.submittedBoc);
      const txHash = bocHash || normalizeTonTxHash(record.submittedTxHash) || '';
      const markUnverified = async (code, status) => {
        const definitiveMismatch = status === 'mismatch';
        const mismatchCount = definitiveMismatch ? (Number(record.verificationMismatchCount) || 0) + 1 : 0;
        await DepositModel.updateOne(
          { _id: record._id, status: 'verifying', txHashNormalized: { $exists: false }, verificationAttemptId },
          { $set: {
            status: definitiveMismatch && mismatchCount >= DEPOSIT_MISMATCH_REJECTION_ATTEMPTS ? 'rejected' : 'verifying',
            verificationNote: code || 'TON_TRANSACTION_NOT_INDEXED',
            lastVerificationAttemptAt: attemptTime,
            verificationMismatchCount: mismatchCount
          } }
        );
        if (status === 'pending') report.pending += 1;
        else report.mismatches += 1;
      };

      try {
        // The BOC contributes only a lookup hash. findUsdtTransfer still must
        // establish the exact mainnet Jetton event, master, source, amount,
        // destination, invoice Reference, and recipient-side finality.
        const verification = await verifyTransfer({
          txHash,
          ownerAddress: record.depositAddressSnapshot,
          destinationAddress: record.depositAddressSnapshot,
          sourceAddress: record.walletAddressSnapshot,
          amountRaw: record.requestedAmountRaw,
          reference: record.reference
        });
        if (verification?.status !== 'verified') {
          await markUnverified(verification?.code, verification?.status === 'mismatch' ? 'mismatch' : 'pending');
          continue;
        }

        const actualRaw = BigInt(String(verification.amountRaw));
        const requestedRaw = record.requestedAmountRaw ? BigInt(String(record.requestedAmountRaw)) : null;
        const minimumRaw = usdtMinimumToBaseUnits(record.minimumDepositSnapshot);
        const expectedSource = normalizeTonAddress(record.walletAddressSnapshot);
        const actualSource = normalizeTonAddress(verification.sourceAddress);
        const actualMaster = normalizeTonAddress(verification.jettonMaster);
        const canonicalHash = normalizeTonTxHash(verification.txHash);
        if (!expectedSource || !actualSource || actualSource !== expectedSource) {
          await markUnverified('DEPOSIT_SOURCE_WALLET_MISMATCH', 'mismatch');
          continue;
        }
        if (actualMaster !== normalizeTonAddress(USDT_MASTER_ADDRESS)) {
          await markUnverified('USDT_JETTON_MASTER_MISMATCH', 'mismatch');
          continue;
        }
        if (!canonicalHash || actualRaw <= 0n || !Number.isFinite(Number(verification.amount)) || Number(verification.amount) <= 0) {
          await markUnverified('INVALID_VERIFIED_USDT_TRANSFER', 'mismatch');
          continue;
        }
        if (minimumRaw == null) {
          await markUnverified('INVALID_DEPOSIT_SETTINGS', 'mismatch');
          continue;
        }
        if (requestedRaw != null && actualRaw !== requestedRaw) {
          await markUnverified('DEPOSIT_AMOUNT_MISMATCH', 'mismatch');
          continue;
        }
        if (actualRaw < minimumRaw) {
          await markUnverified('DEPOSIT_BELOW_MINIMUM', 'mismatch');
          continue;
        }

        const outcome = await creditDeposit({
          depositId: record._id,
          verification: { ...verification, txHash: canonicalHash },
          submittedHash: txHash,
          expectedVerificationAttemptId: verificationAttemptId,
          actor: 'system: USDT deposit reconciler',
          note: 'auto_verified_usdt_on_chain_reconciler'
        });
        if (outcome?.alreadyConfirmed) report.alreadyConfirmed += 1;
        else report.confirmed += 1;
      } catch (error) {
        report.providerErrors += 1;
        await DepositModel.updateOne(
          { _id: record._id, status: 'verifying', txHashNormalized: { $exists: false }, verificationAttemptId },
          { $set: { verificationNote: error?.code || error?.message || 'TON_PROVIDER_UNAVAILABLE', lastVerificationAttemptAt: attemptTime, verificationMismatchCount: 0 } }
        );
        logger.warn?.('Signed USDT deposit reconciliation deferred:', String(record._id), error?.message || error);
      }
    }
    return report;
  };
}

const reconcileSignedDeposits = createDepositReconciler();

module.exports = {
  DEPOSIT_RECONCILE_BATCH_SIZE,
  DEPOSIT_RECONCILE_RETRY_MS,
  DEPOSIT_MISMATCH_REJECTION_ATTEMPTS,
  createDepositReconciler,
  reconcileSignedDeposits
};
