'use strict';

const ReferralRelationship = require('../models/ReferralRelationship');
const User = require('../models/User');
const PointsLedger = require('../models/PointsLedger');
const { recordLedgerRequired } = require('./ledger');
const { withMongoTransaction } = require('./mongoTransaction');
const { enqueuePendingNotification, sendNotificationOnce } = require('./notificationDelivery');
const { botText } = require('./botMessages');
const { REFERRAL_POLICY_VERSION } = require('./referralPolicy');

const STEP_REWARD = 10;
const STEP_DEFINITIONS = Object.freeze({
  bot_started: { step: 1, field: 'botStartedAt', label: 'استارت ربات' },
  wallet_connected: { step: 2, field: 'walletConnectedAt', label: 'اتصال Wallet' },
  free_miner_claimed: { step: 3, field: 'freeMinerClaimedAt', label: 'Free Miner و اولین Claim' }
});

function normalizeStep(step) {
  if (typeof step === 'number' && Number.isInteger(step)) return step;
  const value = String(step || '').trim().toLowerCase();
  return STEP_DEFINITIONS[value]?.step || (['1', '2', '3'].includes(value) ? Number(value) : null);
}

function definitionFor(step) {
  const normalized = normalizeStep(step);
  return Object.values(STEP_DEFINITIONS).find(definition => definition.step === normalized) || null;
}

function stepSourceId(relationshipId, step) {
  return `referral-step:${relationshipId}:${step}`;
}

function stepTransactionId(relationshipId, step) {
  return `RSTEP-${relationshipId}-${step}`;
}

function hasClaim(relation, step) {
  return (relation.claimedStepRewards || []).some(item => Number(item.step) === step);
}

async function resolveLean(query) {
  return query && typeof query.lean === 'function' ? query.lean() : query;
}

async function notifyReferralStep({ relationshipId, step, now = new Date(), notificationDelivery = {} }) {
  const definition = definitionFor(step);
  if (!definition || !relationshipId || definition.step === 1) return { status: 'invalid_step' };
  const relation = await ReferralRelationship.findById(relationshipId);
  if (!relation || relation.level !== 1) return { status: 'not_found' };
  const notificationField = `step${definition.step}NotifiedAt`;
  if (relation[notificationField]) return { status: 'already_notified' };
  const [referrer, referred] = await Promise.all([
    resolveLean(User.findById(relation.referrerId)),
    resolveLean(User.findById(relation.referredUserId))
  ]);
  if (!referrer || !referred || referrer.referralMessageConsent !== 'granted') return { status: 'skipped' };
  const fullName = [referred.firstName, referred.lastName].filter(Boolean).join(' ') || '—';
  const username = referred.username ? `@${referred.username}` : '—';
  const telegramId = referred.telegramId || '—';
  const language = referrer.language || 'fa';
  const key = definition.step === 2 ? 'referralStepTwo' : 'referralStepThree';
  const text = botText(key, language, fullName, username, telegramId);
  const eventKey = `referral-step:${relation._id}:${definition.step}`;
  const type = 'referral_step';
  await enqueuePendingNotification({ eventKey, type, user: referrer._id, telegramId: referrer.telegramId, text }, notificationDelivery);
  const claimed = await ReferralRelationship.findOneAndUpdate(
    { _id: relation._id, [notificationField]: null },
    { $set: { [notificationField]: now } },
    { new: true }
  );
  if (!claimed) return { status: 'already_notified' };
  try {
    await sendNotificationOnce({ eventKey, type, user: referrer._id, telegramId: referrer.telegramId, text }, notificationDelivery);
  } catch (error) {
    console.warn('Referral step notification failed:', error.message || error);
  }
  return { status: 'queued', eventKey, step: definition.step };
}

async function findDirectRelationship(referredUserId, session) {
  if (typeof ReferralRelationship.findOne !== 'function') return null;
  let query = ReferralRelationship.findOne({ referredUserId, level: 1 });
  if (session) query = query.session(session);
  return query;
}

async function completeReferralStepInSession({ referredUserId, step, session, now = new Date() }) {
  const definition = definitionFor(step);
  if (!definition) return { status: 'invalid_step' };
  const relation = await findDirectRelationship(referredUserId, session);
  if (!relation) return { status: 'not_linked' };
  if (Number(relation.referralPolicyVersion) !== REFERRAL_POLICY_VERSION) {
    return { status: 'legacy_exempt', relationshipId: relation._id };
  }
  if (relation.status !== 'active') return { status: 'restricted', relationshipId: relation._id };

  const normalizedStep = definition.step;
  const alreadyCompleted = Boolean(relation[definition.field]);
  const alreadyClaimed = hasClaim(relation, normalizedStep);
  if (alreadyCompleted) {
    return {
      status: alreadyClaimed ? 'already_claimed' : 'already_completed',
      relationshipId: relation._id,
      step: normalizedStep,
      claimable: !alreadyClaimed
    };
  }

  const legacyStepOnePaid = normalizedStep === 1 && relation.initialRewardStatus === 'paid';
  const claim = legacyStepOnePaid ? {
    step: normalizedStep,
    amount: STEP_REWARD,
    claimedAt: now,
    sourceId: `referral-initial:${referredUserId}`,
    transactionId: relation.initialRewardTransactionId || `RI-${referredUserId}`
  } : null;
  const update = {
    $set: { [definition.field]: now },
    $inc: { completedStepsCount: 1 },
    ...(claim ? { $push: { claimedStepRewards: claim }, $inc: { completedStepsCount: 1, stepRewardsTotal: STEP_REWARD } } : {})
  };
  // Avoid sending two $inc operators when step one is already covered by the
  // legacy initial reward.
  if (!claim) update.$inc = { completedStepsCount: 1 };
  const filter = { _id: relation._id, [definition.field]: null };
  const updated = await ReferralRelationship.findOneAndUpdate(filter, update, { new: true, session, runValidators: true });
  if (!updated) return { status: 'already_completed', relationshipId: relation._id, step: normalizedStep, claimable: !alreadyClaimed };

  let activated = false;
  if (normalizedStep === 3 && updated.completedStepsCount >= 3 && !updated.isActiveReferral) {
    const activatedRelation = await ReferralRelationship.findOneAndUpdate(
      { _id: updated._id, isActiveReferral: false },
      { $set: { isActiveReferral: true } },
      { new: true, session }
    );
    if (activatedRelation) {
      const activeReferrer = await User.findOneAndUpdate(
        { _id: updated.referrerId, activeReferralIds: { $ne: updated.referredUserId } },
        { $addToSet: { activeReferralIds: updated.referredUserId }, $inc: { activeInvitedCount: 1 } },
        { new: true, session }
      );
      if (!activeReferrer) throw new Error('دعوت‌کننده برای فعال‌سازی Referral پیدا نشد.');
      activated = true;
    }
  }

  return {
    status: 'completed',
    relationshipId: updated._id,
    step: normalizedStep,
    claimable: !claim,
    alreadyClaimed: Boolean(claim),
    isActiveReferral: Boolean(updated.isActiveReferral),
    activated
  };
}

async function completeReferralStep(options = {}) {
  if (options.session) return completeReferralStepInSession(options);
  return withMongoTransaction(session => completeReferralStepInSession({ ...options, session }));
}

async function claimReferralStep({ referrerId, relationshipId, step, session, now = new Date() }) {
  const definition = definitionFor(step);
  if (!definition) return { status: 'invalid_step' };
  const normalizedStep = definition.step;
  const sourceId = stepSourceId(relationshipId, normalizedStep);
  const transactionId = stepTransactionId(relationshipId, normalizedStep);
  const relation = await ReferralRelationship.findOneAndUpdate(
    {
      _id: relationshipId,
      referrerId,
      referralPolicyVersion: REFERRAL_POLICY_VERSION,
      [definition.field]: { $ne: null },
      'claimedStepRewards.step': { $ne: normalizedStep }
    },
    {
      $push: { claimedStepRewards: { step: normalizedStep, amount: STEP_REWARD, claimedAt: now, sourceId, transactionId } },
      $inc: { stepRewardsTotal: STEP_REWARD }
    },
    { new: true, session, runValidators: true }
  );
  if (!relation) {
    const existing = await ReferralRelationship.findOne({ _id: relationshipId, referrerId }).session(session).lean();
    if (!existing) return { status: 'not_found' };
    if (!existing[definition.field]) return { status: 'locked' };
    return { status: 'already_claimed', relationshipId: existing._id, step: normalizedStep };
  }
  const updatedReferrer = await User.findOneAndUpdate(
    { _id: referrerId },
    { $inc: { points: STEP_REWARD } },
    { new: true, session }
  );
  if (!updatedReferrer) throw new Error('دعوت‌کننده برای دریافت پاداش Referral پیدا نشد.');
  const ledger = await recordLedgerRequired({
    user: updatedReferrer._id,
    type: 'referral_bonus',
    amount: STEP_REWARD,
    description: `پاداش مرحله ${normalizedStep} Referral: ${definition.label}`,
    balanceAfter: updatedReferrer.points,
    sourceId,
    transactionId,
    sourceUserId: relation.referredUserId,
    recipientUserId: updatedReferrer._id,
    referralLevel: 1,
    session
  });
  if (!ledger.created) throw new Error('Referral step reward was concurrently recorded; transaction aborted.');
  return { status: 'claimed', relationshipId: relation._id, step: normalizedStep, rewardPoints: STEP_REWARD, points: updatedReferrer.points };
}

function serializeRelationship(relation) {
  if (!relation) return null;
  const steps = Object.values(STEP_DEFINITIONS).map(definition => {
    const completedAt = relation[definition.field] || null;
    const claimed = hasClaim(relation, definition.step);
    return {
      step: definition.step,
      key: Object.keys(STEP_DEFINITIONS).find(key => STEP_DEFINITIONS[key] === definition),
      completedAt,
      completed: Boolean(completedAt),
      claimed,
      claimable: Boolean(completedAt) && !claimed,
      rewardPoints: STEP_REWARD
    };
  });
  return {
    relationshipId: String(relation._id),
    referredUserId: String(relation.referredUserId),
    completedStepsCount: Number(relation.completedStepsCount) || steps.filter(step => step.completed).length,
    isActiveReferral: Boolean(relation.isActiveReferral),
    claimedStepRewards: relation.claimedStepRewards || [],
    stepRewardsTotal: Number(relation.stepRewardsTotal) || 0,
    steps
  };
}

module.exports = {
  STEP_REWARD,
  STEP_DEFINITIONS,
  completeReferralStep,
  completeReferralStepInSession,
  claimReferralStep,
  notifyReferralStep,
  serializeRelationship,
  normalizeStep
};
