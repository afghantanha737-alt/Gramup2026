'use strict';

// Referral policy v4: only relationships linked after this deployment receive
// the three fixed, one-time 10 UP stage rewards. Missing/older versions are
// intentionally treated as legacy and fail closed.
const REFERRAL_POLICY_VERSION = 4;
const REFERRAL_POLICY_EFFECTIVE_AT = new Date(process.env.REFERRAL_POLICY_EFFECTIVE_AT || '2026-12-01T15:36:06+04:30');

function isNewReferralParticipant(value) {
  const createdAt = value?.createdAt ? new Date(value.createdAt) : null;
  return Number(value?.referralPolicyVersion) === REFERRAL_POLICY_VERSION
    && createdAt && !Number.isNaN(createdAt.getTime())
    && createdAt >= REFERRAL_POLICY_EFFECTIVE_AT;
}

module.exports = { REFERRAL_POLICY_VERSION, REFERRAL_POLICY_EFFECTIVE_AT, isNewReferralParticipant };
