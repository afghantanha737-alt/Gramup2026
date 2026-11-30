'use strict';
const mongoose = require('mongoose');

const teamBoostActivityDaySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  dayKey: { type: String, required: true },
  source: { type: String, default: 'activity' }
}, { timestamps: true });

teamBoostActivityDaySchema.index({ userId: 1, dayKey: 1 }, { unique: true });
teamBoostActivityDaySchema.index({ userId: 1, createdAt: -1 });
module.exports = mongoose.model('TeamBoostActivityDay', teamBoostActivityDaySchema);
