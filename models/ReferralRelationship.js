'use strict';
const mongoose = require('mongoose');

const referralStepClaimSchema = new mongoose.Schema({
  step: { type: Number, enum: [1, 2, 3], required: true },
  amount: { type: Number, required: true, min: 0 },
  claimedAt: { type: Date, default: Date.now },
  sourceId: { type: String, required: true },
  transactionId: { type: String, required: true }
}, { _id: false });

const referralRelationshipSchema = new mongoose.Schema({
  referrerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  referredUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  level: { type: Number, required: true, min: 1, max: 10 },
  status: { type: String, enum: ['active', 'under_review', 'restricted', 'fraud_review', 'blocked'], default: 'active', index: true },
  initialRewardStatus: { type: String, enum: ['not_applicable', 'pending', 'paid', 'legacy_exempt'], default: 'not_applicable' },
  initialRewardTransactionId: { type: String, default: '' },
  welcomeRewardStatus: { type: String, enum: ['not_applicable', 'pending', 'paid', 'legacy_exempt'], default: 'not_applicable' },
  welcomeRewardTransactionId: { type: String, default: '' },
  statusReason: { type: String, default: '' },
  source: { type: String, enum: ['signup', 'migration', 'earning'], default: 'signup' },
  // Captured at link time; legacy relationships remain permanently exempt.
  referralPolicyVersion: { type: Number, default: 0, index: true },

  // Referral v3 direct-invite progress. Legacy reward fields remain only for
  // audit compatibility; they are not used by the current payout policy.
  botStartedAt: { type: Date, default: null },
  walletConnectedAt: { type: Date, default: null },
  freeMinerClaimedAt: { type: Date, default: null },
  step1NotifiedAt: { type: Date, default: null },
  step2NotifiedAt: { type: Date, default: null },
  step3NotifiedAt: { type: Date, default: null },
  completedStepsCount: { type: Number, default: 0, min: 0, max: 3 },
  isActiveReferral: { type: Boolean, default: false, index: true },
  stepRewardsTotal: { type: Number, default: 0, min: 0, max: 30 },
  claimedStepRewards: { type: [referralStepClaimSchema], default: [] }
}, { timestamps: true });

referralRelationshipSchema.index({ referrerId: 1, referredUserId: 1 }, { unique: true });
referralRelationshipSchema.index({ referredUserId: 1, level: 1 });
referralRelationshipSchema.index({ referrerId: 1, level: 1, isActiveReferral: 1 });

module.exports = mongoose.model('ReferralRelationship', referralRelationshipSchema);
