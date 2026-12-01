'use strict';
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
require('../utils/asyncHandler').wrapRouter(router);
const { requireUnifiedAuth } = require('../utils/unifiedAuth');
const { sensitiveRateLimit } = require('../utils/apiSecurity');
const { recordLedgerRequired } = require('../utils/ledger');
const Settings = require('../models/Settings');
const User = require('../models/User');
const Withdrawal = require('../models/Withdrawal');
const PointsLedger = require('../models/PointsLedger');
const Deposit = require('../models/Deposit');
const UsdtSwapIntent = require('../models/UsdtSwapIntent');
const VipPlan = require('../models/VipPlan');
const VipSubscription = require('../models/VipSubscription');
const Task = require('../models/Task');
const TaskCompletion = require('../models/TaskCompletion');
const { vipActivationTaskDefinition } = require('../utils/vipActivationTasks');
const { idempotencyTransactionId, executeIdempotently } = require('../utils/idempotency');
const {
  EXCHANGE_ASSETS,
  normalizeExchangeAsset,
  parseExchangeAmount,
  floorExchangeAmount,
  exchangeAmountFromUp,
  exchangeAmountToUp,
  upToGramRate,
  exchangeUpToGram,
  exchangeGramToUp,
  exchangeRateSnapshot
} = require('../utils/exchangeAmounts');
const { utcDayKey, wasUtcYesterday } = require('../utils/utcDay');
const { claimDailyCheckin } = require('../utils/dailyAutoCheckin');
const { refreshQualification } = require('../utils/teamBoost');
const { completeReferralStep, notifyReferralStep } = require('../utils/referralSteps');
const {
  DAY_MS,
  calculateTotalRewardCents,
  dailyRewardCents,
  pointsFromCents,
  calculateDaysRemaining,
  calculateDaysCompleted
} = require('../utils/vipRewards');
const { LEGACY_VIP_POLICY_VERSION, NEW_VIP_POLICY_VERSION, VIP0_POLICY_VERSION, newVipPolicyForPlan, dailyPointsCentsFromBps } = require('../utils/vipPolicy');
const { getVipMiningDailyRatePoints } = require('../utils/vipMining');
const { getVipDisplayName } = require('../utils/vipDisplayNames');
const { reserveForSubscription, pointsFromCents: reservePointsFromCents } = require('../utils/vipReserve');
const {
  normalizeTonAddress,
  toTonConnectAddress,
  normalizeTonTxHash,
  amountToNanoGram,
  verifyNativeGramTransfer,
  findIncomingNativeGramTransferByReference,
  createDepositReference
} = require('../utils/tonNativeDepositVerify');
const {
  USDT_BASE_UNIT,
  UP_PER_USDT,
  usdtToBaseUnits,
  baseUnitsToUsdt,
  usdtToUp,
  getUsdtJettonWallet,
  getUsdtBalance,
  buildUsdtTransferBody,
  findUsdtTransfer,
  createUsdtReference,
  messageHashFromBoc
} = require('../utils/tonUsdt');
const { usdtMinimumToBaseUnits, gramMinimumToNanoGram } = require('../utils/tonAmountThresholds');
const { claimDepositVerificationAttempt, persistSubmittedDepositProof } = require('../utils/depositProof');
const { comment } = require('@ton/ton');
const { getLiveRates } = require('./stonFi');

// احراز هویت تلگرام + بررسی عضویت فعلی در کانال‌های اجباری (روی هر درخواست محافظت‌شده)
const { withMembership } = require('../utils/membership');
const auth = withMembership(requireUnifiedAuth(process.env.BOT_TOKEN));

function vipError(code, message, statusCode = 400, extra = {}) {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  Object.assign(error, extra);
  return error;
}

function publicVipPlan(plan) {
  const policyVersion = String(plan.policyVersion || LEGACY_VIP_POLICY_VERSION);
  const isFreeVip0 = Number(plan.planNumber) === 0 && policyVersion === VIP0_POLICY_VERSION;
  const durationDays = Math.max(1, Number(plan.durationDays) || 1);
  const configuredDailyRate = isFreeVip0 ? Math.max(0, Number(plan.dailyMiningRatePoints) || 0) : 0;
  const freeDailyCents = isFreeVip0 ? Math.round(configuredDailyRate * 100) : 0;
  const freeTotalRewardCents = isFreeVip0 ? freeDailyCents * durationDays : null;
  const policy = policyVersion === NEW_VIP_POLICY_VERSION
    ? newVipPolicyForPlan(plan.planNumber)
    : null;
  const totalRewardCents = isFreeVip0 ? freeTotalRewardCents : policy
    ? dailyPointsCentsFromBps(plan.pricePoints, policy.rewardDailyBps) * policy.durationDays
    : calculateTotalRewardCents(plan.pricePoints, plan.monthlyRewardPercent, plan.durationDays);
  const dailyPrincipalCents = policy ? dailyPointsCentsFromBps(plan.pricePoints, policy.principalDailyBps) : 0;
  const dailyRewardCents = policy ? dailyPointsCentsFromBps(plan.pricePoints, policy.rewardDailyBps) : 0;
  const totalRewardPoints = totalRewardCents == null ? 0 : pointsFromCents(totalRewardCents);
  const miningDailyRate = isFreeVip0
    ? pointsFromCents(freeDailyCents)
    : policy
    ? pointsFromCents(dailyPrincipalCents + dailyRewardCents)
    : Number((totalRewardPoints / Math.max(1, Number(plan.durationDays) || 1)).toFixed(6));
  return {
    planNumber: plan.planNumber,
    displayName: getVipDisplayName(plan.planNumber),
    pricePoints: plan.pricePoints,
    monthlyRewardPercent: plan.monthlyRewardPercent,
    durationDays: isFreeVip0 ? durationDays : policy?.durationDays || plan.durationDays,
    totalRewardPoints,
    dailyRewardAveragePoints: (isFreeVip0 ? durationDays : policy?.durationDays || plan.durationDays) > 0 ? Number((totalRewardPoints / (isFreeVip0 ? durationDays : policy?.durationDays || plan.durationDays)).toFixed(2)) : 0,
    principalDailyPercent: policy ? policy.principalDailyBps / 100 : null,
    rewardDailyPercent: policy ? policy.rewardDailyBps / 100 : null,
    dailyPrincipalPoints: dailyPrincipalCents == null ? 0 : pointsFromCents(dailyPrincipalCents),
    dailyRewardPoints: dailyRewardCents == null ? 0 : pointsFromCents(dailyRewardCents),
    totalPrincipalPoints: policy ? pointsFromCents(dailyPrincipalCents * policy.durationDays) : 0,
    dailyTotalPayoutPoints: policy ? pointsFromCents(dailyPrincipalCents + dailyRewardCents) : isFreeVip0 ? miningDailyRate : null,
    miningDailyRate,
    dailyMiningRatePoints: isFreeVip0 ? miningDailyRate : null,
    totalReceivedPoints: policy ? pointsFromCents((dailyPrincipalCents + dailyRewardCents) * policy.durationDays) : isFreeVip0 ? totalRewardPoints : null,
    policyVersion: policyVersion,
    productGroup: plan.productGroup || 'legacy',
    enabled: Boolean(plan.enabled),
    comingSoon: Boolean(plan.comingSoon),
    status: plan.comingSoon ? 'coming_soon' : plan.enabled ? 'active' : 'inactive'
  };
}

function asValidDate(value) {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function publicVipSubscription(subscription, now = new Date()) {
  const startAt = asValidDate(subscription.startAt);
  const endAt = asValidDate(subscription.endAt);
  const purchasedAt = asValidDate(subscription.createdAt) || startAt;
  const lastPrincipalPaidAt = asValidDate(subscription.lastPrincipalPaidAt);
  const principalReturnedAt = asValidDate(subscription.principalReturnedAt);
  const active = Boolean(subscription.status === 'active' && startAt && endAt && now >= startAt && now < endAt);
  const displayStatus = subscription.status === 'active' && endAt && now >= endAt ? 'completed' : subscription.status;
  const claimIndex = Number(subscription.claimsCompleted || 0);
  const canClaim = false;
  const todayRewardCents = active && claimIndex < subscription.durationDays
    ? dailyRewardCents(subscription.totalRewardCents, subscription.durationDays, claimIndex)
    : 0;
  const isNewPolicy = String(subscription.policyVersion || LEGACY_VIP_POLICY_VERSION) === NEW_VIP_POLICY_VERSION;
  const todayPrincipalCents = isNewPolicy && active && claimIndex < subscription.durationDays
    ? dailyPointsCentsFromBps(subscription.pricePoints, subscription.principalDailyBps)
    : 0;
  const todayTotalCents = (todayRewardCents || 0) + (todayPrincipalCents || 0);
  return {
    id: String(subscription._id),
    planNumber: subscription.planNumber,
    displayName: getVipDisplayName(subscription.planNumber),
    pricePoints: subscription.pricePoints,
    monthlyRewardPercent: subscription.monthlyRewardPercent,
    durationDays: subscription.durationDays,
    totalRewardPoints: subscription.totalRewardPoints,
    dailyRewardAveragePoints: subscription.dailyRewardAveragePoints,
    miningDailyRate: getVipMiningDailyRatePoints(subscription),
    startAt: startAt?.toISOString() || null,
    endAt: endAt?.toISOString() || null,
    purchasedAt: purchasedAt?.toISOString() || null,
    daysCompleted: active ? calculateDaysCompleted(startAt, subscription.durationDays, now) : subscription.durationDays,
    daysRemaining: active ? calculateDaysRemaining(endAt, now) : 0,
    claimsCompleted: claimIndex,
    totalClaims: subscription.durationDays,
    claimedRewardPoints: subscription.claimedRewardPoints,
    miningPaidPoints: Number((Math.max(0, Number(subscription.vipMiningPaidMicros) || 0) / 1000000).toFixed(6)),
    policyVersion: subscription.policyVersion || LEGACY_VIP_POLICY_VERSION,
    productGroup: subscription.productGroup || 'legacy',
    principalPaidDays: Number(subscription.principalPaidDays) || 0,
    principalPaidPoints: Number(subscription.principalPaidPoints) || 0,
    lastPrincipalPaidAt: lastPrincipalPaidAt?.toISOString() || null,
    nextRewardPoints: todayRewardCents == null ? 0 : pointsFromCents(todayRewardCents),
    nextPrincipalPoints: todayPrincipalCents == null ? 0 : reservePointsFromCents(todayPrincipalCents),
    nextTotalPayoutPoints: todayTotalCents > 0 ? reservePointsFromCents(todayTotalCents) : 0,
    reserveLiabilityPoints: reservePointsFromCents(Number(subscription.reserveLiabilityCents || 0)),
    reservePaidPoints: reservePointsFromCents(Number(subscription.reservePaidCents || 0)),
    nextClaimAt: null,
    canClaim,
    status: displayStatus,
    principalReturnedAt: principalReturnedAt?.toISOString() || null
  };
}

function sendVipError(res, error) {
  if (!error.statusCode) throw error;
  return res.status(error.statusCode).json({
    success: false,
    message: error.message,
    code: error.code,
    ...(error.retryAt ? { retryAt: new Date(error.retryAt).toISOString() } : {})
  });
}

/**
 * نکته مهم زمان‌بندی:
 * افغانستان UTC+4:30 است. یعنی ساعت 00:00 UTC دقیقاً برابر است با
 * ساعت 04:30 صبح به وقت کابل. پس به‌جای محاسبه‌ی پیچیده‌ی timezone،
 * کافی است "روز" را بر مبنای نیمه‌شب UTC حساب کنیم — این خودش دقیقاً
 * همان ریست ساعت 4:30 صبح افغانستان است.
 */
function nextResetTimestamp() {
  const currentDayKey = utcDayKey(new Date());
  return (currentDayKey + 1) * 86400000; // شروع روز UTC بعدی، به میلی‌ثانیه
}

function truncateAddress(address) {
  const s = String(address || '');
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-6)}`;
}

function publicConnectedWallet(user) {
  const wallet = user?.connectedWallet || {};
  return {
    connected: Boolean(wallet.address),
    address: wallet.address || '',
    canonicalAddress: wallet.canonicalAddress || '',
    network: wallet.network || '',
    walletApp: wallet.walletApp || '',
    connectedAt: wallet.connectedAt || null,
    lastSeenAt: wallet.lastSeenAt || null,
    proofVerifiedAt: wallet.proofVerifiedAt || null
  };
}

function hasRecentWalletProof(user) {
  const wallet = user?.connectedWallet || {};
  const proofAt = wallet.proofVerifiedAt ? new Date(wallet.proofVerifiedAt).getTime() : 0;
  return Boolean(wallet.address && wallet.network === '-239' && wallet.proofPublicKey && proofAt && proofAt <= Date.now());
}

const ASSET_CONFIG = Object.freeze({
  GRAM: { token: 'GRAM', currency: 'gram', assetType: 'native_gram', balanceField: 'gramBalance', minWithdrawal: 0.1 },
  USDT: { token: 'USDT', currency: 'usdt', assetType: 'jetton_usdt', balanceField: 'usdtBalance', minWithdrawal: 1 }
});
function configuredWithdrawalMinimum(settings, asset) {
  const key = asset.token === 'GRAM' ? 'minimumWithdrawalGram' : 'minimumWithdrawalUsdt';
  const value = settings?.[key];
  const raw = asset.token === 'GRAM' ? gramMinimumToNanoGram(value) : usdtMinimumToBaseUnits(value);
  return raw === null ? asset.minWithdrawal : Number(value);
}
function assetConfig(value, fallback = 'USDT') {
  return ASSET_CONFIG[String(value || fallback).trim().toUpperCase()] || null;
}
function publicBalances(user) {
  return { GRAM: Number(user.gramBalance) || 0, USDT: Number(user.usdtBalance) || 0, UP: Number(user.points) || 0 };
}

// TON Connect performs the wallet handshake in the client. This endpoint only
// records the selected address for the authenticated UsdtUp account.
router.get('/wallet/connection', auth, async (req, res) => {
  res.json({ success: true, wallet: publicConnectedWallet(req.dbUser) });
});

// Restore a previously server-verified proof binding when TonConnect restores
// the same local wallet session without replaying the original ton_proof item.
router.post('/wallet/connection/restore', auth, async (req, res) => {
  const wallet = req.dbUser.connectedWallet || {};
  const requestedAddress = normalizeTonAddress(req.body?.address || '');
  const storedAddress = normalizeTonAddress(wallet.canonicalAddress || wallet.address || '');
  const proofAt = wallet.proofVerifiedAt ? new Date(wallet.proofVerifiedAt).getTime() : 0;
  if (!requestedAddress || req.body?.network !== '-239' || wallet.network !== '-239' ||
      requestedAddress !== storedAddress || !wallet.proofPublicKey || !proofAt || proofAt > Date.now()) {
    return res.status(409).json({ success: false, verified: false, code: 'WALLET_PROOF_REQUIRED', message: 'این Wallet قبلاً برای حساب شما تأیید نشده است.' });
  }
  const now = new Date();
  const updated = await User.findOneAndUpdate(
    { _id: req.dbUser._id },
    { $set: {
      'connectedWallet.lastSeenAt': now,
      'connectedWallet.walletApp': String(req.body?.walletApp || wallet.walletApp || '').trim().slice(0, 80)
    } },
    { new: true }
  );
  completeReferralStep({ referredUserId: updated._id, step: 'wallet_connected' })
    .then(result => result?.relationshipId && notifyReferralStep({ relationshipId: result.relationshipId, step: 2 }))
    .catch(error => console.warn('Referral wallet step update failed:', error.message || error));
  return res.json({ success: true, verified: true, wallet: publicConnectedWallet(updated) });
});

router.get('/wallet/chain-balance', auth, async (req, res) => {
  const address = req.dbUser.connectedWallet?.canonicalAddress || req.dbUser.connectedWallet?.address || '';
  if (!address) return res.status(409).json({ success: false, code: 'WALLET_NOT_CONNECTED', message: 'ابتدا Wallet خود را وصل کنید.' });
  try {
    const balance = await getUsdtBalance(address);
    if (balance.status !== 'ok') {
      return res.status(502).json({ success: false, code: balance.code, message: 'موجودی Wallet فعلاً از شبکه دریافت نشد.' });
    }
    return res.json({ success: true, network: 'TON_MAINNET', token: 'USDT', ...balance });
  } catch (error) {
    const code = error?.message === 'TON_PROVIDER_TIMEOUT' ? 'TON_PROVIDER_TIMEOUT' : 'TON_PROVIDER_UNAVAILABLE';
    return res.status(503).json({ success: false, code, message: 'ارتباط با شبکه TON فعلاً در دسترس نیست.' });
  }
});

router.post('/wallet/connection', auth, async (req, res) => {
  const address = String(req.body?.address || '').trim();
  const canonicalAddress = normalizeTonAddress(address);
  const network = String(req.body?.network || '').trim();
  if (!canonicalAddress || network !== '-239') {
    return res.status(400).json({ success: false, code: 'INVALID_CONNECTED_WALLET', message: 'Wallet باید یک آدرس معتبر TON Mainnet باشد.' });
  }

  const current = req.dbUser.connectedWallet || {};
  const now = new Date();
  const sameWallet = normalizeTonAddress(current.canonicalAddress || current.address) === canonicalAddress;
  const connectedAt = sameWallet ? (current.connectedAt || now) : now;
  const updated = await User.findOneAndUpdate(
    { _id: req.dbUser._id },
    { $set: {
      walletAddress: address,
      'connectedWallet.address': address,
      'connectedWallet.canonicalAddress': canonicalAddress,
      'connectedWallet.network': network,
      'connectedWallet.publicKey': String(req.body?.publicKey || '').trim().slice(0, 128),
      'connectedWallet.walletApp': String(req.body?.walletApp || '').trim().slice(0, 80),
      'connectedWallet.connectedAt': connectedAt,
      'connectedWallet.lastSeenAt': now,
      ...(!sameWallet ? { 'connectedWallet.proofVerifiedAt': null, 'connectedWallet.proofPublicKey': '' } : {})
    } },
    { new: true }
  );
  completeReferralStep({ referredUserId: updated._id, step: 'wallet_connected' })
    .then(result => result?.relationshipId && notifyReferralStep({ relationshipId: result.relationshipId, step: 2 }))
    .catch(error => console.warn('Referral wallet step update failed:', error.message || error));
  refreshQualification(req.dbUser._id).catch(error => console.warn('Team Boost wallet update failed:', error.message || error));
  res.json({ success: true, wallet: publicConnectedWallet(updated) });
});

router.delete('/wallet/connection', auth, async (req, res) => {
  const updated = await User.findOneAndUpdate(
    { _id: req.dbUser._id },
    { $set: {
      walletAddress: '',
      connectedWallet: { address: '', canonicalAddress: '', network: '', publicKey: '', walletApp: '', connectedAt: null, lastSeenAt: null, proofVerifiedAt: null, proofPublicKey: '' }
    } },
    { new: true }
  );
  res.json({ success: true, wallet: publicConnectedWallet(updated) });
});

function getDepositSettingsStatus(settings) {
  const depositWalletAddressUsdt = String(settings?.depositWalletAddressUsdt || settings?.depositWalletAddress || '').trim();
  const depositWalletAddressGram = String(settings?.depositWalletAddressGram || settings?.depositWalletAddress || '').trim();
  const minimumDepositUsdt = Number(settings?.minimumDepositUsdt);
  const minimumDepositGram = Number(settings?.minimumDepositGram ?? 0.1);
  const networkReady = settings?.depositEnabled === true && settings?.depositNetwork === 'TON_MAINNET';
  const readyUsdt = Boolean(networkReady && normalizeTonAddress(depositWalletAddressUsdt) && usdtMinimumToBaseUnits(minimumDepositUsdt) !== null);
  const readyGram = Boolean(networkReady && normalizeTonAddress(depositWalletAddressGram) && gramMinimumToNanoGram(minimumDepositGram) !== null);
  const byAsset = {
    USDT: { ready: Boolean(readyUsdt), depositWalletAddress: depositWalletAddressUsdt, minimum: minimumDepositUsdt },
    GRAM: { ready: Boolean(readyGram), depositWalletAddress: depositWalletAddressGram, minimum: minimumDepositGram }
  };
  return {
    ready: Boolean(readyUsdt), readyUsdt: Boolean(readyUsdt), readyGram: Boolean(readyGram),
    depositWalletAddress: depositWalletAddressUsdt, depositWalletAddressUsdt, depositWalletAddressGram,
    minimumDepositUsdt, minimumDepositGram, byAsset,
    forAsset(token) { return byAsset[String(token || 'USDT').toUpperCase()] || byAsset.USDT; }
  };
}
function gramTransferTransaction({ senderAddress, recipientAddress, amount, reference }) {
  const amountRaw = amountToNanoGram(amount);
  if (!amountRaw) throw new Error('مقدار GRAM نامعتبر است.');
  const connectRecipient = toTonConnectAddress(recipientAddress);
  if (!connectRecipient) throw new Error('آدرس مقصد GRAM نامعتبر است.');
  const payload = comment(reference).toBoc().toString('base64');
  return {
    validUntil: Math.floor(Date.now() / 1000) + 600,
    network: '-239',
    messages: [{ address: connectRecipient, amount: amountRaw.toString(), payload }]
  };
}

async function usdtTransferTransaction({ senderAddress, recipientAddress, amountRaw, reference }) {
  const senderJettonWallet = await getUsdtJettonWallet(senderAddress);
  if (!senderJettonWallet) {
    const error = new Error('USDT Jetton wallet was not found for the connected TON wallet.');
    error.code = 'USDT_JETTON_WALLET_NOT_FOUND';
    throw error;
  }
  const connectJettonWallet = toTonConnectAddress(senderJettonWallet);
  if (!connectJettonWallet) {
    const error = new Error('USDT Jetton wallet address is invalid for TON Connect.');
    error.code = 'USDT_JETTON_WALLET_INVALID';
    throw error;
  }
  return {
    validUntil: Math.floor(Date.now() / 1000) + 600,
    network: '-239',
    messages: [{
      address: connectJettonWallet,
      amount: '50000000',
      payload: buildUsdtTransferBody({
        destination: recipientAddress,
        responseDestination: senderAddress,
        amountRaw,
        forwardPayload: comment(reference)
      })
    }]
  };
}

async function publicDepositTransaction(deposit) {
  if (deposit.assetType === 'native_gram') {
    return gramTransferTransaction({
      senderAddress: deposit.walletAddressSnapshot,
      recipientAddress: deposit.depositAddressSnapshot,
      amount: deposit.requestedAmount,
      reference: deposit.reference
    });
  }
  return usdtTransferTransaction({
    senderAddress: deposit.walletAddressSnapshot,
    recipientAddress: deposit.depositAddressSnapshot,
    amountRaw: deposit.requestedAmountRaw,
    reference: deposit.reference
  });
}

async function publicDepositTransactionOrError(deposit) {
  try {
    return await publicDepositTransaction(deposit);
  } catch (error) {
    if (deposit.assetType !== 'jetton_usdt') throw error;
    const wrapped = new Error(error?.message || 'USDT Jetton transaction could not be prepared.');
    wrapped.code = error?.code || 'USDT_TRANSACTION_PREPARATION_FAILED';
    wrapped.statusCode = 503;
    throw wrapped;
  }
}

const { notifyUser } = require('../utils/bot');
const { botText } = require('../utils/botMessages');
const { postWithdrawalRequested } = require('../utils/payoutChannel');
const { synthesizeHistory } = require('../utils/withdrawalStatus');
const { getLevel } = require('../utils/levels');
const { withMongoTransaction } = require('../utils/mongoTransaction');
const { cycleDayForStreak, dailyCheckinReward } = require('../utils/dailyCheckin');

// GET /api/points/me
router.get('/me', auth, async (req, res) => {
  const u = req.dbUser;
  const [settings, earnedAgg] = await Promise.all([
    Settings.getGlobal(),
    PointsLedger.aggregate([
      { $match: { user: u._id, currency: 'points', amount: { $gt: 0 }, type: { $nin: ['exchange_in', 'admin_adjust', 'vip_principal_return'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ])
  ]);

  const todayKey = utcDayKey(new Date());
  const canCheckIn = !u.lastCheckIn || utcDayKey(u.lastCheckIn) < todayKey;
  const streakValue = Math.max(0, Math.floor(Number(u.streak) || 0));
  const nextStreak = canCheckIn
    ? (u.lastCheckIn && utcDayKey(u.lastCheckIn) === todayKey - 1 ? streakValue + 1 : 1)
    : Math.max(1, streakValue);
  const dailyCheckinCycleDay = cycleDayForStreak(nextStreak);
  const dailyCheckinRewardAmount = dailyCheckinReward(nextStreak);
  const fixedRate = 1 / UP_PER_USDT;
  const minWithdrawUsdt = configuredWithdrawalMinimum(settings, ASSET_CONFIG.USDT);
  const minWithdrawGram = configuredWithdrawalMinimum(settings, ASSET_CONFIG.GRAM);

  // مجموع UP که کاربر تا امروز «کسب» کرده (بدون احتساب تبدیل USDT→UP و اصلاح دستی ادمین)
  const totalEarnedPoints = earnedAgg.length ? earnedAgg[0].total : 0;
  const level = getLevel(totalEarnedPoints);
  const withdrawalProgress = minWithdrawUsdt > 0
    ? Math.min(100, Math.round((u.usdtBalance / minWithdrawUsdt) * 100))
    : (Number(u.usdtBalance) > 0 ? 100 : 0);
  const withdrawalRemainingUsdt = Math.max(0, round6(minWithdrawUsdt - u.usdtBalance));

  res.json({
    success: true,
    totalEarnedPoints,
    level,
    withdrawalProgress,
    withdrawalRemainingUsdt,
    usdtUsdPrice: settings.usdtUsdPrice || 0,
    points: u.points,
    upBalance: Number(u.points) || 0,
    usdtBalance: u.usdtBalance,
    gramBalance: Number(u.gramBalance) || 0,
    balances: publicBalances(u),
    rate: fixedRate,
    gramRate: Number(settings.rate) || 0,
    rates: exchangeRateSnapshot(Number(settings.rate) || 0.0001),
    streak: u.streak,
    canCheckIn,
    dailyCheckinCycleDay,
    dailyCheckinReward: dailyCheckinRewardAmount,
    lastCheckIn: u.lastCheckIn || null,
    totalCheckins: u.totalCheckins,
    firstName: u.firstName,
    minWithdrawUsdt,
    minWithdrawGram,
    nextResetAt: nextResetTimestamp(),
    language: u.language
  });
});

// Daily Bonus Chest is retired. Historical ledger rows remain readable.
router.post('/daily-chest', auth, async (req, res) => {
  res.status(410).json({ success: false, code: 'DAILY_CHEST_DISABLED', message: 'Daily Bonus Chest is currently disabled.' });
});
// POST /api/points/checkin
router.post('/checkin', auth, sensitiveRateLimit('claim'), async (req, res) => {
  const result = await claimDailyCheckin(req.dbUser._id, { now: new Date() });
  if (result.status === 'already_claimed') {
    return res.status(400).json({ success: false, message: 'امروز قبلاً ورود روزانه ثبت شده است.', code: 'ALREADY_CHECKED_IN' });
  }
  if (result.status === 'banned') return res.status(403).json({ success: false, code: 'USER_BANNED', message: 'این حساب مسدود است.' });
  if (result.status !== 'credited') throw new Error('کاربر برای چک‌این پیدا نشد.');
  res.json({
    success: true,
    earned: result.amount,
    points: result.user.points,
    upBalance: Number(result.user.points) || 0,
    streak: result.streak,
    cycleDay: result.cycleDay,
    dailyCheckinCycleDay: result.cycleDay,
    dailyCheckinReward: result.amount,
    nextResetAt: nextResetTimestamp()
  });
});

const round6 = n => Number(Number(n).toFixed(6));

/**
 * POST /api/points/exchange — atomic swaps between UP, GRAM, and USDT.
 *
 * UP↔GRAM is valued using the fixed UP/USD price and live GRAM/USD from
 * STON.fi. GRAM↔USDT uses live STON.fi prices; UP↔USDT stays fixed.
 *
 * New body: { from: 'UP'|'GRAM'|'USDT', to: 'UP'|'GRAM'|'USDT', amount }
 * Legacy directions remain accepted for existing clients.
 */
router.post('/exchange', auth, sensitiveRateLimit('general'), async (req, res) => {
  const u = req.dbUser;
  const body = req.body || {};
  const legacyDirection = body.direction === 'points_to_usdt' ? ['UP', 'USDT']
    : body.direction === 'usdt_to_points' ? ['USDT', 'UP']
      : body.direction === 'points_to_gram' ? ['UP', 'GRAM']
        : body.direction === 'gram_to_points' ? ['GRAM', 'UP'] : null;
  const from = normalizeExchangeAsset(body.from || legacyDirection?.[0]);
  const to = normalizeExchangeAsset(body.to || legacyDirection?.[1]);
  if (!from || !to || from === to) {
    return res.status(400).json({ success: false, code: 'INVALID_DIRECTION', message: 'جهت تبدیل معتبر نیست.' });
  }
  const liveUpGramPair = (from === 'UP' && to === 'GRAM') || (from === 'GRAM' && to === 'UP');
  const liveMarketPair = (from === 'GRAM' && to === 'USDT') || (from === 'USDT' && to === 'GRAM');
  const requiresLiveStonRates = liveUpGramPair || liveMarketPair;
  let marketRates = null;
  let gramPerUp = null;
  if (requiresLiveStonRates) {
    try { marketRates = await getLiveRates(); }
    catch (error) {
      console.error('Live STON.fi market rates could not be loaded:', error.message || error);
      return res.status(503).json({ success: false, code: 'STON_RATES_UNAVAILABLE', message: 'نرخ لحظه‌ای برای تبدیل داخلی فعلاً در دسترس نیست؛ موجودی تغییر نکرد.' });
    }
    if (liveUpGramPair) gramPerUp = upToGramRate(marketRates.assets?.GRAM?.priceUsd);
  }
  if (liveUpGramPair && (!Number.isFinite(gramPerUp) || gramPerUp <= 0)) {
    return res.status(503).json({ success: false, code: 'STON_RATES_UNAVAILABLE', message: 'قیمت زنده GRAM از STON.fi معتبر نیست؛ موجودی تغییر نکرد.' });
  }
  const rawAmount = body.amount != null ? body.amount : body.points;
  if (!['number', 'string'].includes(typeof rawAmount) || String(rawAmount).trim() === '') {
    return res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: 'مقدار تبدیل نامعتبر است.' });
  }
  const requestedAmount = parseExchangeAmount(rawAmount, from);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    return res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: `مقدار ${from} نامعتبر است.` });
  }
  const upAmount = liveMarketPair ? null
    : liveUpGramPair && from === 'GRAM' ? exchangeGramToUp(requestedAmount, marketRates.assets.GRAM.priceUsd)
      : exchangeAmountToUp(requestedAmount, from, gramPerUp);
  if (!liveMarketPair && (!Number.isSafeInteger(upAmount) || upAmount <= 0)) {
    return res.status(400).json({ success: false, code: 'EXCHANGE_AMOUNT_TOO_SMALL', message: `مقدار ${from} برای تبدیل بسیار کم است.` });
  }
  const spentAmount = liveMarketPair || liveUpGramPair ? requestedAmount : exchangeAmountFromUp(upAmount, from, gramPerUp);
  const receivedAmount = liveMarketPair
    ? floorExchangeAmount(requestedAmount * (from === 'GRAM' ? marketRates.gramUsdt : marketRates.usdtGram), to)
    : liveUpGramPair
      ? from === 'UP' ? exchangeUpToGram(upAmount, marketRates.assets.GRAM.priceUsd) : upAmount
    : exchangeAmountFromUp(upAmount, to, gramPerUp);
  if (!Number.isFinite(spentAmount) || spentAmount <= 0 || !Number.isFinite(receivedAmount) || receivedAmount <= 0) {
    return res.status(400).json({ success: false, code: 'EXCHANGE_AMOUNT_TOO_SMALL', message: 'مقدار تبدیل بسیار کم است.' });
  }
  const source = EXCHANGE_ASSETS[from];
  const target = EXCHANGE_ASSETS[to];
  const operationKey = String(req.get('Idempotency-Key') || '').trim();
  const legacyScopes = {
    points_to_usdt: 'exchange_points_to_usdt',
    usdt_to_points: 'exchange_usdt_to_points',
    points_to_gram: 'exchange_points_to_gram',
    gram_to_points: 'exchange_gram_to_points'
  };
  const scope = legacyScopes[body.direction] || `exchange_${from.toLowerCase()}_to_${to.toLowerCase()}`;
  let operation;
  try {
    operation = await executeIdempotently({
      userId: u._id,
      scope,
      key: operationKey,
      body: { from, to, amount: requestedAmount },
      execute: async session => {
        const result = await User.findOneAndUpdate(
          { _id: u._id, [source.balanceField]: { $gte: spentAmount } },
          { $inc: { [source.balanceField]: -spentAmount, [target.balanceField]: receivedAmount } },
          { new: true, session }
        );
        if (!result) {
          const error = new Error(`موجودی ${from} برای این تبدیل کافی نیست.`);
          error.code = 'EXCHANGE_INSUFFICIENT_BALANCE';
          throw error;
        }
        await recordLedgerRequired({ user: u._id, type: 'exchange_out', currency: source.currency, asset: from, amount: -spentAmount, description: `تبدیل ${from} به ${to}`, balanceAfter: result[source.balanceField], sourceId: `exchange:${u._id}:${scope}:${operationKey}:out`, transactionId: idempotencyTransactionId({ userId: u._id, scope, key: operationKey, leg: 'out' }), session });
        await recordLedgerRequired({ user: u._id, type: 'exchange_in', currency: target.currency, asset: to, amount: receivedAmount, description: `تبدیل ${from} به ${to}`, balanceAfter: result[target.balanceField], sourceId: `exchange:${u._id}:${scope}:${operationKey}:in`, transactionId: idempotencyTransactionId({ userId: u._id, scope, key: operationKey, leg: 'in' }), session });
        const bodyResult = {
          success: true, from, to, direction: `${from.toLowerCase()}_to_${to.toLowerCase()}`,
          amount: spentAmount, spentAmount, receivedAmount, upAmount,
          points: result.points, upBalance: Number(result.points) || 0,
          gramBalance: Number(result.gramBalance) || 0, usdtBalance: result.usdtBalance,
          rates: liveMarketPair ? {
            source: marketRates.source,
            execution: 'internal',
            updatedAt: marketRates.updatedAt,
            gramUsdt: marketRates.gramUsdt,
            usdtGram: marketRates.usdtGram,
            assets: marketRates.assets
          } : liveUpGramPair ? {
            ...exchangeRateSnapshot(gramPerUp),
            source: marketRates.source,
            execution: 'internal',
            updatedAt: marketRates.updatedAt,
            upUsd: 1 / UP_PER_USDT,
            gramUsd: marketRates.assets.GRAM.priceUsd,
            assets: { UP: { symbol: 'UP', priceUsd: 1 / UP_PER_USDT }, GRAM: marketRates.assets.GRAM }
          } : {
            source: 'fixed UP/USDT rate',
            execution: 'internal',
            upUsd: 1 / UP_PER_USDT,
            usdtUsd: 1,
            upToUsdt: 1 / UP_PER_USDT,
            usdtToUp: UP_PER_USDT
          },
          message: `${spentAmount} ${from} به ${receivedAmount} ${to} تبدیل شد.`
        };
        bodyResult[`${to.toLowerCase()}Gained`] = receivedAmount;
        return { body: bodyResult };
      }
    });
  } catch (error) {
    if (error.code === 'EXCHANGE_INSUFFICIENT_BALANCE') return res.status(400).json({ success: false, message: error.message, code: error.code });
    if (error.code === 'TRANSACTIONS_UNAVAILABLE') {
      console.error('Exchange is unavailable because MongoDB transactions are unsupported:', error.message || error);
      return res.status(503).json({ success: false, code: 'EXCHANGE_TEMPORARILY_UNAVAILABLE', message: 'تبدیل موقتاً در دسترس نیست؛ موجودی حساب تغییر نکرد.' });
    }
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
    console.error('Atomic exchange failed; transaction was rolled back:', {
      userId: String(u._id), from, to, code: error.code || 'UNEXPECTED_ERROR', message: error.message || String(error)
    });
    return res.status(500).json({ success: false, code: 'EXCHANGE_ACCOUNTING_FAILED', message: 'تبدیل در ثبت حسابداری انجام نشد؛ موجودی تغییر نکرد. لطفاً بعداً دوباره تلاش کنید.' });
  }
  return res.status(operation.status).json(operation.body);
});

// POST /api/points/withdraw — TON withdrawal request for GRAM or USDT
router.post('/withdraw', auth, sensitiveRateLimit('withdraw'), async (req, res) => {
  const u = req.dbUser;
  const settings = await Settings.getGlobal();
  const asset = assetConfig(req.body?.asset || req.body?.token || 'USDT');
  const rawAmount = req.body?.amount ?? req.body?.usdt;
  const { address } = req.body || {};
  if (!asset || !['number', 'string'].includes(typeof rawAmount) || typeof address !== 'string') {
    return res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: 'مقدار برداشت یا آدرس نامعتبر است.' });
  }
  const amountRaw = asset.token === 'GRAM' ? amountToNanoGram(rawAmount) : usdtToBaseUnits(String(rawAmount));
  const amount = amountRaw == null ? NaN : asset.token === 'GRAM' ? Number(amountRaw) / 1e9 : baseUnitsToUsdt(amountRaw);
  const walletAddress = String(address || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, message: `مقدار ${asset.token} نامعتبر است.`, code: 'INVALID_AMOUNT' });
  }
  if (!/^[A-Za-z0-9_\-:+/=.]{6,120}$/.test(walletAddress)) {
    return res.status(400).json({ success: false, message: 'آدرس کیف پول نامعتبر است.', code: 'INVALID_ADDRESS' });
  }
  const connectedAddress = String(u.connectedWallet?.address || '').trim();
  if (!hasRecentWalletProof(u) || u.connectedWallet?.network !== '-239') {
    return res.status(403).json({ success: false, message: 'برای برداشت، یک Wallet تأییدشده در TON Mainnet وصل کنید.', code: 'WALLET_PROOF_REQUIRED' });
  }
  if (!connectedAddress || walletAddress !== connectedAddress) {
    return res.status(409).json({ success: false, message: 'آدرس برداشت باید با Wallet متصل‌شده یکسان باشد.', code: 'WALLET_ADDRESS_MISMATCH' });
  }
  const minWithdrawal = configuredWithdrawalMinimum(settings, asset);
  if (amount < minWithdrawal) {
    return res.status(400).json({
      success: false,
      message: `حداقل مقدار برداشت ${minWithdrawal} ${asset.token} است.`,
      code: 'BELOW_MIN_WITHDRAW'
    });
  }

  let operation;
  const operationKey = String(req.get('Idempotency-Key') || '').trim();
  try {
    operation = await executeIdempotently({
      userId: u._id,
      scope: 'withdraw',
      key: operationKey,
      body: { amount, asset: asset.token, address: walletAddress },
      execute: async session => {
        const nextUser = await User.findOneAndUpdate(
          { _id: u._id, [asset.balanceField]: { $gte: amount } },
          { $inc: { [asset.balanceField]: -amount }, $set: { walletAddress } },
          { new: true, session }
        );
        if (!nextUser) {
          const error = new Error(`موجودی ${asset.token} کافی نیست.`);
          error.code = 'INSUFFICIENT_BALANCE';
          throw error;
        }

        const nextWithdrawal = await new Withdrawal({
          user: u._id,
          pointsSpent: Math.round(amount * UP_PER_USDT),
          cryptoAmount: amount,
          asset: asset.token,
          address: walletAddress,
          network: 'TON',
          token: asset.token,
          statusHistory: [{ status: 'pending', at: new Date() }]
        }).save({ session });

        const ledger = await recordLedgerRequired({
          user: u._id,
          type: 'withdraw',
          currency: asset.currency,
          asset: asset.token,
          amount: -amount,
          description: `درخواست برداشت به ${truncateAddress(walletAddress)}`,
          balanceAfter: nextUser[asset.balanceField],
          sourceId: `withdrawal:${nextWithdrawal._id}`,
          transactionId: idempotencyTransactionId({ userId: u._id, scope: 'withdraw', key: operationKey, leg: 'debit' }),
          session
        });
        if (!ledger.created) throw new Error('Withdrawal ledger entry already exists; transaction aborted.');

        return { status: 201, resourceId: nextWithdrawal._id, body: {
          success: true,
          message: 'درخواست برداشت ثبت شد و به‌زودی بررسی می‌شود.',
          balance: nextUser[asset.balanceField],
          [asset.balanceField]: nextUser[asset.balanceField],
          fee: 0,
          token: asset.token,
          withdrawalId: String(nextWithdrawal._id)
        } };
      }
    });
  } catch (error) {
    if (error.code === 'INSUFFICIENT_BALANCE') return res.status(400).json({ success: false, message: error.message, code: error.code });
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code });
    throw error;
  }

  res.status(operation.status).json(operation.body);
  if (!operation.replayed) {
    notifyUser(u.telegramId, botText('withdrawalSubmitted', u.language, amount, asset.token)).catch(() => {});
    Withdrawal.findById(operation.body.withdrawalId).lean()
      .then(createdWithdrawal => {
        if (createdWithdrawal) return postWithdrawalRequested(u, createdWithdrawal);
        throw new Error('Created withdrawal record was not found for payout notification.');
      })
      .catch(error => console.error('[withdrawal] payout request notification failed:', error.message || error));
  }
});

// GET /api/points/withdrawals/:id — جزئیات و Timeline یک برداشت مشخص (فقط برای صاحب همان برداشت)
router.get('/withdrawals/:id', auth, async (req, res) => {
  const withdrawal = await Withdrawal.findOne({ _id: req.params.id, user: req.dbUser._id });
  if (!withdrawal) return res.status(404).json({ success: false, message: 'رکورد پیدا نشد.' });

  res.json({
    success: true,
    withdrawal: {
      _id: withdrawal._id,
      cryptoAmount: withdrawal.cryptoAmount,
      token: withdrawal.token,
      network: withdrawal.network,
      status: withdrawal.status,
      address: truncateAddress(withdrawal.address),
      txHash: withdrawal.txHash,
      adminNote: withdrawal.status === 'rejected' || withdrawal.status === 'cancelled' ? withdrawal.adminNote : '',
      createdAt: withdrawal.createdAt,
      paidAt: withdrawal.paidAt,
      timeline: synthesizeHistory(withdrawal)
    }
  });
});

// GET /api/points/withdrawals
router.get('/withdrawals', auth, async (req, res) => {
  const list = await Withdrawal.find({ user: req.dbUser._id }).sort({ createdAt: -1 }).limit(5);
  res.json({ success: true, withdrawals: list.map(withdrawal => ({ ...withdrawal.toObject(), timeline: synthesizeHistory(withdrawal) })) });
});

// TON USDT Jetton deposits use one project-controlled TON Mainnet wallet and a unique invoice comment.
router.get('/deposit/config', auth, async (req, res) => {
  const settings = await Settings.getGlobal();
  const config = getDepositSettingsStatus(settings);
  res.json({
    success: true,
    enabled: config.readyUsdt || config.readyGram,
    network: 'TON_MAINNET',
    token: 'USDT',
    assets: [
      { token: 'GRAM', network: 'TON_MAINNET', minimum: config.minimumDepositGram, enabled: config.readyGram, depositWalletAddress: config.readyGram ? config.depositWalletAddressGram : '' },
      { token: 'USDT', network: 'TON_MAINNET', minimum: config.minimumDepositUsdt, enabled: config.readyUsdt, depositWalletAddress: config.readyUsdt ? config.depositWalletAddressUsdt : '' }
    ],
    depositWalletAddress: config.readyUsdt ? config.depositWalletAddressUsdt : '',
    depositWalletAddressUsdt: config.readyUsdt ? config.depositWalletAddressUsdt : '',
    depositWalletAddressGram: config.readyGram ? config.depositWalletAddressGram : '',
    minimumDepositUsdt: config.minimumDepositUsdt,
    minimumDepositGram: config.minimumDepositGram
  });
});

function publicDepositRecord(deposit) {
  return {
    _id: String(deposit._id),
    reference: deposit.reference,
    network: deposit.network,
    token: deposit.token,
    asset: deposit.token,
    assetType: deposit.assetType,
    depositWalletAddress: deposit.depositAddressSnapshot,
    requestedAmount: deposit.requestedAmount,
    minimumDeposit: deposit.minimumDepositSnapshot,
    minimumDepositUsdt: deposit.minimumDepositSnapshot,
    minimumDepositGram: deposit.minimumDepositSnapshot,
    amount: deposit.amount,
    txHash: deposit.txHash || deposit.submittedTxHash || '',
    hasSubmittedBoc: Boolean(deposit.submittedBoc),
    status: deposit.status,
    createdAt: deposit.createdAt,
    verifiedAt: deposit.verifiedAt,
    creditedAt: deposit.creditedAt
  };
}

router.get('/deposits', auth, async (req, res) => {
  const deposits = await Deposit.find({ user: req.dbUser._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .select('reference network token assetType depositAddressSnapshot minimumDepositSnapshot requestedAmount amount submittedTxHash txHash status createdAt verifiedAt creditedAt');
  res.json({ success: true, deposits: deposits.map(publicDepositRecord) });
});

router.post('/deposits', auth, sensitiveRateLimit('general'), async (req, res) => {
  const settings = await Settings.getGlobal();
  const config = getDepositSettingsStatus(settings);
  const asset = assetConfig(req.body?.asset || req.body?.token || 'USDT');
  if (!asset) return res.status(400).json({ success: false, code: 'INVALID_ASSET', message: 'دارایی واریز باید GRAM یا USDT باشد.' });
  const assetDeposit = config.forAsset(asset.token);
  if (!assetDeposit.ready) {
    return res.status(503).json({ success: false, code: 'DEPOSIT_DISABLED', message: `واریز ${asset.token} روی TON Mainnet در حال حاضر فعال نیست.` });
  }
  if (!hasRecentWalletProof(req.dbUser)) {
    return res.status(401).json({ success: false, code: 'WALLET_PROOF_REQUIRED', message: 'برای واریز ابتدا Wallet را وصل و مالکیت آن را تأیید کنید.' });
  }
  const requestedAmountRaw = asset.token === 'GRAM'
    ? amountToNanoGram(req.body?.amount)
    : usdtToBaseUnits(String(req.body?.amount ?? ''));
  const requestedAmount = requestedAmountRaw == null ? null : asset.token === 'GRAM'
    ? Number(requestedAmountRaw) / 1e9
    : baseUnitsToUsdt(requestedAmountRaw);
  if (requestedAmountRaw == null) {
    return res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: `مقدار ${asset.token} برای واریز معتبر نیست.` });
  }
  const minimumRaw = asset.token === 'GRAM' ? gramMinimumToNanoGram(assetDeposit.minimum) : usdtMinimumToBaseUnits(assetDeposit.minimum);
  if (minimumRaw == null || requestedAmountRaw < minimumRaw) {
    return res.status(400).json({ success: false, code: 'DEPOSIT_BELOW_MINIMUM', message: `حداقل مبلغ واریز ${assetDeposit.minimum} ${asset.token} است.` });
  }

  // Close any unverified invoice from the former Jetton-only implementation. It is
  // never eligible for TON USDT Jetton credit; changing status releases the legacy
  // one-pending-invoice-per-user unique index without altering balances.
  await Deposit.updateMany(
    { user: req.dbUser._id, status: 'pending', assetType: { $ne: 'jetton_usdt' } },
    { $set: { status: 'rejected', verificationNote: 'legacy_jetton_deposit_disabled', verifiedAt: new Date() } }
  );
  // Cancel unsigned intents left behind by a rejected wallet prompt or closed app.
  await Deposit.updateMany(
    { user: req.dbUser._id, assetType: 'jetton_usdt', status: { $in: ['pending', 'verifying'] },
      $and: [{ submittedBoc: { $in: ['', null] } }, { submittedTxHash: { $in: ['', null] } }] },
    { $set: { status: 'cancelled', verificationNote: 'replaced_unsigned_deposit_intent', verifiedAt: new Date() } }
  );
  // Expire old unsigned requests even if the user does not open the form again.
  await Deposit.updateMany(
    { user: req.dbUser._id, assetType: 'jetton_usdt', status: 'pending', createdAt: { $lt: new Date(Date.now() - 2 * 60 * 1000) } },
    { $set: { status: 'cancelled', verificationNote: 'unsigned_deposit_intent_expired', verifiedAt: new Date() } }
  );
  let existing = await Deposit.findOne({ user: req.dbUser._id, assetType: asset.assetType, status: { $in: ['pending', 'verifying'] } }).sort({ createdAt: -1 });
  if (existing) {
    if (existing.status === 'verifying' || existing.submittedBoc || existing.submittedTxHash) {
      return res.status(409).json({ success: false, code: 'DEPOSIT_ALREADY_VERIFYING', deposit: publicDepositRecord(existing), message: 'واریز قبلی امضا شده و در حال بررسی شبکه است.' });
    }
    if (existing.requestedAmountRaw && existing.requestedAmountRaw !== requestedAmountRaw.toString()) {
      return res.status(409).json({ success: false, code: 'DEPOSIT_ALREADY_PENDING', message: 'یک واریز قبلی هنوز در حال تأیید است.' });
    }
    try {
      return res.json({ success: true, deposit: publicDepositRecord(existing), transaction: await publicDepositTransactionOrError(existing) });
    } catch (error) {
      if (existing.assetType !== 'jetton_usdt') throw error;
      return res.status(error.statusCode || 503).json({ success: false, code: error.code || 'DEPOSIT_TRANSACTION_UNAVAILABLE', message: 'کیف‌پول Jetton تتر یا تراکنش استاندارد USDT فعلاً در دسترس نیست؛ چند لحظه بعد دوباره تلاش کنید.' });
    }
  }

  let deposit;
  try {
    deposit = await Deposit.create({
      user: req.dbUser._id,
      reference: asset.token === 'GRAM' ? createDepositReference() : createUsdtReference(),
      network: 'TON_MAINNET',
      token: asset.token,
      assetType: asset.assetType,
      depositAddressSnapshot: assetDeposit.depositWalletAddress,
      walletAddressSnapshot: req.dbUser.connectedWallet.address,
      minimumDepositSnapshot: assetDeposit.minimum,
      requestedAmount,
      requestedAmountRaw: requestedAmountRaw.toString(),
      status: 'pending'
    });
  } catch (error) {
    if (error?.code !== 11000) throw error;
    deposit = await Deposit.findOne({ user: req.dbUser._id, assetType: asset.assetType, status: 'pending' }).sort({ createdAt: -1 });
    if (!deposit) throw error;
    try {
      return res.json({ success: true, deposit: publicDepositRecord(deposit), transaction: await publicDepositTransactionOrError(deposit) });
    } catch (error) {
      if (deposit.assetType !== 'jetton_usdt') throw error;
      return res.status(error.statusCode || 503).json({ success: false, code: error.code || 'DEPOSIT_TRANSACTION_UNAVAILABLE', message: 'کیف‌پول Jetton تتر یا تراکنش استاندارد USDT فعلاً در دسترس نیست؛ چند لحظه بعد دوباره تلاش کنید.' });
    }
  }
  try {
    return res.status(201).json({ success: true, deposit: publicDepositRecord(deposit), transaction: await publicDepositTransactionOrError(deposit) });
  } catch (error) {
    if (deposit.assetType !== 'jetton_usdt') throw error;
    return res.status(error.statusCode || 503).json({ success: false, code: error.code || 'DEPOSIT_TRANSACTION_UNAVAILABLE', message: 'کیف‌پول Jetton تتر یا تراکنش استاندارد USDT فعلاً در دسترس نیست؛ چند لحظه بعد دوباره تلاش کنید.' });
  }
});

router.post('/deposits/:id/cancel', auth, sensitiveRateLimit('general'), async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(String(req.params.id || ''))) {
    return res.status(404).json({ success: false, code: 'DEPOSIT_NOT_FOUND' });
  }
  const cancelled = await Deposit.findOneAndUpdate(
    { _id: req.params.id, user: req.dbUser._id, status: { $in: ['pending', 'verifying'] }, submittedBoc: { $in: ['', null] }, submittedTxHash: { $in: ['', null] } },
    { $set: { status: 'cancelled', verificationNote: 'wallet_rejected_or_closed', verifiedAt: new Date() } },
    { new: true }
  );
  if (!cancelled) {
    const current = await Deposit.findOne({ _id: req.params.id, user: req.dbUser._id });
    if (!current) return res.status(404).json({ success: false, code: 'DEPOSIT_NOT_FOUND' });
    return res.status(409).json({ success: false, code: 'DEPOSIT_ALREADY_SUBMITTED', status: current.status, deposit: publicDepositRecord(current) });
  }
  return res.json({ success: true, status: 'cancelled', deposit: publicDepositRecord(cancelled), message: 'واریز لغو شد؛ می‌توانید دوباره تلاش کنید.' });
});

router.post('/deposits/:id/verify', auth, sensitiveRateLimit('general'), async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(String(req.params.id || ''))) {
    return res.status(404).json({ success: false, message: 'درخواست Deposit پیدا نشد.' });
  }
  let deposit = await Deposit.findOne({ _id: req.params.id, user: req.dbUser._id });
  if (!deposit) return res.status(404).json({ success: false, message: 'درخواست Deposit پیدا نشد.' });
  const asset = assetConfig(deposit.token);
  if (deposit.status === 'confirmed') {
    const user = await User.findById(req.dbUser._id).select('gramBalance usdtBalance');
    return res.json({ success: true, alreadyConfirmed: true, status: 'confirmed', amount: deposit.amount, token: deposit.token, balance: user?.[asset.balanceField] ?? 0, [asset.balanceField]: user?.[asset.balanceField] ?? 0, deposit: publicDepositRecord(deposit) });
  }
  if (deposit.status === 'rejected' || deposit.status === 'cancelled') {
    return res.status(409).json({ success: false, code: 'DEPOSIT_CANCELLED', status: deposit.status, deposit: publicDepositRecord(deposit), message: 'این واریز لغو شده است؛ لطفاً درخواست جدید بسازید.' });
  }

  const submittedHash = normalizeTonTxHash(req.body?.txHash);
  const submittedBoc = typeof req.body?.boc === 'string' && req.body.boc.length <= 20000 ? req.body.boc.trim() : '';
  const retainedBoc = submittedBoc || deposit.submittedBoc || '';
  const retainedHash = submittedHash || deposit.submittedTxHash || '';
  const hasSubmittedProof = Boolean(retainedBoc || retainedHash);
  const lookupHash = submittedHash || (asset.token === 'USDT' ? messageHashFromBoc(retainedBoc) : '') || normalizeTonTxHash(retainedHash);
  const verificationAttemptAt = new Date();
  const verificationAttemptId = crypto.randomUUID();

  // Save the signed Wallet response before any external provider request. A
  // temporary TON Center/TONAPI outage must not lose the only direct lookup key.
  if (hasSubmittedProof) {
    deposit = await persistSubmittedDepositProof({
      DepositModel: Deposit,
      depositId: deposit._id,
      userId: req.dbUser._id,
      submittedBoc,
      submittedHash,
      expectedLastVerificationAttemptAt: deposit.lastVerificationAttemptAt,
      expectedVerificationAttemptId: deposit.verificationAttemptId || '',
      verificationAttemptId,
      attemptAt: verificationAttemptAt
    });
  } else {
    deposit = await claimDepositVerificationAttempt({
      DepositModel: Deposit,
      depositId: deposit._id,
      userId: req.dbUser._id,
      expectedLastVerificationAttemptAt: deposit.lastVerificationAttemptAt,
      expectedVerificationAttemptId: deposit.verificationAttemptId || '',
      verificationAttemptId,
      attemptAt: verificationAttemptAt
    });
  }
  if (!deposit) {
    const current = await Deposit.findOne({ _id: req.params.id, user: req.dbUser._id });
    if (current?.status === 'confirmed') {
      const user = await User.findById(req.dbUser._id).select('gramBalance usdtBalance');
      const currentAsset = assetConfig(current.token);
      return res.json({ success: true, alreadyConfirmed: true, status: 'confirmed', amount: current.amount, token: current.token, balance: user?.[currentAsset.balanceField] ?? 0, [currentAsset.balanceField]: user?.[currentAsset.balanceField] ?? 0, deposit: publicDepositRecord(current) });
    }
    return res.status(409).json({ success: false, code: 'DEPOSIT_ALREADY_PROCESSED', status: current?.status, deposit: current ? publicDepositRecord(current) : undefined });
  }

  let verification;
  try {
    verification = asset.token === 'GRAM'
      ? lookupHash
        ? await verifyNativeGramTransfer({ txHash: lookupHash, depositAddress: deposit.depositAddressSnapshot, reference: deposit.reference })
        : await findIncomingNativeGramTransferByReference({ depositAddress: deposit.depositAddressSnapshot, reference: deposit.reference })
      : await findUsdtTransfer({ txHash: lookupHash, ownerAddress: deposit.depositAddressSnapshot, destinationAddress: deposit.depositAddressSnapshot, sourceAddress: deposit.walletAddressSnapshot, amountRaw: deposit.requestedAmountRaw, reference: deposit.reference });
  } catch (error) {
    if (hasSubmittedProof) {
      await Deposit.updateOne(
        { _id: deposit._id, user: req.dbUser._id, status: { $in: ['pending', 'verifying'] }, verificationAttemptId },
        { $set: { status: 'verifying', verificationNote: error?.message || 'TON_PROVIDER_UNAVAILABLE', lastVerificationAttemptAt: verificationAttemptAt, verificationMismatchCount: 0 } }
      );
    }
    return res.status(503).json({ success: false, code: error?.message === 'TON_PROVIDER_TIMEOUT' ? 'TON_PROVIDER_TIMEOUT' : 'TON_PROVIDER_UNAVAILABLE', status: hasSubmittedProof ? 'verifying' : 'pending', message: 'بررسی شبکهٔ TON فعلاً در دسترس نیست؛ موجودی تغییر نکرده و درخواست برای تلاش دوباره نگه‌داری شد.' });
  }

  if (verification.status === 'pending') {
    await Deposit.updateOne(
      { _id: deposit._id, user: req.dbUser._id, status: { $in: ['pending', 'verifying'] }, verificationAttemptId },
      { $set: {
        ...(submittedHash ? { submittedTxHash: submittedHash } : {}),
        ...(submittedBoc ? { submittedBoc } : {}),
        status: hasSubmittedProof ? 'verifying' : 'pending',
        verificationNote: verification.code || 'pending',
        lastVerificationAttemptAt: verificationAttemptAt,
        verificationMismatchCount: 0
      } }
    );
    return res.status(202).json({
      success: true,
      status: hasSubmittedProof ? 'verifying' : 'pending',
      code: verification.code,
      message: 'تراکنش هنوز در TON Mainnet قابل تأیید نیست. چند لحظه بعد دوباره Check کنید؛ تا تأیید واقعی موجودی اضافه نمی‌شود.'
    });
  }
  if (verification.status !== 'verified') {
    await Deposit.updateOne(
      { _id: deposit._id, user: req.dbUser._id, status: { $in: ['pending', 'verifying'] }, verificationAttemptId },
      { $set: { status: hasSubmittedProof ? 'verifying' : 'pending', verificationNote: verification.code || 'DEPOSIT_VERIFICATION_FAILED', lastVerificationAttemptAt: verificationAttemptAt } }
    );
    return res.status(400).json({
      success: false,
      code: verification.code || 'DEPOSIT_VERIFICATION_FAILED',
      status: hasSubmittedProof ? 'verifying' : 'pending',
      message: `${asset.token === 'GRAM' ? 'تراکنش Native GRAM' : 'تراکنش TON USDT Jetton'}، آدرس دریافت، Reference یا وضعیت نهایی Mainnet مطابقت ندارد؛ موجودی تغییر نکرد.`
    });
  }

  const minimumRaw = asset.token === 'GRAM' ? gramMinimumToNanoGram(deposit.minimumDepositSnapshot) : usdtMinimumToBaseUnits(deposit.minimumDepositSnapshot);
  const actualRaw = BigInt(verification.amountRaw);
  if (actualRaw <= 0n) {
    return res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: `مبلغ تراکنش ${asset.token} باید بیشتر از صفر باشد؛ موجودی تغییر نکرد.` });
  }
  if (minimumRaw == null) {
    return res.status(503).json({ success: false, code: 'INVALID_DEPOSIT_SETTINGS', message: `تنظیم حداقل Deposit ${asset.token} معتبر نیست؛ موجودی تغییر نکرد.` });
  }

  if (deposit.walletAddressSnapshot) {
    const expectedSource = normalizeTonAddress(deposit.walletAddressSnapshot);
    if (!expectedSource || verification.sourceAddress !== expectedSource) {
      return res.status(400).json({ success: false, code: 'DEPOSIT_SOURCE_WALLET_MISMATCH', message: 'این تراکنش از Wallet متصل‌شده ارسال نشده است؛ موجودی تغییر نکرد.' });
    }
  }

  if (deposit.requestedAmountRaw && actualRaw !== BigInt(deposit.requestedAmountRaw)) {
    return res.status(400).json({ success: false, code: 'DEPOSIT_AMOUNT_MISMATCH', message: 'مبلغ تراکنش با مبلغ انتخاب‌شده مطابقت ندارد؛ موجودی تغییر نکرد.' });
  }

  if (actualRaw < minimumRaw) {
    try {
      const rejected = await Deposit.findOneAndUpdate(
        { _id: deposit._id, user: req.dbUser._id, status: { $in: ['pending', 'verifying'] }, txHashNormalized: { $exists: false }, verificationAttemptId },
        { $set: {
          status: 'rejected', amount: verification.amount, amountRaw: verification.amountRaw,
          submittedTxHash: submittedHash || deposit.submittedTxHash, submittedBoc: retainedBoc, txHash: verification.txHash, txHashNormalized: verification.txHash,
          sourceAddress: verification.sourceAddress, verificationNote: 'below_minimum', verifiedAt: verification.confirmedAt
        } },
        { new: true }
      );
      if (!rejected) return res.status(409).json({ success: false, code: 'DEPOSIT_ALREADY_PROCESSED', message: 'این تراکنش قبلاً پردازش شده است.' });
      return res.status(400).json({ success: false, code: 'DEPOSIT_BELOW_MINIMUM', status: 'rejected', deposit: publicDepositRecord(rejected), message: `مبلغ تأییدشده از حداقل Deposit کمتر است؛ هیچ ${asset.token} به موجودی اضافه نشد.` });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ success: false, code: 'DEPOSIT_TX_ALREADY_USED', message: 'این Transaction Hash قبلاً استفاده شده است.' });
      throw error;
    }
  }

  let outcome;
  try {
    await withMongoTransaction(async session => {
      const now = new Date();
      const claimed = await Deposit.findOneAndUpdate(
        { _id: deposit._id, user: req.dbUser._id, status: { $in: ['pending', 'verifying'] }, txHashNormalized: { $exists: false }, verificationAttemptId },
        { $set: {
          status: 'confirmed', amount: verification.amount, amountRaw: verification.amountRaw,
          submittedTxHash: submittedHash || deposit.submittedTxHash, submittedBoc: retainedBoc, txHash: verification.txHash, txHashNormalized: verification.txHash,
          sourceAddress: verification.sourceAddress, verificationNote: asset.token === 'GRAM' ? 'confirmed_native_gram_by_toncenter_v3_mainnet' : 'confirmed_jetton_usdt_by_toncenter_v3_mainnet',
          verifiedAt: verification.confirmedAt, creditedAt: now
        } },
        { new: true, session }
      );

      if (!claimed) {
        const current = await Deposit.findById(deposit._id).session(session);
        if (current?.status === 'confirmed') {
          outcome = { alreadyConfirmed: true, deposit: current, usdtBalance: null };
          return;
        }
        const conflict = new Error('DEPOSIT_ALREADY_PROCESSED');
        conflict.code = 'DEPOSIT_ALREADY_PROCESSED';
        throw conflict;
      }

      const updatedUser = await User.findByIdAndUpdate(
        req.dbUser._id,
        { $inc: { [asset.balanceField]: verification.amount } },
        { new: true, session }
      );
      if (!updatedUser) throw new Error('DEPOSIT_USER_NOT_FOUND');

      const ledgerResult = await recordLedgerRequired({
        user: updatedUser._id,
        type: 'deposit',
        currency: asset.currency,
        asset: asset.token,
        amount: verification.amount,
        description: `Deposit — TON ${asset.token} on TON Mainnet`,
        balanceAfter: updatedUser[asset.balanceField],
        sourceId: `deposit:${verification.txHash}`,
        transactionId: verification.txHash,
        session
      });
      if (!ledgerResult.created) throw new Error('DEPOSIT_LEDGER_ALREADY_EXISTS');
      outcome = { alreadyConfirmed: false, deposit: claimed, balance: updatedUser[asset.balanceField], [asset.balanceField]: updatedUser[asset.balanceField] };
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, code: 'DEPOSIT_TX_ALREADY_USED', message: 'این Transaction Hash قبلاً برای یک Deposit استفاده شده است.' });
    }
    if (error?.code === 'DEPOSIT_ALREADY_PROCESSED') {
      const current = await Deposit.findById(deposit._id);
      if (current?.status === 'confirmed') {
        const user = await User.findById(req.dbUser._id).select('gramBalance usdtBalance');
        return res.json({ success: true, alreadyConfirmed: true, status: 'confirmed', amount: current.amount, token: current.token, balance: user?.[asset.balanceField] ?? 0, [asset.balanceField]: user?.[asset.balanceField] ?? 0, deposit: publicDepositRecord(current) });
      }
      return res.status(409).json({ success: false, code: error.code, message: 'این درخواست قبلاً پردازش شده است.' });
    }
    throw error;
  }

  if (outcome?.alreadyConfirmed) {
    const user = await User.findById(req.dbUser._id).select('gramBalance usdtBalance');
    return res.json({
      success: true,
      alreadyConfirmed: true,
      status: 'confirmed',
      amount: outcome.deposit.amount,
      token: outcome.deposit.token,
      balance: user?.[asset.balanceField] ?? 0,
      [asset.balanceField]: user?.[asset.balanceField] ?? 0,
      deposit: publicDepositRecord(outcome.deposit)
    });
  }

  return res.json({
    success: true,
    alreadyConfirmed: Boolean(outcome?.alreadyConfirmed),
    status: 'confirmed',
    amount: verification.amount,
    token: asset.token,
    balance: outcome?.balance,
    [asset.balanceField]: outcome?.[asset.balanceField],
    deposit: publicDepositRecord(outcome.deposit),
    message: `واریز TON ${asset.token} در TON Mainnet تأیید شد و موجودی افزایش یافت.`
  });
});

function publicSwapIntent(intent) {
  return {
    _id: String(intent._id),
    direction: intent.direction,
    status: intent.status,
    reference: intent.reference,
    amount: intent.amount,
    expectedPoints: intent.expectedPoints,
    rate: intent.rateSnapshot,
    depositAddress: intent.depositAddressSnapshot,
    walletAddress: intent.walletAddressSnapshot,
    txHash: intent.txHash || intent.submittedTxHash || '',
    createdAt: intent.createdAt,
    verifiedAt: intent.verifiedAt,
    creditedAt: intent.creditedAt
  };
}

// Creates a server-priced, single-pending Swap intent. The wallet signs the
// transaction; no points are credited until the receiving transaction is
// found, finalized and matched to this exact reference and source wallet.
router.post('/swap/usdt-to-points/intents', auth, sensitiveRateLimit('general'), async (req, res) => {
  const settings = await Settings.getGlobal();
  const config = getDepositSettingsStatus(settings);
  const wallet = req.dbUser.connectedWallet || {};
  if (!hasRecentWalletProof(req.dbUser) || wallet.network !== '-239') {
    return res.status(401).json({ success: false, code: 'WALLET_PROOF_REQUIRED', message: 'برای Swap ابتدا Wallet تأییدشدهٔ TON Mainnet را وصل کنید.' });
  }
  if (!config.ready) {
    return res.status(503).json({ success: false, code: 'SWAP_UNAVAILABLE', message: 'Swap خودکار فعلاً فعال نیست؛ تنظیمات شبکه یا نرخ کامل نیست.' });
  }
  const amountRaw = usdtToBaseUnits(String(req.body?.amount ?? ''));
  const amount = amountRaw == null ? null : baseUnitsToUsdt(amountRaw);
  const expectedPoints = amount == null ? 0 : usdtToUp(String(amount));
  if (amountRaw == null || expectedPoints <= 0) {
    return res.status(400).json({ success: false, code: 'INVALID_AMOUNT', message: 'مقدار USDT برای تبدیل معتبر نیست.' });
  }
  const reference = createUsdtReference('GRAMUP:SWAP');
  let intent;
  try {
    intent = await UsdtSwapIntent.create({
      user: req.dbUser._id,
      direction: 'usdt_to_points',
      reference,
      amount,
      amountRaw: amountRaw.toString(),
      expectedPoints,
      rateSnapshot: 1 / UP_PER_USDT,
      depositAddressSnapshot: config.depositWalletAddress,
      walletAddressSnapshot: wallet.address
    });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, code: 'SWAP_ALREADY_PENDING', message: 'یک Swap قبلی هنوز در حال بررسی است.' });
    throw error;
  }
  const transaction = await usdtTransferTransaction({ senderAddress: wallet.address, recipientAddress: config.depositWalletAddress, amountRaw: amountRaw.toString(), reference });
  return res.status(201).json({
    success: true,
    intent: publicSwapIntent(intent),
    transaction: {
      validUntil: Math.floor(Date.now() / 1000) + 600,
      ...transaction
    }
  });
});

router.get('/swap/usdt-to-points/intents/:id', auth, async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(String(req.params.id || ''))) return res.status(404).json({ success: false, code: 'SWAP_INTENT_NOT_FOUND', message: 'درخواست Swap پیدا نشد.' });
  const intent = await UsdtSwapIntent.findOne({ _id: req.params.id, user: req.dbUser._id });
  if (!intent) return res.status(404).json({ success: false, code: 'SWAP_INTENT_NOT_FOUND', message: 'درخواست Swap پیدا نشد.' });
  return res.json({ success: true, intent: publicSwapIntent(intent) });
});

router.post('/swap/usdt-to-points/intents/:id/verify', auth, sensitiveRateLimit('general'), async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(String(req.params.id || ''))) return res.status(404).json({ success: false, code: 'SWAP_INTENT_NOT_FOUND', message: 'درخواست Swap پیدا نشد.' });
  const intent = await UsdtSwapIntent.findOne({ _id: req.params.id, user: req.dbUser._id });
  if (!intent) return res.status(404).json({ success: false, code: 'SWAP_INTENT_NOT_FOUND', message: 'درخواست Swap پیدا نشد.' });
  if (intent.status === 'confirmed') {
    const user = await User.findById(req.dbUser._id).select('points');
    return res.json({ success: true, status: 'confirmed', points: user?.points ?? 0, upBalance: Number(user?.points) || 0, intent: publicSwapIntent(intent) });
  }
  const sourceAddress = normalizeTonAddress(intent.walletAddressSnapshot);
  let verification;
  try {
    verification = await findUsdtTransfer({
      txHash: req.body?.txHash ? normalizeTonTxHash(req.body.txHash) : null,
      ownerAddress: intent.depositAddressSnapshot,
      destinationAddress: intent.depositAddressSnapshot,
      sourceAddress,
      amountRaw: intent.amountRaw,
      reference: intent.reference
    });
  } catch {
    return res.status(503).json({ success: false, code: 'TON_PROVIDER_UNAVAILABLE', message: 'بررسی TON فعلاً در دسترس نیست؛ موجودی تغییر نکرد.' });
  }
  if (verification.status === 'pending') {
    await UsdtSwapIntent.updateOne({ _id: intent._id, user: req.dbUser._id, status: 'pending' }, { $set: { verificationNote: verification.code || 'pending' } });
    return res.status(202).json({ success: true, status: 'pending', code: verification.code, intent: publicSwapIntent(intent), message: 'تراکنش هنوز در TON نهایی نشده است؛ چند لحظه بعد دوباره بررسی کنید.' });
  }
  if (verification.status !== 'verified') return res.status(400).json({ success: false, code: verification.code || 'SWAP_VERIFICATION_FAILED', message: 'تراکنش Swap با Reference معتبر مطابقت ندارد؛ هیچ UP اضافه نشد.' });
  if (sourceAddress && verification.sourceAddress !== sourceAddress) {
    return res.status(400).json({ success: false, code: 'SWAP_SOURCE_WALLET_MISMATCH', message: 'تراکنش از Wallet متصل‌شده ارسال نشده است؛ هیچ UP اضافه نشد.' });
  }
  const actualPoints = usdtToUp(verification.amountRaw);
  if (actualPoints <= 0) return res.status(400).json({ success: false, code: 'SWAP_AMOUNT_TOO_SMALL', message: 'مبلغ تراکنش برای دریافت UP کافی نیست.' });
  let outcome;
  try {
    await withMongoTransaction(async session => {
      const claimed = await UsdtSwapIntent.findOneAndUpdate(
        { _id: intent._id, user: req.dbUser._id, status: 'pending', txHashNormalized: { $exists: false } },
        { $set: { status: 'confirmed', amount: verification.amount, amountRaw: verification.amountRaw, txHash: verification.txHash, txHashNormalized: verification.txHash, submittedTxHash: verification.submittedTxHash || '', sourceAddress: verification.sourceAddress, verificationNote: 'confirmed_jetton_usdt_swap_by_toncenter_v3_mainnet', verifiedAt: verification.confirmedAt, creditedAt: new Date() } },
        { new: true, session }
      );
      if (!claimed) throw Object.assign(new Error('SWAP_ALREADY_PROCESSED'), { code: 'SWAP_ALREADY_PROCESSED' });
      const updated = await User.findByIdAndUpdate(req.dbUser._id, { $inc: { points: actualPoints } }, { new: true, session });
      if (!updated) throw new Error('SWAP_USER_NOT_FOUND');
      const ledgerResult = await recordLedgerRequired({ user: updated._id, type: 'exchange_in', currency: 'points', amount: actualPoints, description: 'Swap خودکار TON USDT Jetton به UP', balanceAfter: updated.points, sourceId: `swap:${verification.txHash}`, transactionId: verification.txHash, session });
      if (!ledgerResult.created) throw new Error('SWAP_LEDGER_ALREADY_EXISTS');
      outcome = { intent: claimed, points: updated.points };
    });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, code: 'SWAP_TX_ALREADY_USED', message: 'این تراکنش قبلاً پردازش شده است.' });
    if (error?.code === 'SWAP_ALREADY_PROCESSED') return res.status(409).json({ success: false, code: error.code, message: 'این Swap قبلاً پردازش شده است.' });
    throw error;
  }
  return res.json({ success: true, status: 'confirmed', points: outcome.points, upBalance: Number(outcome.points) || 0, pointsGained: actualPoints, intent: publicSwapIntent(outcome.intent), message: `${actualPoints} UP با تأیید تراکنش TON اضافه شد.` });
});

// VIP catalog and user subscription state. Plan values are always read from
// the server-side catalog; no price, duration, or reward amount is accepted
// from the client.
router.get('/vip/plans', auth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const now = new Date();
  const [plans, subscriptions, user] = await Promise.all([
    VipPlan.find({}).sort({ planNumber: 1 }).lean(),
    // Do not cap this list: every purchased package contributes to the VIP
    // ownership state shown in the UI, including all active miners.
    VipSubscription.find({ user: req.dbUser._id }).sort({ createdAt: -1 }).lean(),
    User.findById(req.dbUser._id).select('points vip0Claimed').lean()
  ]);
  res.json({
    success: true,
    serverNow: now.toISOString(),
    points: user?.points ?? req.dbUser.points,
    upBalance: Number(user?.points ?? req.dbUser.points) || 0,
    vip0Claimed: Boolean(user?.vip0Claimed),
    plans: plans.map(publicVipPlan),
    subscriptions: subscriptions.map(subscription => publicVipSubscription(subscription, now))
  });
});

router.post('/vip/free/claim', auth, sensitiveRateLimit('claim'), async (req, res) => {
  let operation;
  try {
    operation = await executeIdempotently({
      userId: req.dbUser._id,
      scope: 'vip0_claim',
      key: req.get('Idempotency-Key'),
      body: { planNumber: 0 },
      execute: async session => {
        const plan = await VipPlan.findOne({ planNumber: 0 }).session(session);
        if (!plan || plan.policyVersion !== VIP0_POLICY_VERSION || plan.productGroup !== 'free'
          || plan.enabled !== true || plan.comingSoon === true) {
          throw vipError('VIP0_UNAVAILABLE', 'پلن رایگان VIP 0 در حال حاضر فعال نیست.', 409);
        }
        const durationDays = Number(plan.durationDays);
        const dailyRatePoints = Number(plan.dailyMiningRatePoints);
        const dailyRateCents = Math.round(dailyRatePoints * 100);
        if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650
          || !Number.isSafeInteger(dailyRateCents) || dailyRateCents < 1 || dailyRateCents > 100000) {
          throw vipError('VIP0_CONFIG_INVALID', 'تنظیمات پلن رایگان VIP 0 معتبر نیست؛ با مدیریت تماس بگیرید.', 409);
        }

        const startAt = new Date();
        const endAt = new Date(startAt.getTime() + durationDays * DAY_MS);
        // This conditional write is the primary cross-request guard. A unique
        // partial index on VIP0 subscriptions and a unique ledger source are
        // independent backstops; all three writes commit or roll back together.
        const user = await User.findOneAndUpdate(
          { _id: req.dbUser._id, vip0Claimed: { $ne: true } },
          { $set: { vip0Claimed: true, vip0ClaimedAt: startAt }, $inc: { vipClaimLockVersion: 1 } },
          { new: true, session }
        );
        if (!user) {
          const exists = await User.exists({ _id: req.dbUser._id }).session(session);
          if (!exists) throw vipError('USER_NOT_FOUND', 'کاربر پیدا نشد.', 404);
          throw vipError('VIP0_ALREADY_CLAIMED', 'پلن رایگان VIP 0 قبلاً برای این حساب دریافت شده است.', 409);
        }
        const existingSubscription = await VipSubscription.findOne({ user: user._id, planNumber: 0 }).session(session).lean();
        if (existingSubscription) {
          throw vipError('VIP0_ALREADY_CLAIMED', 'پلن رایگان VIP 0 قبلاً برای این حساب دریافت شده است.', 409);
        }

        const totalRewardCents = dailyRateCents * durationDays;
        const totalRewardPoints = pointsFromCents(totalRewardCents);
        if (!Number.isSafeInteger(totalRewardCents) || totalRewardPoints <= 0) {
          throw vipError('VIP0_CONFIG_INVALID', 'تعهد استخراج پلن VIP 0 معتبر نیست؛ با مدیریت تماس بگیرید.', 409);
        }
        const subscription = await new VipSubscription({
          user: user._id,
          planNumber: 0,
          pricePoints: 0,
          monthlyRewardPercent: 0,
          durationDays,
          policyVersion: VIP0_POLICY_VERSION,
          productGroup: 'free',
          principalDailyBps: 0,
          rewardDailyBps: 0,
          reserveLiabilityCents: 0,
          reservePaidCents: 0,
          totalRewardCents,
          totalRewardPoints,
          dailyRewardAveragePoints: Number((totalRewardPoints / durationDays).toFixed(2)),
          startAt,
          endAt,
          status: 'active'
        }).save({ session });

        const ledger = await recordLedgerRequired({
          user: user._id,
          type: 'vip_free_claim',
          currency: 'points',
          amount: 0,
          description: 'VIP 0 free miner activation',
          balanceAfter: user.points,
          sourceId: `vip0:${user._id}:claim`,
          transactionId: idempotencyTransactionId({ userId: user._id, scope: 'vip0_claim', key: req.get('Idempotency-Key'), leg: 'activation' }),
          session
        });
        if (!ledger.created) throw vipError('VIP0_ALREADY_CLAIMED', 'پلن رایگان VIP 0 قبلاً برای این حساب دریافت شده است.', 409);

        return { body: {
          success: true,
          planNumber: 0,
          vip0Claimed: true,
          points: user.points,
          upBalance: Number(user.points) || 0,
          subscription: publicVipSubscription(subscription, startAt)
        }, resourceId: subscription._id };
      }
    });
  } catch (error) {
    if (error?.code === 11000) {
      return sendVipError(res, vipError('VIP0_ALREADY_CLAIMED', 'پلن رایگان VIP 0 قبلاً برای این حساب دریافت شده است.', 409));
    }
    return sendVipError(res, error);
  }
  refreshQualification(req.dbUser._id).catch(error => console.warn('Team Boost free miner update failed:', error.message || error));
  return res.status(operation.status).json(operation.body);
});

router.post('/vip/purchase', auth, sensitiveRateLimit('claim'), async (req, res) => {
  if (!['number', 'string'].includes(typeof req.body?.planNumber)) {
    return res.status(400).json({ success: false, code: 'VIP_PLAN_INVALID', message: 'پلن VIP نامعتبر است.' });
  }
  const planNumber = Number(req.body?.planNumber);
  if (!Number.isInteger(planNumber) || planNumber < 1 || planNumber > 10) {
    return res.status(400).json({ success: false, code: 'VIP_PLAN_INVALID', message: 'پلن VIP نامعتبر است.' });
  }

  let operation;
  try {
    operation = await executeIdempotently({
      userId: req.dbUser._id,
      scope: 'vip_purchase',
      key: req.get('Idempotency-Key'),
      body: { planNumber },
      execute: async session => {
        const plan = await VipPlan.findOne({ planNumber }).session(session);
        if (!plan || plan.enabled !== true || plan.comingSoon === true) {
          throw vipError('VIP_PLAN_UNAVAILABLE', 'این پلن VIP در حال حاضر برای خرید فعال نیست.', 409);
        }
        const pricePoints = Number(plan.pricePoints);
        const settings = await Settings.findOne({ key: 'global' }).session(session).lean();
        const policyVersion = String(plan.policyVersion || LEGACY_VIP_POLICY_VERSION);
        if (policyVersion === LEGACY_VIP_POLICY_VERSION) {
          throw vipError('VIP_LEGACY_PURCHASE_DISABLED', 'خرید پلن‌های ۳۰ روزه برای کاربران جدید غیرفعال شده است.', 409);
        }
        if (policyVersion === NEW_VIP_POLICY_VERSION && (settings?.vipPolicyVersion !== NEW_VIP_POLICY_VERSION || !settings?.vipNewPurchasesEnabled || !settings?.vipPolicyEffectiveAt || new Date() < new Date(settings.vipPolicyEffectiveAt))) {
          throw vipError('VIP_NEW_POLICY_NOT_ACTIVE', 'نسخه جدید VIP هنوز برای خرید فعال نشده است.', 409);
        }
        if (policyVersion === NEW_VIP_POLICY_VERSION && settings.vipPayoutsEnabled !== true) {
          throw vipError('VIP_PAYOUTS_DISABLED', 'پرداخت‌های این نسخه VIP هنوز فعال نشده است.', 409);
        }
        const newPolicy = policyVersion === NEW_VIP_POLICY_VERSION
          ? newVipPolicyForPlan(planNumber, settings.vipPolicyEffectiveAt)
          : null;
        if (policyVersion === NEW_VIP_POLICY_VERSION && !newPolicy) {
          throw vipError('VIP_POLICY_INVALID', 'گروه سیاست VIP معتبر نیست.', 409);
        }
        const durationDays = newPolicy?.durationDays || Number(plan.durationDays);
        const legacyRewardCents = calculateTotalRewardCents(pricePoints, plan.monthlyRewardPercent, plan.durationDays);
        const totalRewardCents = newPolicy
          ? dailyPointsCentsFromBps(pricePoints, newPolicy.rewardDailyBps) * durationDays
          : legacyRewardCents;
        if (!Number.isInteger(pricePoints) || pricePoints < 1 || totalRewardCents == null || totalRewardCents < durationDays) {
          throw vipError('VIP_PLAN_INVALID', 'تنظیمات پاداش این پلن معتبر نیست؛ با مدیریت تماس بگیرید.', 409);
        }
        const principalLiabilityCents = newPolicy
          ? dailyPointsCentsFromBps(pricePoints, newPolicy.principalDailyBps) * durationDays
          : 0;
        const reserveLiabilityCents = newPolicy ? principalLiabilityCents + totalRewardCents : 0;
        if (newPolicy && (!Number.isSafeInteger(reserveLiabilityCents) || reserveLiabilityCents <= 0)) {
          throw vipError('VIP_RESERVE_INVALID', 'تعهد Reserve این پلن معتبر نیست؛ با مدیریت تماس بگیرید.', 409);
        }

        const user = await User.findOneAndUpdate(
          { _id: req.dbUser._id, points: { $gte: pricePoints } },
          { $inc: { points: -pricePoints } },
          { new: true, session }
        );
        if (!user) throw vipError('VIP_INSUFFICIENT_POINTS', 'موجودی UP برای خرید این پلن کافی نیست.', 400);

        const startAt = new Date();
        const endAt = new Date(startAt.getTime() + durationDays * DAY_MS);
        const totalRewardPoints = pointsFromCents(totalRewardCents);
        if (newPolicy) {
          const reserve = await reserveForSubscription(reserveLiabilityCents, session);
          if (!reserve) {
            throw vipError('VIP_RESERVE_INSUFFICIENT', 'Reserve کافی برای تضمین اصل و سود این پلن وجود ندارد.', 409);
          }
        }
        const subscription = new VipSubscription({
          user: user._id,
          planNumber: plan.planNumber,
          pricePoints,
          monthlyRewardPercent: plan.monthlyRewardPercent,
          durationDays,
          policyVersion,
          policyEffectiveAt: newPolicy?.policyEffectiveAt || null,
          productGroup: newPolicy?.productGroup || 'legacy',
          principalDailyBps: newPolicy?.principalDailyBps || 0,
          rewardDailyBps: newPolicy?.rewardDailyBps || 0,
          totalRewardCents,
          totalRewardPoints,
          dailyRewardAveragePoints: Number((totalRewardPoints / durationDays).toFixed(2)),
          reserveLiabilityCents,
          reservePaidCents: 0,
          startAt,
          endAt,
          status: 'active'
        });
        await subscription.save({ session });

        // A successful, paid VIP subscription completes its matching one-time task.
        // This is deliberately inside the same transaction as the debit and purchase ledger.
        let finalPoints = user.points;
        let activationTaskReward = null;
        const taskDefinition = vipActivationTaskDefinition(planNumber);
        const vipTask = await Task.findOneAndUpdate(
          { taskKind: 'vip_activation', vipPlanNumber: planNumber },
          { $setOnInsert: taskDefinition },
          { upsert: true, new: true, session, setDefaultsOnInsert: true }
        );
        const existingVipCompletion = await TaskCompletion.findOne({ user: user._id, task: vipTask._id }).session(session);
        if (!existingVipCompletion) {
          const taskCompletion = await new TaskCompletion({
            user: user._id,
            task: vipTask._id,
            reward: vipTask.reward,
            status: 'approved',
            reviewedAt: startAt,
            reviewedBy: 'vip-purchase-system'
          }).save({ session });
          const rewarded = await User.findByIdAndUpdate(
            user._id,
            { $inc: { points: vipTask.reward } },
            { new: true, session }
          );
          if (!rewarded) throw vipError('VIP_TASK_USER_NOT_FOUND', 'کاربر برای ثبت پاداش Task پیدا نشد.', 500);
          finalPoints = rewarded.points;
          activationTaskReward = { task: vipTask, amount: vipTask.reward, balanceAfter: rewarded.points };
        }

        const ledger = await recordLedgerRequired({
          user: user._id,
          type: 'vip_purchase',
          currency: 'points',
          amount: -pricePoints,
          description: '',
          balanceAfter: user.points,
          sourceId: `vip:${subscription._id}:purchase`,
          transactionId: idempotencyTransactionId({ userId: user._id, scope: 'vip_purchase', key: req.get('Idempotency-Key'), leg: `plan-${planNumber}` }),
          session
        });
        if (!ledger.created) throw vipError('VIP_LEDGER_DUPLICATE', 'این خرید قبلاً ثبت شده است.', 409);

        // Persist ledger entries in the same order as the balance mutations:
        // debit first, then (if newly earned) the activation-task credit.
        if (activationTaskReward) {
          const taskLedger = await recordLedgerRequired({
            user: user._id,
            type: 'task',
            currency: 'points',
            amount: activationTaskReward.amount,
            description: activationTaskReward.task.title,
            balanceAfter: activationTaskReward.balanceAfter,
            sourceId: `vip-task:${activationTaskReward.task._id}:user:${user._id}`,
            transactionId: idempotencyTransactionId({ userId: user._id, scope: 'vip_purchase', key: req.get('Idempotency-Key'), leg: `activation-task-${planNumber}` }),
            session
          });
          if (!taskLedger.created) throw vipError('VIP_TASK_LEDGER_DUPLICATE', 'پاداش Task این خرید قبلاً ثبت شده است.', 409);
        }

        return { body: {
          success: true,
          points: finalPoints,
          upBalance: Number(finalPoints) || 0,
          subscription: publicVipSubscription(subscription, startAt)
        } };
      }
    });
  } catch (error) {
    return sendVipError(res, error);
  }
  return res.status(operation.status).json(operation.body);
});

router.post('/vip/:subscriptionId/claim', auth, sensitiveRateLimit('claim'), (req, res) => {
  return res.status(409).json({
    success: false,
    code: 'VIP_REWARDS_MOVED_TO_MINING',
    message: 'پرداخت‌های VIP به‌صورت پیوسته در بخش ماینینگ جمع می‌شوند؛ از دکمه دریافت در کیف پول استفاده کنید.'
  });
});

/**
 * GET /api/points/history — stable descending cursor on (createdAt, _id).
 * `before` remains supported for already-open legacy clients.
 */
router.get('/history', auth, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 50);
  let cursor = null;
  if (req.query.cursor) {
    try {
      const encoded = String(req.query.cursor);
      if (encoded.length > 512) throw new Error('cursor too long');
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      const createdAt = new Date(parsed?.createdAt);
      if (!createdAt || Number.isNaN(createdAt.getTime()) || !mongoose.isValidObjectId(parsed?._id)) throw new Error('invalid cursor');
      cursor = { createdAt, _id: new mongoose.Types.ObjectId(parsed._id) };
    } catch {
      return res.status(400).json({ success: false, code: 'INVALID_HISTORY_CURSOR', message: 'Cursor تاریخچه نامعتبر است.' });
    }
  }
  const before = !cursor && req.query.before ? new Date(req.query.before) : null;
  const timeFilter = cursor
    ? { $or: [
      { createdAt: { $lt: cursor.createdAt } },
      { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }
    ] }
    : before && !Number.isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {};
  const ledgerFilter = { user: req.dbUser._id, ...timeFilter };
  const depositFilter = {
    user: req.dbUser._id,
    status: { $in: ['pending', 'rejected', 'confirmed'] },
    ...timeFilter
  };

  const [ledgerItems, depositItems] = await Promise.all([
    PointsLedger.find(ledgerFilter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean(),
    Deposit.find(depositFilter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1)
      .select('assetType token amount submittedTxHash txHash status createdAt verifiedAt creditedAt')
      .lean()
  ]);
  const depositByHash = new Map(depositItems.filter(item => item.status === 'confirmed' && item.txHash)
    .map(item => [String(item.txHash).toLowerCase(), item]));
  const history = ledgerItems.map(item => {
    if (item.type !== 'deposit') return item;
    const linkedDeposit = depositByHash.get(String(item.transactionId || '').toLowerCase());
    return { ...item, status: 'confirmed', transactionAt: linkedDeposit?.verifiedAt || item.createdAt };
  });
  for (const item of depositItems) {
    if (item.status === 'confirmed') continue;
    history.push({
      _id: item._id, type: 'deposit', currency: item.token === 'GRAM' ? 'gram' : 'usdt', asset: item.token || 'USDT', amount: item.amount,
      transactionId: item.txHash || item.submittedTxHash || '', status: item.status,
      description: '', createdAt: item.createdAt, transactionAt: item.verifiedAt || item.createdAt,
      verifiedAt: item.verifiedAt, creditedAt: item.creditedAt
    });
  }
  history.sort((a, b) => {
    const timeDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return timeDiff || String(b._id).localeCompare(String(a._id));
  });
  const page = history.slice(0, limit).map(item => ({
    ...item,
    tokenSymbol: item.currency === 'points' ? 'UP' : item.currency === 'usdt' ? 'USDT' : item.currency === 'gram' ? 'GRAM' : undefined,
    ...(item.currency === 'points' ? {
      upAmount: Number(item.amount) || 0,
      upBalanceAfter: item.balanceAfter == null ? null : Number(item.balanceAfter)
    } : {})
  }));
  const hasMore = history.length > limit || ledgerItems.length > limit || depositItems.length > limit;
  const last = page[page.length - 1];
  const nextCursor = hasMore && last?._id && last?.createdAt
    ? Buffer.from(JSON.stringify({ createdAt: new Date(last.createdAt).toISOString(), _id: String(last._id) })).toString('base64url')
    : null;

  const upBalance = Number(req.dbUser.points) || 0;
  const usdtBalance = Number(req.dbUser.usdtBalance) || 0;
  res.json({
    success: true,
    upBalance,
    points: upBalance,
    usdtBalance,
    gramBalance: Number(req.dbUser.gramBalance) || 0,
    balances: { UP: upBalance, USDT: usdtBalance, GRAM: Number(req.dbUser.gramBalance) || 0 },
    history: page,
    hasMore,
    nextCursor
  });
});

/**
 * GET /api/points/public-history — فید عمومیِ پرداخت‌های واقعاً انجام‌شده (وضعیت paid)،
 * برای شفافیت و اعتمادسازی. نام کاربر فقط به‌صورت ماسک‌شده و محدود برگردانده می‌شود؛
 * آدرس‌ها کوتاه‌شده‌اند و endpoint نیازی به لاگین ندارد.
 */
function maskPublicPayoutName(user) {
  const source = String(user?.firstName || user?.username || '').trim();
  if (!source) return 'User***';
  const visible = Array.from(source).slice(0, 3).join('');
  return `${visible}***`;
}

const PUBLIC_PAYOUT_CACHE_TTL_MS = 45 * 1000;
let publicPayoutCache = null;

router.get('/public-history', async (req, res) => {
  if (publicPayoutCache && publicPayoutCache.expiresAt > Date.now()) {
    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=15');
    return res.json(publicPayoutCache.payload);
  }
  if (publicPayoutCache) publicPayoutCache = null;

  const [list, totals] = await Promise.all([
    Withdrawal.find({ status: 'paid' })
      .sort({ paidAt: -1 })
      .select('cryptoAmount token network address fromAddress txHash verified paidAt user')
      .populate('user', 'firstName username'),
    Withdrawal.aggregate([
      { $match: { status: 'paid' } },
      {
        $group: {
          _id: { $ifNull: ['$token', 'USDT'] },
          total: { $sum: { $ifNull: ['$cryptoAmount', 0] } }
        }
      }
    ])
  ]);

  const totalByToken = Object.fromEntries(totals.map(item => [item._id, item.total]));

  const payload = {
    success: true,
    totalByToken,
    history: list.map(w => ({
      type: 'withdrawal',
      amount: w.cryptoAmount,
      token: w.token,
      network: w.network,
      userName: maskPublicPayoutName(w.user),
      status: 'paid',
      // فقط آدرس کوتاه‌شده به بیرون داده می‌شود (مطابق سیاست حریم خصوصی)؛ آدرس کامل کیف‌پول کاربر عمومی نمی‌شود
      toAddress: truncateAddress(w.address),
      fromAddress: truncateAddress(w.fromAddress),
      txHash: w.txHash,
      verified: w.verified,
      date: w.paidAt
    }))
  };
  publicPayoutCache = { expiresAt: Date.now() + PUBLIC_PAYOUT_CACHE_TTL_MS, payload };
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=15');
  return res.json(payload);
});

module.exports = router;
