'use strict';

const crypto = require('crypto');
const User = require('../models/User');
const Settings = require('../models/Settings');
const ReferralRelationship = require('../models/ReferralRelationship');
const { withMongoTransaction } = require('./mongoTransaction');
const notificationDelivery = require('./notificationDelivery');
const { completeReferralStepInSession } = require('./referralSteps');
const { REFERRAL_POLICY_VERSION, REFERRAL_POLICY_EFFECTIVE_AT } = require('./referralPolicy');
const {
  DEFAULT_REFERRAL_LEVEL_RATES,
  DEFAULT_REFERRAL_INITIAL_REWARD_POINTS,
  ELIGIBLE_ORIGINAL_EARN_TYPES,
  normalizeReferralRates,
  createMiniAppReferralLink,
  referralIdentifierQuery,
  calculateReferralCommission,
  reviewStatusOf
} = require('./referralCore');

const DEFAULT_REFERRAL_WELCOME_REWARD_POINTS = 5;

// Compatibility helper for the retired Growth Phase 2 contract. The live
// referral ledger continues to use integer-point calculateReferralCommission;
// this helper is intentionally not used by payment or commission flows.
function calculateMiningCommissionAmount(claimAmount, ratePercent) {
  const amount = Number(claimAmount);
  const rate = Number(ratePercent);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) return 0;
  return Math.floor(amount * rate) / 100;
}

function sessionQuery(query, session) {
  return session ? query.session(session) : query;
}

function safeRates(settings) {
  try { return normalizeReferralRates(settings?.referralLevelRates); }
  catch { return [...DEFAULT_REFERRAL_LEVEL_RATES]; }
}

function referralDiagnostic(stage, details = {}) {
  if (process.env.NODE_ENV !== 'test') return;
  console.info('[REFERRAL_DIAGNOSTIC]', JSON.stringify({ stage, ...details }));
}

async function getReferralSettings(session) {
  let query = Settings.findOne({ key: 'global' });
  if (session) query = query.session(session);
  const settings = await query;
  return {
    // The current policy has no percentage or multi-level commission path.
    rates: [1],
    // Exact current policy: each newly linked eligible direct invite credits 10 Points.
    // The persisted setting is intentionally not read, so stale admin values cannot alter it.
    initialRewardPoints: DEFAULT_REFERRAL_INITIAL_REWARD_POINTS,
    welcomeRewardPoints: Number.isSafeInteger(Number(settings?.referralWelcomeRewardPoints))
      ? Math.max(0, Number(settings.referralWelcomeRewardPoints))
      : DEFAULT_REFERRAL_WELCOME_REWARD_POINTS
  };
}

function deterministicTransactionId(prefix, stableId) {
  return `${prefix}-${crypto.createHash('sha256').update(String(stableId)).digest('hex')}`;
}

function referralNotificationText(notification) {
  return require('./botMessages').botText(
    'referralStepOne',
    notification.language,
    notification.referredFullName,
    notification.referredUsername,
    notification.referredTelegramId,
    notification.rewardPoints
  );
}

function relationStatus(users) {
  const statuses = users.map(reviewStatusOf);
  if (statuses.includes('blocked')) return 'blocked';
  for (const value of ['fraud_review', 'restricted', 'under_review']) {
    if (statuses.includes(value)) return value;
  }
  return 'active';
}

async function createOrUpdateRelationship({ referrerId, referredUserId, level, status, source, session, initialRewardStatus, welcomeRewardStatus }) {
  const update = {
    $set: { level, status, statusReason: status === 'active' ? '' : status, source, referralPolicyVersion: REFERRAL_POLICY_VERSION },
    $setOnInsert: {
      referrerId,
      referredUserId,
      ...(initialRewardStatus ? { initialRewardStatus } : {}),
      ...(welcomeRewardStatus ? { welcomeRewardStatus } : {})
    }
  };
  return ReferralRelationship.findOneAndUpdate(
    { referrerId, referredUserId },
    update,
    { upsert: true, new: true, setDefaultsOnInsert: true, session }
  );
}

/**
 * Attaches a referred user exactly once. Only a newly-created parent-child link can
 * unlock the one-time initial reward; pre-existing links are marked legacy-exempt.
 */
async function linkReferral({ referredUserId, referrerId, riskScore = 0, riskFlags = [], source = 'signup' }, dependencies = {}) {
  if (!referredUserId || !referrerId || String(referredUserId) === String(referrerId)) return { linked: false, reason: 'invalid_link' };
  const deliveryApi = dependencies.notificationDelivery || notificationDelivery;

  const result = await withMongoTransaction(async session => {
    let invitee = await sessionQuery(User.findById(referredUserId), session);
    const referrer = await sessionQuery(User.findById(referrerId), session);
    if (!invitee || !referrer || referrer.isBanned) return { linked: false, reason: 'invalid_referrer' };
    if (!invitee.createdAt || new Date(invitee.createdAt) < REFERRAL_POLICY_EFFECTIVE_AT) {
      return { linked: false, reason: 'legacy_exempt' };
    }
    if (invitee.referredBy && String(invitee.referredBy) !== String(referrer._id)) return { linked: false, reason: 'already_linked' };

    let cycleCursor = referrer;
    const cycleSeen = new Set();
    for (let depth = 0; cycleCursor && depth < 100; depth += 1) {
      if (String(cycleCursor._id) === String(invitee._id)) return { linked: false, reason: 'referral_cycle' };
      if (!cycleCursor.referredBy || cycleSeen.has(String(cycleCursor._id))) break;
      cycleSeen.add(String(cycleCursor._id));
      cycleCursor = await sessionQuery(User.findById(cycleCursor.referredBy).select('_id referredBy'), session);
    }

    let linkedNow = false;
    if (!invitee.referredBy) {
      invitee = await User.findOneAndUpdate(
        { _id: invitee._id, referredBy: null },
        { $set: {
          referredBy: referrer._id,
          referralInitialRewardEligible: false,
          referralPolicyVersion: REFERRAL_POLICY_VERSION,
          referralRiskScore: Math.max(0, Number(riskScore) || 0),
          referralRiskFlags: Array.isArray(riskFlags) ? riskFlags : []
        } },
        { new: true, session }
      );
      if (!invitee) return { linked: false, reason: 'concurrent_link' };
      linkedNow = true;
      await User.updateOne({ _id: referrer._id }, { $inc: { invitedCount: 1 } }, { session });
    }

    const { rates, initialRewardPoints, welcomeRewardPoints } = await getReferralSettings(session);
    let currentAncestor = referrer;
    const relationshipPath = [invitee];
    const seen = new Set([String(invitee._id)]);
    let directRelationship = null;
    for (let level = 1; level <= rates.length && currentAncestor; level += 1) {
      const ancestorId = String(currentAncestor._id);
      if (seen.has(ancestorId)) break;
      seen.add(ancestorId);
      relationshipPath.push(currentAncestor);
      const chainStatus = relationStatus(relationshipPath);
      const relationship = await createOrUpdateRelationship({
        referrerId: currentAncestor._id,
        referredUserId: invitee._id,
        level,
        status: chainStatus,
        source,
        session,
        initialRewardStatus: 'legacy_exempt',
        welcomeRewardStatus: 'legacy_exempt'
      });
      if (level === 1) directRelationship = relationship;
      if (!currentAncestor.referredBy) break;
      currentAncestor = await sessionQuery(User.findById(currentAncestor.referredBy).select('_id referredBy isBanned accountReviewStatus referralRiskBlocked referralRiskScore'), session);
    }

    let initialPaid = false;
    let initialCreditCreated = false;
    let welcomePaid = false;
    let welcomeCreditCreated = false;
    referralDiagnostic('relationship_registered', {
      directRelationshipStatus: directRelationship?.status || null,
      initialRewardStatus: directRelationship?.initialRewardStatus || null
    });
    const paymentGateReasons = [];
    if (!invitee.referralInitialRewardEligible) paymentGateReasons.push('referralInitialRewardEligible_false');
    if (!directRelationship) paymentGateReasons.push('directRelationship_missing');
    else if (directRelationship.status !== 'active') paymentGateReasons.push(`directRelationship_status_${directRelationship.status || 'missing'}`);
    referralDiagnostic('payment_gate', {
      referralInitialRewardEligible: Boolean(invitee.referralInitialRewardEligible),
      directRelationshipStatus: directRelationship?.status || null,
      initialRewardPoints,
      referralRiskScore: Number(invitee.referralRiskScore) || 0,
      referralRiskFlags: Array.isArray(invitee.referralRiskFlags) ? invitee.referralRiskFlags : [],
      accountReviewStatus: invitee.accountReviewStatus || 'normal',
      isBanned: Boolean(invitee.isBanned),
      referralRiskBlocked: Boolean(invitee.referralRiskBlocked),
      referrerAccountReviewStatus: referrer.accountReviewStatus || 'normal',
      referrerIsBanned: Boolean(referrer.isBanned),
      referrerReferralRiskBlocked: Boolean(referrer.referralRiskBlocked),
      referrerReferralRiskScore: Number(referrer.referralRiskScore) || 0,
      initialRewardStatus: directRelationship?.initialRewardStatus || null,
      paymentGatePassed: paymentGateReasons.length === 0,
      paymentGateReasons
    });
    if (false && invitee.referralInitialRewardEligible && directRelationship?.status === 'active') {
      const claimed = await User.findOneAndUpdate(
        { _id: invitee._id, referredBy: referrer._id, referralInitialRewardEligible: true },
        { $set: { referralInitialRewardEligible: false } },
        { new: true, session }
      );
      referralDiagnostic('claim', { result: claimed ? 'claimed' : 'null' });
      if (claimed) {
        const sourceId = `referral-initial:${invitee._id}`;
        if (initialRewardPoints > 0) {
          const PointsLedger = require('../models/PointsLedger');
          const existingLedger = await sessionQuery(PointsLedger.findOne({ sourceId }).select('_id'), session);
          if (!existingLedger) {
            const updatedReferrer = await User.findByIdAndUpdate(
              referrer._id,
              { $inc: { points: initialRewardPoints } },
              { new: true, session }
            );
            if (!updatedReferrer) throw new Error('دعوت‌کننده برای پاداش اولیه Referral پیدا نشد.');
            referralDiagnostic('points_update', { applied: true });
            const { recordLedgerRequired } = require('./ledger');
            const ledgerResult = await recordLedgerRequired({
              user: updatedReferrer._id,
              type: 'referral_initial',
              amount: initialRewardPoints,
              description: `پاداش اولیه دعوت کاربر ${invitee._id}`,
              balanceAfter: updatedReferrer.points,
              sourceId,
              transactionId: deterministicTransactionId('RI', invitee._id),
              referralLevel: 1,
              sourceUserId: invitee._id,
              recipientUserId: updatedReferrer._id,
              session
            });
            referralDiagnostic('ledger', { created: Boolean(ledgerResult.created) });
            if (!ledgerResult.created) {
              const error = new Error('Referral initial reward was concurrently recorded; abort to preserve idempotency.');
              error.code = 'REFERRAL_INITIAL_DUPLICATE_RACE';
              throw error;
            }
            initialCreditCreated = true;
          }
        }
        if (directRelationship) {
          directRelationship.initialRewardStatus = 'paid';
          directRelationship.initialRewardTransactionId = deterministicTransactionId('RI', invitee._id);
          await directRelationship.save({ session });
        }
        initialPaid = true;
      }
    }

    // The invitee welcome credit is separate from the inviter's fixed +10 and
    // is not an eligible original earning for downstream commissions.
    if (false && linkedNow && directRelationship?.status === 'active' && directRelationship.welcomeRewardStatus === 'pending') {
      const welcomeSourceId = `referral-welcome:${invitee._id}`;
      const welcomeTransactionId = deterministicTransactionId('RW', invitee._id);
      const welcomeClaim = await ReferralRelationship.findOneAndUpdate(
        { _id: directRelationship._id, referrerId: referrer._id, referredUserId: invitee._id, welcomeRewardStatus: 'pending' },
        { $set: {
          status: directRelationship.status,
          welcomeRewardStatus: 'paid',
          welcomeRewardTransactionId: welcomeTransactionId
        } },
        { new: true, session }
      );
      if (welcomeClaim) {
        if (welcomeRewardPoints > 0) {
          const PointsLedger = require('../models/PointsLedger');
          const existingLedger = await sessionQuery(PointsLedger.findOne({ sourceId: welcomeSourceId }).select('_id'), session);
          if (!existingLedger) {
            const updatedInvitee = await User.findByIdAndUpdate(
              invitee._id,
              { $inc: { points: welcomeRewardPoints } },
              { new: true, session }
            );
            if (!updatedInvitee) throw new Error('دریافت‌کننده برای پاداش خوش‌آمدگویی Referral پیدا نشد.');
            const { recordLedgerRequired } = require('./ledger');
            const ledgerResult = await recordLedgerRequired({
              user: updatedInvitee._id,
              type: 'referral_welcome',
              amount: welcomeRewardPoints,
              description: `پاداش خوش‌آمدگویی دعوت توسط کاربر ${referrer._id}`,
              balanceAfter: updatedInvitee.points,
              sourceId: welcomeSourceId,
              transactionId: welcomeTransactionId,
              sourceUserId: referrer._id,
              recipientUserId: updatedInvitee._id,
              session
            });
            if (!ledgerResult.created) {
              const error = new Error('Referral welcome reward was concurrently recorded; abort to preserve idempotency.');
              error.code = 'REFERRAL_WELCOME_DUPLICATE_RACE';
              throw error;
            }
            welcomeCreditCreated = true;
          }
        }
        directRelationship.welcomeRewardStatus = 'paid';
        directRelationship.welcomeRewardTransactionId = welcomeTransactionId;
        if (typeof directRelationship.save === 'function') await directRelationship.save({ session });
        welcomePaid = true;
      }
    }

    referralDiagnostic('transaction_work_complete', {
      initialPaid,
      welcomePaid,
      initialRewardStatus: directRelationship?.initialRewardStatus || null,
      welcomeRewardStatus: directRelationship?.welcomeRewardStatus || null,
      referralInitialRewardEligible: Boolean(invitee.referralInitialRewardEligible)
    });

    if (directRelationship && !invitee.referralInitialRewardEligible && !linkedNow && directRelationship.initialRewardStatus !== 'paid') {
      directRelationship.initialRewardStatus = 'legacy_exempt';
      await directRelationship.save({ session });
    }

    // The Telegram /start is the first step of the new direct-referral flow.
    // The legacy initial +10, when already paid above, is adopted as this
    // step's one-time reward instead of crediting the inviter a second time.
    if (directRelationship?.level === 1 && directRelationship.status === 'active') {
      await completeReferralStepInSession({
        referredUserId: invitee._id,
        step: 'bot_started',
        session
      });
    }

    // Claim the stage-one notification marker atomically. The outbox row is
    // created in this transaction, while Telegram delivery remains best effort
    // after commit and can be retried independently.
    const stepOneNotificationClaim = initialCreditCreated && initialPaid && directRelationship
      ? (directRelationship._id
        ? await ReferralRelationship.findOneAndUpdate(
          { _id: directRelationship._id, level: 1, step1NotifiedAt: null },
          { $set: { step1NotifiedAt: new Date() } },
          { new: true, session }
        )
        : directRelationship)
      : null;
    const stepOneEventId = directRelationship?._id || invitee._id;

    const referredFullName = [invitee.firstName, invitee.lastName].filter(Boolean).join(' ') || '—';
    const referredUsername = invitee.username ? `@${invitee.username}` : '—';
    const referredName = referredUsername !== '—' ? referredUsername : referredFullName;
    const result = {
      linked: linkedNow || Boolean(invitee.referredBy),
      created: linkedNow,
      initialPaid,
      welcomePaid,
      welcomeRewardPoints: welcomeCreditCreated ? welcomeRewardPoints : 0,
      referrerId: referrer._id,
      referredUserId: invitee._id,
      notification: Boolean(stepOneNotificationClaim) && Number(initialRewardPoints) === 10
        && referrer.referralMessageConsent === 'granted' ? {
        eventKey: `referral-step:${stepOneEventId}:1`,
        type: directRelationship?._id ? 'referral_step' : 'referral_initial',
        user: referrer._id,
        telegramId: referrer.telegramId,
        language: referrer.language,
        referredName,
        referredFullName,
        referredUsername,
        referredTelegramId: invitee.telegramId || '—',
        rewardPoints: initialRewardPoints,
        referralLevel: 1,
        commissionRatePercent: rates[0] || 10,
        referralLevelRates: rates.slice(0, 4),
        eligibleIncomeTypes: [...ELIGIBLE_ORIGINAL_EARN_TYPES],
        replyMarkup: (() => {
          const link = createMiniAppReferralLink(process.env.BOT_USERNAME, referrer.telegramId);
          const language = String(referrer.language || 'fa');
          return link ? { inline_keyboard: [[{ text: language === 'en' ? 'Invite friends' : language === 'ps' ? 'ملګري راوبلئ' : 'دعوت دوستان', url: link }]] } : null;
        })(),
        registeredAt: new Date()
      } : null
    };
    if (result.notification) {
      result.notification.text = referralNotificationText(result.notification);
      // This helper is deliberately optional for older unit-test doubles that
      // only mock sendNotificationOnce. Production always has the outbox helper.
      if (typeof deliveryApi.enqueuePendingNotification === 'function') {
        await deliveryApi.enqueuePendingNotification({
          eventKey: result.notification.eventKey,
          type: result.notification.type,
          user: result.notification.user,
          telegramId: result.notification.telegramId,
          text: result.notification.text,
          replyMarkup: result.notification.replyMarkup,
          session
        });
      }
    }
    return result;
  });

  referralDiagnostic('commit', { committed: true, initialPaid: Boolean(result.initialPaid) });

  if (result.notification) {
    referralDiagnostic('notification_trigger', { triggered: true });
    const notification = result.notification;
    try {
      const delivery = await deliveryApi.sendNotificationOnce({
        eventKey: notification.eventKey,
        type: notification.type,
        user: notification.user,
        telegramId: notification.telegramId,
        text: notification.text,
        replyMarkup: notification.replyMarkup
      });
      referralDiagnostic('notification_delivery', {
        status: delivery?.status || 'unknown',
        eventKey: notification.eventKey
      });
    } catch (error) {
      referralDiagnostic('notification_delivery', {
        status: 'failed',
        eventKey: notification.eventKey,
        error: String(error?.message || error).slice(0, 300)
      });
      console.error('Referral notification failed:', error.message || error);
    }
  } else {
    referralDiagnostic('notification_trigger', { triggered: false });
  }

  const { notification, ...publicResult } = result;
  return publicResult;
}

async function findReferrerByIdentifier(identifier, projection = '_id telegramId isBanned signupIpHash') {
  const query = referralIdentifierQuery(identifier);
  if (!query) return null;
  return User.findOne(query).select(projection);
}

async function linkReferralByIdentifier({ referredUserId, identifier, riskScore = 0, riskFlags = [], source = 'signup' }) {
  const query = referralIdentifierQuery(identifier);
  if (!query) return { linked: false, reason: 'invalid_referral_identifier' };
  const referrer = await User.findOne(query).select('_id isBanned');
  if (!referrer || referrer.isBanned || String(referrer._id) === String(referredUserId)) return { linked: false, reason: 'invalid_referrer' };
  return linkReferral({ referredUserId, referrerId: referrer._id, riskScore, riskFlags, source });
}

async function linkReferralByCode(options = {}) {
  return linkReferralByIdentifier({ ...options, identifier: options.identifier || options.referralCode });
}

/** Distributes commission only from the original earning ledger row, never from referral credits. */
async function distributeReferralCommissions(earningEntry, session) {
  // Percentage/commission referrals are retired. Historical ledger rows remain
  // auditable, but no new referral_commission row may ever be created.
  return [];
  /*
  const amount = Number(earningEntry?.amount);
  if (!session || !earningEntry?.user || !Number.isFinite(amount) || amount <= 0 || earningEntry.currency !== 'points') return [];
  const { isEligibleOriginalEarn } = require('./referralCore');
  if (!isEligibleOriginalEarn(earningEntry)) return [];
  if (!earningEntry.sourceId) throw new Error('Qualifying original earnings must have a stable sourceId for referral idempotency.');

  const { rates } = await getReferralSettings(session);
  const origin = await sessionQuery(User.findById(earningEntry.user).select('_id referredBy isBanned accountReviewStatus referralRiskBlocked referralRiskScore createdAt referralEligibilityStatus referralEligibleAt'), session);
  if (!origin || !origin.referredBy) return [];
  // The persisted eligibility flag is the payout gate. It is updated by the
  // task gate and the periodic sweep; a missing/stale flag must fail closed.
  const originEligible = origin.referralEligibilityStatus === 'eligible' && Boolean(origin.referralEligibleAt);
  const paid = [];
  const pathUsers = [origin];
  const seen = new Set([String(origin._id)]);
  let child = origin;
  for (let level = 1; level <= rates.length && child?.referredBy; level += 1) {
    const ancestor = await sessionQuery(User.findById(child.referredBy).select('_id telegramId referredBy isBanned accountReviewStatus referralRiskBlocked referralRiskScore referralMessageConsent telegramBlockedAt language'), session);
    if (!ancestor || seen.has(String(ancestor._id))) break;
    seen.add(String(ancestor._id));
    pathUsers.push(ancestor);

    const status = relationStatus(pathUsers) === 'active' && originEligible ? 'active' : 'under_review';
    await createOrUpdateRelationship({
      referrerId: ancestor._id,
      referredUserId: origin._id,
      level,
      status,
      source: 'earning',
      session
    });

    const points = calculateReferralCommission(amount, rates[level - 1]);
    if (status === 'active' && points > 0) {
      const sourceId = `referral-commission:${earningEntry.sourceId}:recipient:${ancestor._id}:level:${level}`;
      const existing = await sessionQuery(require('../models/PointsLedger').findOne({ sourceId }).select('_id'), session);
      if (!existing) {
        const updatedReferrer = await User.findByIdAndUpdate(ancestor._id, { $inc: { points } }, { new: true, session });
        if (!updatedReferrer) throw new Error('دریافت‌کننده‌ی کمیسیون Referral پیدا نشد.');
        const transactionId = deterministicTransactionId('RC', sourceId);
        const { recordLedgerRequired } = require('./ledger');
        const ledgerResult = await recordLedgerRequired({
          user: ancestor._id,
          type: 'referral_commission',
          amount: points,
          description: `کمیسیون Referral سطح ${level} از کاربر ${origin._id}`,
          balanceAfter: updatedReferrer.points,
          sourceId,
          transactionId,
          referralLevel: level,
          sourceUserId: origin._id,
          recipientUserId: ancestor._id,
          commissionRatePercent: rates[level - 1],
          earningTransactionId: earningEntry.transactionId || earningEntry.sourceId,
          session
        });
        if (!ledgerResult.created) {
          const error = new Error('Referral commission was concurrently recorded; abort to preserve idempotency.');
          error.code = 'REFERRAL_COMMISSION_DUPLICATE_RACE';
          throw error;
        }
        // Continuous commissions remain fully credited and journaled, but do
        // not create Telegram notifications. Only the one-time referral
        // signup notification in linkReferral() is user-facing.
        paid.push({ level, recipientId: ancestor._id, amount: points, transactionId });
      }
    }
    child = ancestor;
  }
  return paid;
  */
}

module.exports = {
  DEFAULT_REFERRAL_WELCOME_REWARD_POINTS,
  calculateMiningCommissionAmount,
  linkReferral,
  findReferrerByIdentifier,
  linkReferralByIdentifier,
  linkReferralByCode,
  distributeReferralCommissions,
  deterministicTransactionId
};
