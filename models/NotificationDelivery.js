'use strict';

const mongoose = require('mongoose');

const notificationDeliverySchema = new mongoose.Schema({
  eventKey: { type: String, required: true, unique: true, index: true },
  type: { type: String, enum: ['weekly_reward', 'referral_initial', 'referral_step', 'referral_commission', 'daily_checkin', 'daily_streak_warning'], required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  telegramId: { type: String, required: true },
  status: { type: String, enum: ['pending', 'sending', 'sent', 'unknown', 'exhausted'], default: 'pending', index: true },
  attempts: { type: Number, default: 0, min: 0 },
  sendingAt: { type: Date, default: null, index: true },
  sentAt: { type: Date, default: null },
  text: { type: String, default: '', maxlength: 4096 },
  replyMarkup: { type: mongoose.Schema.Types.Mixed, default: null },
  nextAttemptAt: { type: Date, default: null, index: true },
  exhaustedAt: { type: Date, default: null },
  error: { type: String, default: '' }
});

module.exports = mongoose.model('NotificationDelivery', notificationDeliverySchema);
