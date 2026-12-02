'use strict';

const DEPOSIT_MISMATCH_REJECTION_ATTEMPTS = 3;
const LEGACY_JETTON_DEPOSIT_DISABLED_NOTE = 'legacy_jetton_deposit_disabled';

function legacyJettonPendingDepositFilter(userId) {
  return { user: userId, status: 'pending', assetType: { $in: [null, ''] } };
}

function isAutoRejectedLegacyGramDeposit(deposit) {
  return deposit?.status === 'rejected'
    && deposit.assetType === 'native_gram'
    && String(deposit.token || '').toUpperCase() === 'GRAM'
    && deposit.verificationNote === LEGACY_JETTON_DEPOSIT_DISABLED_NOTE;
}

function isAutoRejectedSignedUsdtDeposit(deposit) {
  return deposit?.status === 'rejected'
    && deposit.assetType === 'jetton_usdt'
    && String(deposit.token || '').toUpperCase() === 'USDT'
    && Number(deposit.verificationMismatchCount) >= DEPOSIT_MISMATCH_REJECTION_ATTEMPTS
    && Boolean(deposit.submittedBoc || deposit.submittedTxHash);
}

function attemptVersionFilter(expectedVerificationAttemptId) {
  return expectedVerificationAttemptId
    ? expectedVerificationAttemptId
    : { $in: ['', null] };
}

async function persistSubmittedDepositProof({
  DepositModel,
  depositId,
  userId,
  submittedBoc = '',
  submittedHash = '',
  expectedLastVerificationAttemptAt = null,
  expectedVerificationAttemptId = '',
  verificationAttemptId,
  attemptAt = new Date()
}) {
  const boc = typeof submittedBoc === 'string' ? submittedBoc.trim() : '';
  const hash = typeof submittedHash === 'string' ? submittedHash.trim() : '';
  return DepositModel.findOneAndUpdate(
    {
      _id: depositId,
      user: userId,
      status: { $in: ['pending', 'verifying'] },
      txHashNormalized: { $exists: false },
      lastVerificationAttemptAt: expectedLastVerificationAttemptAt || null,
      verificationAttemptId: attemptVersionFilter(expectedVerificationAttemptId)
    },
    {
      $set: {
        ...(hash ? { submittedTxHash: hash } : {}),
        ...(boc ? { submittedBoc: boc } : {}),
        status: 'verifying',
        lastVerificationAttemptAt: attemptAt,
        verificationAttemptId
      }
    },
    { new: true }
  );
}

async function claimDepositVerificationAttempt({
  DepositModel,
  depositId,
  userId,
  expectedLastVerificationAttemptAt = null,
  expectedVerificationAttemptId = '',
  verificationAttemptId,
  attemptAt = new Date()
}) {
  return DepositModel.findOneAndUpdate(
    {
      _id: depositId,
      user: userId,
      status: { $in: ['pending', 'verifying'] },
      txHashNormalized: { $exists: false },
      lastVerificationAttemptAt: expectedLastVerificationAttemptAt || null,
      verificationAttemptId: attemptVersionFilter(expectedVerificationAttemptId)
    },
    { $set: { lastVerificationAttemptAt: attemptAt, verificationAttemptId } },
    { new: true }
  );
}

module.exports = {
  DEPOSIT_MISMATCH_REJECTION_ATTEMPTS,
  LEGACY_JETTON_DEPOSIT_DISABLED_NOTE,
  claimDepositVerificationAttempt,
  isAutoRejectedLegacyGramDeposit,
  legacyJettonPendingDepositFilter,
  isAutoRejectedSignedUsdtDeposit,
  persistSubmittedDepositProof
};
