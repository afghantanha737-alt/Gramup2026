'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const ReferralRelationship = require('../models/ReferralRelationship');
const { serializeRelationship, STEP_REWARD, STEP_DEFINITIONS } = require('../utils/referralSteps');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const relationshipSource = read('models/ReferralRelationship.js');
const stepSource = read('utils/referralSteps.js');
const referralRoute = read('routes/referral.js');
const tasksRoute = read('routes/tasks.js');
const sweepSource = read('utils/referralSweep.js');
const appSource = read('public/js/app.js');
const i18nSource = read('public/js/i18n.js');

assert.deepEqual(Object.values(STEP_DEFINITIONS).map(item => item.step), [1, 2, 3]);
assert.equal(STEP_REWARD, 10);
for (const field of ['botStartedAt', 'walletConnectedAt', 'freeMinerClaimedAt', 'completedStepsCount', 'isActiveReferral', 'claimedStepRewards']) {
  assert.match(relationshipSource, new RegExp(field));
}
assert.match(relationshipSource, /stepRewardsTotal: \{ type: Number, default: 0, min: 0, max: 30 \}/);
assert.match(stepSource, /claimedStepRewards\.step.*\$ne/);
assert.match(stepSource, /activeReferralIds: \{ \$ne: updated\.referredUserId \}/);
assert.match(stepSource, /referral-step:\$\{relationshipId\}:\$\{step\}/);
assert.match(referralRoute, /relationshipId.*step/);
assert.match(referralRoute, /referralSteps/);
assert.doesNotMatch(tasksRoute, /activeReferralIds/);
assert.match(sweepSource, /isActiveReferral: true/);
assert.match(appSource, /renderReferralStepProgress/);
assert.match(appSource, /referralStepReward/);
for (const key of ['referral_steps_title', 'referral_step_start', 'referral_step_wallet', 'referral_step_miner', 'referral_step_claimable']) {
  assert.equal((i18nSource.match(new RegExp(`${key}:`, 'g')) || []).length, 3, `${key} must exist in all locales`);
}

const referrerId = new mongoose.Types.ObjectId();
const referredId = new mongoose.Types.ObjectId();
const relation = new ReferralRelationship({
  referrerId,
  referredUserId: referredId,
  level: 1,
  botStartedAt: new Date(),
  walletConnectedAt: new Date(),
  freeMinerClaimedAt: new Date(),
  completedStepsCount: 3,
  isActiveReferral: true,
  stepRewardsTotal: 20,
  claimedStepRewards: [
    { step: 1, amount: 10, sourceId: 'legacy', transactionId: 'legacy-tx' },
    { step: 2, amount: 10, sourceId: 'step-2', transactionId: 'step-2-tx' }
  ]
});
assert.equal(relation.validateSync(), undefined);
const view = serializeRelationship(relation);
assert.equal(view.completedStepsCount, 3);
assert.equal(view.isActiveReferral, true);
assert.equal(view.steps.filter(step => step.completed).length, 3);
assert.equal(view.steps.filter(step => step.claimable).length, 1);
assert.equal(view.steps.find(step => step.step === 3).rewardPoints, 10);
assert.equal(view.stepRewardsTotal, 20);
assert.ok(view.steps.reduce((sum, step) => sum + step.rewardPoints, 0) === 30);

console.log('PASS — Referral v3 stores three independent steps, exposes claimable progress, caps each referral at 30 UP, and isolates active counts from legacy tasks');
