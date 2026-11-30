'use strict';

const crypto = require('crypto');
const User = require('../models/User');
const Settings = require('../models/Settings');
const ReferralRelationship = require('../models/ReferralRelationship');
const TaskCompletion = require('../models/TaskCompletion');
const VipSubscription = require('../models/VipSubscription');
const PointsLedger = require('../models/PointsLedger');
const TeamBoostQualification = require('../models/TeamBoostQualification');
const TeamBoostActivityDay = require('../models/TeamBoostActivityDay');

const DEFAULTS = Object.freeze({ dailyRate: 30, durationDays: 10, referralsPerInstance: 10 });
const DAY_MS = 86400000;

function utcDayKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  return new Date(new Date(date).getTime() + Number(days) * DAY_MS);
}

function featureConfig(settings) {
  return {
    enabled: settings?.teamBoostEnabled === true,
    rolloutActivatedAt: settings?.teamBoostRolloutActivatedAt ? new Date(settings.teamBoostRolloutActivatedAt) : null,
    dailyRate: DEFAULTS.dailyRate,
    durationDays: DEFAULTS.durationDays,
    referralsPerInstance: DEFAULTS.referralsPerInstance
  };
}

function eligibleRelationship(relationship, config) {
  if (!relationship || Number(relationship.level) !== 1) return false;
  if (!['active'].includes(String(relationship.status))) return false;
  const created = new Date(relationship.createdAt).getTime();
  const rollout = config.rolloutActivatedAt?.getTime();
  return config.enabled && Number.isFinite(created) && Number.isFinite(rollout) && created >= rollout;
}

async function recordActivityDay(userId, options = {}) {
  const dayKey = utcDayKey(options.now || new Date());
  if (!dayKey) return null;
  try {
    return await TeamBoostActivityDay.findOneAndUpdate(
      { userId, dayKey },
      { $setOnInsert: { userId, dayKey, source: String(options.source || 'activity') } },
      { upsert: true, new: true, setDefaultsOnInsert: true, session: options.session }
    );
  } catch (error) {
    if (error?.code === 11000) return TeamBoostActivityDay.findOne({ userId, dayKey }).session(options.session || null);
    throw error;
  }
}

async function checklistFor(userId, options = {}) {
  const session = options.session;
  const [taskCount, freeMiner, claimCount, activityDays] = await Promise.all([
    TaskCompletion.countDocuments({ user: userId, status: 'approved' }).session(session || null),
    VipSubscription.exists({ user: userId, planNumber: 0 }).session(session || null),
    PointsLedger.exists({ user: userId, currency: 'points', type: 'mining_claim', amount: { $gt: 0 } }).session(session || null),
    TeamBoostActivityDay.find({ userId }).select('dayKey').session(session || null).lean()
  ]);
  return {
    completedTasksCount: Number(taskCount) || 0,
    freeMinerActivatedCount: freeMiner ? 1 : 0,
    claimedCount: claimCount ? 1 : 0,
    activeDays: activityDays.map(row => row.dayKey).filter(Boolean).sort(),
    activeDaysCount: activityDays.length
  };
}

async function refreshQualification(referredUserId, options = {}) {
  const session = options.session;
  const settings = options.settings || await Settings.getGlobal();
  const config = featureConfig(settings);
  const relationship = await ReferralRelationship.findOne({ referredUserId, level: 1 }).session(session || null);
  if (!relationship || !config.rolloutActivatedAt || !eligibleRelationship(relationship, config)) return null;
  const checklist = await checklistFor(referredUserId, options);
  const existing = await TeamBoostQualification.findOne({ referredUserId }).session(session || null);
  const channelJoined = options.channelJoined === true ? true : Boolean(existing?.channelJoined);
  const qualifies = channelJoined && checklist.completedTasksCount >= 2
    && checklist.freeMinerActivatedCount >= 1 && checklist.claimedCount >= 1 && checklist.activeDaysCount >= 3;
  const update = {
    $set: {
      referrerId: relationship.referrerId,
      referredUserId,
      relationshipId: relationship._id,
      referralCreatedAt: relationship.createdAt,
      rolloutActivatedAt: config.rolloutActivatedAt,
      channelJoined,
      ...(options.channelCheckedAt ? { channelCheckedAt: options.channelCheckedAt } : {}),
      completedTasksCount: checklist.completedTasksCount,
      freeMinerActivatedCount: checklist.freeMinerActivatedCount,
      claimedCount: checklist.claimedCount,
      activeDays: checklist.activeDays,
      activeDaysCount: checklist.activeDaysCount
    },
    $setOnInsert: { isQualified: false, redeemedForTeamBoost: false }
  };
  if (qualifies && !existing?.isQualified) {
    update.$set.isQualified = true;
    update.$set.qualifiedAt = options.now || new Date();
  }
  const result = await TeamBoostQualification.findOneAndUpdate(
    { referredUserId }, update, { upsert: true, new: true, setDefaultsOnInsert: true, session }
  );
  return result;
}

async function ensureDirectQualifications(referrerId, options = {}) {
  const settings = options.settings || await Settings.getGlobal();
  const config = featureConfig(settings);
  if (!config.enabled || !config.rolloutActivatedAt) return [];
  const relationships = await ReferralRelationship.find({ referrerId, level: 1, status: 'active', createdAt: { $gte: config.rolloutActivatedAt } })
    .select('_id referredUserId').session(options.session || null).lean();
  const rows = [];
  for (const relationship of relationships) {
    const row = await refreshQualification(relationship.referredUserId, options);
    if (row) rows.push(row);
  }
  return rows;
}

async function getStatus(userId, options = {}) {
  const settings = options.settings || await Settings.getGlobal();
  const config = featureConfig(settings);
  const rows = await ensureDirectQualifications(userId, { ...options, settings });
  const qualifications = rows.length ? rows : await TeamBoostQualification.find({ referrerId: userId }).sort({ qualifiedAt: 1, createdAt: 1 }).lean();
  const qualified = qualifications.filter(row => row.isQualified);
  const unredeemed = qualified.filter(row => !row.redeemedForTeamBoost).length;
  const availableActivations = Math.floor(unredeemed / config.referralsPerInstance);
  const progress = unredeemed % config.referralsPerInstance;
  const TeamBoostMiner = require('../models/TeamBoostMiner');
  const instances = await TeamBoostMiner.find({ userId }).sort({ startedAt: -1 }).lean();
  const now = options.now || new Date();
  return {
    enabled: config.enabled && Boolean(config.rolloutActivatedAt),
    rolloutActivatedAt: config.rolloutActivatedAt?.toISOString() || null,
    dailyRate: config.dailyRate,
    durationDays: config.durationDays,
    referralsPerInstance: config.referralsPerInstance,
    qualifiedCount: qualified.length,
    redeemedCount: qualified.length - unredeemed,
    availableActivations,
    progressToNext: progress,
    progressTotal: config.referralsPerInstance,
    qualifications: qualifications.map(row => ({
      id: String(row._id), isQualified: Boolean(row.isQualified), redeemedForTeamBoost: Boolean(row.redeemedForTeamBoost),
      channelJoined: Boolean(row.channelJoined), completedTasksCount: Number(row.completedTasksCount) || 0,
      freeMinerActivatedCount: Number(row.freeMinerActivatedCount) || 0, claimedCount: Number(row.claimedCount) || 0,
      activeDaysCount: Number(row.activeDaysCount) || 0, qualifiedAt: row.qualifiedAt || null
    })),
    instances: instances.map(instance => publicInstance(instance, now)),
    serverNow: now.toISOString()
  };
}

function accruedForInstance(instance, now = new Date()) {
  const start = new Date(instance.startedAt).getTime();
  const end = new Date(instance.expiresAt).getTime();
  const last = new Date(instance.lastClaimedAt || instance.startedAt).getTime();
  const until = Math.min(new Date(now).getTime(), end);
  const elapsedMs = Math.max(0, until - last);
  const amount = Math.min(Math.max(0, Number(instance.totalYield) || 300) - (Number(instance.totalEarned) || 0), (Number(instance.dailyRate) || 30) * elapsedMs / DAY_MS);
  return Math.max(0, Number(amount.toFixed(6)));
}

function publicInstance(instance, now = new Date()) {
  const accruedTokens = accruedForInstance(instance, now);
  const expiresAt = new Date(instance.expiresAt);
  const remainingSeconds = Math.max(0, Math.ceil((expiresAt.getTime() - new Date(now).getTime()) / 1000));
  return { id: instance.instanceId, status: remainingSeconds > 0 && instance.status === 'active' ? 'active' : 'completed', startedAt: instance.startedAt, expiresAt: instance.expiresAt, dailyRate: instance.dailyRate, totalYield: instance.totalYield, accruedTokens, totalEarned: instance.totalEarned, remainingSeconds };
}

function newBatchId(userId) { return `team-boost:${userId}:${Date.now()}:${crypto.randomBytes(5).toString('hex')}`; }

module.exports = { DEFAULTS, DAY_MS, utcDayKey, featureConfig, eligibleRelationship, recordActivityDay, refreshQualification, ensureDirectQualifications, getStatus, accruedForInstance, publicInstance, addDays, newBatchId };
