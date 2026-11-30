'use strict';
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
require('../utils/asyncHandler').wrapRouter(router);
const { requireUnifiedAuth } = require('../utils/unifiedAuth');
const { membership } = require('../utils/membership');
const { recordLedgerRequired } = require('../utils/ledger');
const { executeIdempotently } = require('../utils/idempotency');
const User = require('../models/User');
const Settings = require('../models/Settings');
const TeamBoostQualification = require('../models/TeamBoostQualification');
const TeamBoostMiner = require('../models/TeamBoostMiner');
const { featureConfig, refreshQualification, getStatus, accruedForInstance, publicInstance, addDays, newBatchId } = require('../utils/teamBoost');

const auth = requireUnifiedAuth(process.env.BOT_TOKEN);
const errorJson = (res, error) => res.status(error.statusCode || 500).json({ success: false, code: error.code || 'TEAM_BOOST_ERROR', message: error.message || 'Team Boost request failed.' });

router.get('/status', auth, async (req, res) => {
  const status = await getStatus(req.dbUser._id);
  return res.json({ success: true, teamBoost: status });
});

router.post('/qualify/check', auth, async (req, res) => {
  const settings = await Settings.getGlobal();
  const config = featureConfig(settings);
  if (!config.enabled || !config.rolloutActivatedAt) return res.status(409).json({ success: false, code: 'TEAM_BOOST_DISABLED', message: 'Team Boost Miner هنوز فعال نشده است.' });
  const membershipResult = await membership.check(req.dbUser.telegramId, { force: true });
  if (!membershipResult.verified) {
    return res.status(membershipResult.unavailable ? 503 : 403).json({ success: false, code: membershipResult.unavailable ? 'MEMBERSHIP_UNAVAILABLE' : 'CHANNEL_NOT_JOINED', membership: membershipResult, message: membershipResult.unavailable ? 'بررسی عضویت کانال فعلاً در دسترس نیست.' : 'ابتدا در کانال رسمی عضو شوید.' });
  }
  const qualification = await refreshQualification(req.dbUser._id, { settings, channelJoined: true, channelCheckedAt: new Date(), now: new Date() });
  return res.json({ success: true, qualified: Boolean(qualification?.isQualified), qualification: qualification ? { isQualified: qualification.isQualified, channelJoined: Boolean(qualification.channelJoined), walletConnected: Boolean(qualification.walletConnected), freeMinerActivatedCount: qualification.freeMinerActivatedCount, claimedCount: qualification.claimedCount } : null, teamBoost: await getStatus(req.dbUser._id, { settings }) });
});

router.post('/activate', auth, async (req, res) => {
  const count = Math.floor(Number(req.body?.count || 1));
  if (!Number.isInteger(count) || count < 1 || count > 50) return res.status(400).json({ success: false, code: 'INVALID_TEAM_BOOST_COUNT', message: 'تعداد فعال‌سازی نامعتبر است.' });
  try {
    const operation = await executeIdempotently({
      userId: req.dbUser._id, scope: 'team_boost_activate', key: req.get('Idempotency-Key'), body: { count },
      execute: async session => {
        const settings = await Settings.getGlobal();
        const config = featureConfig(settings);
        if (!config.enabled || !config.rolloutActivatedAt) throw Object.assign(new Error('Team Boost Miner هنوز فعال نشده است.'), { code: 'TEAM_BOOST_DISABLED', statusCode: 409 });
        await require('../utils/teamBoost').ensureDirectQualifications(req.dbUser._id, { settings, session });
        const needed = count * config.referralsPerInstance;
        const rows = await TeamBoostQualification.find({ referrerId: req.dbUser._id, isQualified: true, redeemedForTeamBoost: false })
          .sort({ qualifiedAt: 1, _id: 1 }).limit(needed).session(session);
        if (rows.length < needed) throw Object.assign(new Error(`برای فعال‌سازی ${count} ماینر، ${needed - rows.length} دعوت موفق دیگر لازم است.`), { code: 'TEAM_BOOST_CREDITS_INSUFFICIENT', statusCode: 409 });
        const batchId = newBatchId(req.dbUser._id);
        const now = new Date();
        for (const row of rows) {
          const redeemed = await TeamBoostQualification.findOneAndUpdate({ _id: row._id, redeemedForTeamBoost: false }, { $set: { redeemedForTeamBoost: true, redeemedAt: now, redemptionBatchId: batchId } }, { new: true, session });
          if (!redeemed) throw Object.assign(new Error('اعتبار Team Boost هم‌زمان مصرف شد؛ دوباره تلاش کنید.'), { code: 'TEAM_BOOST_ACTIVATION_CONFLICT', statusCode: 409 });
        }
        const instances = [];
        for (let index = 0; index < count; index += 1) {
          const instanceId = `tbm_${crypto.randomBytes(16).toString('hex')}`;
          instances.push(await new TeamBoostMiner({ instanceId, userId: req.dbUser._id, startedAt: now, expiresAt: addDays(now, config.durationDays), dailyRate: config.dailyRate, totalYield: config.dailyRate * config.durationDays, activationBatchId: batchId }).save({ session }));
        }
        return { status: 200, body: { success: true, count, instances: instances.map(instance => publicInstance(instance, now)), batchId }, resourceId: instances[0]?._id };
      }
    });
    return res.status(operation.status).json({ ...operation.body, teamBoost: await getStatus(req.dbUser._id) });
  } catch (error) { return errorJson(res, error); }
});

router.post('/claim', auth, async (req, res) => {
  const requestedIds = Array.isArray(req.body?.instanceIds) ? req.body.instanceIds.map(String).filter(Boolean).slice(0, 50) : null;
  try {
    const operation = await executeIdempotently({
      userId: req.dbUser._id, scope: 'team_boost_claim', key: req.get('Idempotency-Key'), body: { instanceIds: requestedIds || [] },
      execute: async transactionSession => {
        const now = new Date();
        const query = { userId: req.dbUser._id, status: 'active', ...(requestedIds?.length ? { instanceId: { $in: requestedIds } } : {}) };
        const instances = await TeamBoostMiner.find(query).sort({ startedAt: 1 }).limit(50).session(transactionSession);
        let total = 0;
        const claimed = [];
        for (const instance of instances) {
          const amount = accruedForInstance(instance, now);
          if (amount <= 0) continue;
          const nextEarned = Number((Number(instance.totalEarned || 0) + amount).toFixed(6));
          const completed = now >= new Date(instance.expiresAt) || nextEarned >= Number(instance.totalYield || 300);
          const updated = await TeamBoostMiner.findOneAndUpdate({ _id: instance._id, claimVersion: instance.claimVersion, lastClaimedAt: instance.lastClaimedAt || null, status: 'active' }, { $set: { lastClaimedAt: now, accruedTokens: 0, totalEarned: Math.min(Number(instance.totalYield || 300), nextEarned), status: completed ? 'completed' : 'active' }, $inc: { claimVersion: 1 } }, { new: true, session: transactionSession });
          if (!updated) throw Object.assign(new Error('وضعیت ماینر هم‌زمان تغییر کرد؛ دوباره تلاش کنید.'), { code: 'TEAM_BOOST_CLAIM_CONFLICT', statusCode: 409 });
          total += amount;
          claimed.push({ instanceId: instance.instanceId, amount, instance: publicInstance(updated, now) });
        }
        total = Number(total.toFixed(6));
        if (total <= 0) throw Object.assign(new Error('هنوز توکن قابل دریافت برای Team Boost وجود ندارد.'), { code: 'TEAM_BOOST_NO_ACCRUAL', statusCode: 400 });
        const user = await User.findOneAndUpdate({ _id: req.dbUser._id }, { $inc: { points: total, totalMinedPoints: total } }, { new: true, session: transactionSession });
        if (!user) throw Object.assign(new Error('کاربر پیدا نشد.'), { code: 'USER_NOT_FOUND', statusCode: 404 });
        for (const item of claimed) {
          const ledger = await recordLedgerRequired({ user: user._id, type: 'team_boost_claim', currency: 'points', asset: 'UP', amount: item.amount, description: 'Team Boost Miner claim', balanceAfter: user.points, sourceId: `team-boost:${req.dbUser._id}:${item.instanceId}:${operationKey(req)}`, transactionId: `team-boost-claim:${req.dbUser._id}:${item.instanceId}:${operationKey(req)}`, session: transactionSession });
          if (!ledger.created) throw Object.assign(new Error('این Team Boost claim قبلاً ثبت شده است.'), { code: 'TEAM_BOOST_DUPLICATE', statusCode: 409 });
        }
        return { status: 200, body: { success: true, claimedTokens: total, points: user.points, upBalance: user.points, instances: claimed }, resourceId: user._id };
      }
    });
    return res.status(operation.status).json({ ...operation.body, teamBoost: await getStatus(req.dbUser._id) });
  } catch (error) { return errorJson(res, error); }
});

function operationKey(req) { return String(req.get('Idempotency-Key') || 'missing'); }
module.exports = router;
