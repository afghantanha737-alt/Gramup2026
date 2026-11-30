'use strict';
const mongoose = require('mongoose');

const teamBoostMinerSchema = new mongoose.Schema({
  instanceId: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['active', 'completed'], default: 'active', index: true },
  startedAt: { type: Date, required: true, index: true },
  expiresAt: { type: Date, required: true, index: true },
  dailyRate: { type: Number, default: 30, min: 0 },
  totalYield: { type: Number, default: 300, min: 0 },
  lastClaimedAt: { type: Date, default: null },
  accruedTokens: { type: Number, default: 0, min: 0 },
  totalEarned: { type: Number, default: 0, min: 0 },
  claimVersion: { type: Number, default: 0, min: 0 },
  activationBatchId: { type: String, required: true, index: true }
}, { timestamps: true });

teamBoostMinerSchema.index({ userId: 1, status: 1, expiresAt: 1 });
module.exports = mongoose.model('TeamBoostMiner', teamBoostMinerSchema);
