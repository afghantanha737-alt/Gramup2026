'use strict';
const mongoose = require('mongoose');

const teamBoostQualificationSchema = new mongoose.Schema({
  referrerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  referredUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  relationshipId: { type: mongoose.Schema.Types.ObjectId, ref: 'ReferralRelationship', required: true },
  referralCreatedAt: { type: Date, required: true, index: true },
  rolloutActivatedAt: { type: Date, required: true },
  channelJoined: { type: Boolean, default: false },
  channelCheckedAt: { type: Date, default: null },
  completedTasksCount: { type: Number, default: 0, min: 0 },
  freeMinerActivatedCount: { type: Number, default: 0, min: 0 },
  claimedCount: { type: Number, default: 0, min: 0 },
  activeDays: { type: [String], default: [] },
  activeDaysCount: { type: Number, default: 0, min: 0 },
  isQualified: { type: Boolean, default: false, index: true },
  qualifiedAt: { type: Date, default: null },
  redeemedForTeamBoost: { type: Boolean, default: false, index: true },
  redeemedAt: { type: Date, default: null },
  redemptionBatchId: { type: String, default: '' }
}, { timestamps: true });

teamBoostQualificationSchema.index({ referrerId: 1, isQualified: 1, redeemedForTeamBoost: 1 });
teamBoostQualificationSchema.index({ referredUserId: 1 }, { unique: true });

module.exports = mongoose.model('TeamBoostQualification', teamBoostQualificationSchema);
