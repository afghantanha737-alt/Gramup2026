'use strict';

// Referral activation is owned by ReferralRelationship v3: bot start, wallet
// connection, and first Free Miner claim. This helper only preserves the
// anti-fraud payout gate for legacy callers.
const { utcDateKey: utcDayKey } = require('./utcDateKey');

function evaluateReferralEligibility(user, _completions = [], now = new Date()) {
  const riskBlocked = Boolean(user?.referralRiskBlocked) || Number(user?.referralRiskScore || 0) >= 50;
  return {
    eligible: !riskBlocked,
    status: riskBlocked ? 'blocked' : 'eligible',
    reasons: riskBlocked ? ['RISK_BLOCKED'] : [],
    approvedTaskCount: 0,
    activeDayCount: 0,
    activeDays: [],
    ageDays: user?.createdAt ? Math.max(0, Math.floor((now.getTime() - new Date(user.createdAt).getTime()) / 86400000)) : 0,
    waitDaysRemaining: 0,
    eligibleAt: riskBlocked ? null : now
  };
}

function referralWithdrawalRestriction(user) {
  if (user?.referralRiskBlocked || Number(user?.referralRiskScore || 0) >= 50) {
    return 'این حساب تا پایان بررسی ضدتقلب اجازه تبدیل یا برداشت ندارد.';
  }
  return null;
}

module.exports = {
  DAY_MS: 24 * 60 * 60 * 1000,
  utcDayKey,
  evaluateReferralEligibility,
  referralWithdrawalRestriction
};
