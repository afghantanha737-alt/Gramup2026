'use strict';
const mongoose = require('mongoose');
const referralRewardClaimSchema = require('./ReferralRewardClaim');

const userSchema = new mongoose.Schema(
  {
    telegramId: { type: String, required: true, unique: true, index: true },
    username: { type: String, default: '' },
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    photoUrl: { type: String, default: '' },

    // Persisted rewards balance; UP is the public alias, not a second balance.
    // Keeping `points` as the stored path preserves every existing user record.
    points: { type: Number, default: 0, min: 0, alias: 'upBalance' },
    // Mining state is server-authoritative; a missing claim anchor means mining has not started.
    miningLevel: { type: Number, default: 1, min: 1, max: 10 },
    miningStorageLevel: { type: Number, default: 1, min: 1, max: 6 },
    miningSavedPoints: { type: Number, default: 0, min: 0 },
    miningLastClaimAt: { type: Date, default: null },
    miningBoostExpiresAt: { type: Date, default: null },
    miningStorageFullNotifiedAt: { type: Date, default: null },
    // VIP mining runs in explicit six-hour cycles; legacy miner levels/rates remain on subscriptions.
    vipMiningCycleStartedAt: { type: Date, default: null, index: true },
    vipMiningCycleEndsAt: { type: Date, default: null, index: true },
    vipMiningCycleNotifiedAt: { type: Date, default: null },
    streakFreezeCredits: { type: Number, default: 0, min: 0 },
    vipGoldUntil: { type: Date, default: null },
    // Permanent account-level guard for the one-time free VIP 0 miner.
    vip0Claimed: { type: Boolean, default: false, index: true },
    vip0ClaimedAt: { type: Date, default: null },
    zeroFeeSwapUntil: { type: Date, default: null },
    totalMinedPoints: { type: Number, default: 0, min: 0 },
    antiBotVerifiedAt: { type: Date, default: null },
    antiBotVerificationVersion: { type: String, default: '' },
    termsAcceptedVersion: { type: String, default: '' },
    termsAcceptedAt: { type: Date, default: null },
    onboardingVersion: { type: String, default: '' },
    onboardingCompletedAt: { type: Date, default: null },
    // Monotonic transaction lock marker used to serialize VIP financial claims.
    vipClaimLockVersion: { type: Number, default: 0, min: 0 },
    // Native TON GRAM balance. Existing points/UP and USDT fields remain the
    // canonical legacy paths so old records migrate safely with a zero GRAM balance.
    gramBalance: { type: Number, default: 0, min: 0 },
    usdtBalance: { type: Number, default: 0, min: 0 },
    streak: { type: Number, default: 0, min: 0 },
    tickets: { type: Number, default: 0, min: 0 },
    totalCheckins: { type: Number, default: 0, min: 0 },
    lastCheckIn: { type: Date, default: null },
    // Informational last-spin timestamp; it does not impose a cooldown.
    spinLastClaimAt: { type: Date, default: null },
    miningBoostUntil: { type: Date, default: null },
    miningBoostMultiplier: { type: Number, default: 1, min: 1, max: 2 },


    referralCode: { type: String, required: true, unique: true, index: true },
    referredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    referredByTier2: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    // Only invitees linked under the current referral policy can create new
    // stage completions/rewards. Missing or older values are legacy-safe.
    referralPolicyVersion: { type: Number, default: 0, index: true },
    referralInitialRewardEligible: { type: Boolean, default: false },
    accountReviewStatus: { type: String, enum: ['normal', 'under_review', 'restricted', 'fraud_review'], default: 'normal', index: true },
    // فقط HMAC هش شبکه و Device ذخیره می‌شود؛ IP/User-Agent خام هرگز در دیتابیس ثبت نمی‌شود.
    signupIpHash: { type: String, default: '' },
    signupDeviceHash: { type: String, default: '' },
    referralRiskScore: { type: Number, default: 0, min: 0 },
    referralRiskFlags: { type: [String], default: [] },
    referralRiskBlocked: { type: Boolean, default: false },
    invitedCount: { type: Number, default: 0, min: 0 },
    // دعوت‌شده‌ای که حداقل یک تسک approved تکمیل کرده است
    activeInvitedCount: { type: Number, default: 0, min: 0 },
    // برای جلوگیری از افزایش دوباره activeInvitedCount در درخواست‌های هم‌زمان
    activeReferralIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
    // فقط برای سازگاری با رکوردهای قدیمی؛ پاداش ثابت ۵۰ در Referral v2 غیرفعال است.
    referralBonusAwarded: { type: Boolean, default: false },
    // وضعیت اعتبار Referral دعوت‌شده: تا تکمیل ۳ تسک، ۲ روز فعالیت و ۷ روز انتظار، pending است.
    referralEligibilityStatus: { type: String, enum: ['pending', 'eligible', 'blocked'], default: 'pending', index: true },
    referralEligibilityReasons: { type: [String], default: [] },
    referralEligibleAt: { type: Date, default: null },
    // claimهای مرحله‌ای دعوت دوستان؛ شرط یکتا در findOneAndUpdate سمت API
    // تضمین می‌کند هر مرحله فقط یک‌بار قابل دریافت باشد.
    referralRewardClaims: { type: [referralRewardClaimSchema], default: [] },

    walletAddress: { type: String, default: '' },
    // Wallet selected through TON Connect; each withdrawal keeps its own immutable address snapshot.
    connectedWallet: {
      address: { type: String, default: '' },
      canonicalAddress: { type: String, default: '' },
      network: { type: String, default: '' },
      publicKey: { type: String, default: '' },
      walletApp: { type: String, default: '' },
      connectedAt: { type: Date, default: null },
      lastSeenAt: { type: Date, default: null },
      proofVerifiedAt: { type: Date, default: null },
      proofPublicKey: { type: String, default: '' }
    },
    pendingReferralIdentifier: { type: String, default: '' },
    referralMessageConsent: { type: String, enum: ['unset', 'granted', 'denied'], default: 'unset' },
    referralMessageConsentAt: { type: Date, default: null },
    referralMessageConsentVersion: { type: String, default: '' },
    botReminderEnabled: { type: Boolean, default: true },
    language: { type: String, enum: ['fa', 'ps', 'en'], default: 'fa' },
    isBanned: { type: Boolean, default: false },
    // اگر تلگرام 403 بدهد (ربات بلاک شده یا حساب غیرفعال است)، از ارسال‌های بعدی حذف می‌شود.
    telegramBlockedAt: { type: Date, default: null },
    // آخرین باری که یادآوری ورود روزانه برایش ارسال شد (برای جلوگیری از ارسال تکراری در همان روز)
    lastReminderSentAt: { type: Date, default: null },
    // آخرین payloadای که برای آن welcome خودکار از startapp/auth ارسال شده است.
    lastAutoWelcomeKey: { type: String, default: '' },
    // Atomic one-time guard for the dedicated welcome sent after a referral /start.
    referralWelcomeSentAt: { type: Date, default: null }
  },
  { timestamps: true }
);

userSchema.index({ isBanned: 1, points: -1 });
userSchema.index({ isBanned: 1, createdAt: -1 });
userSchema.index({ referralRiskScore: -1, createdAt: -1 });
userSchema.index({ referredBy: 1, createdAt: -1 });
userSchema.index({ referredBy: 1, referralEligibilityStatus: 1, createdAt: -1 });
userSchema.index({ isBanned: 1, telegramBlockedAt: 1 });
userSchema.index({ lastCheckIn: 1, streak: 1, isBanned: 1, telegramBlockedAt: 1, referralMessageConsent: 1 });

module.exports = mongoose.model('User', userSchema);
