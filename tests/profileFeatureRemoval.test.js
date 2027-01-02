'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = relative => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');
const app = read('public/js/app.js');
const i18n = read('public/js/i18n.js');
const styles = read('public/css/style.css');
const appInfo = read('routes/appInfo.js');

// Profile-only Weekly Competition and Community UI/hydration must be gone.
for (const forbidden of [
  'openWeeklyCompetition', 'renderWeeklyCompetitionBanner', 'weeklyCompetition',
  'startWeeklyCompetitionCountdown', 'stopWeeklyCompetitionCountdown',
  'weeklyServerOffsetMs', 'profileCommunityPanel', 'profileCommunityRow',
  'hydrateProfileCommunityLinks', 'communityChannelUrl', 'paymentChannelUrl',
  'menu_weekly_competition', 'weekly_competition_', 'weekly_rewards_title',
  'weekly_reward_first', 'weekly_reward_second', 'weekly_reward_third'
]) {
  assert(!app.includes(forbidden), `app.js still contains removed Profile feature reference: ${forbidden}`);
  assert(!styles.includes(forbidden), `style.css still contains removed Profile feature reference: ${forbidden}`);
  assert(!i18n.includes(forbidden), `i18n.js still contains removed Profile feature reference: ${forbidden}`);
}
assert(!/Community channel|Payment channel|data-profile-channel/.test(app));
assert(!/profileCommunity/.test(styles));

// The independent weekly leaderboard remains available, including its API,
// mode selector, translations, and Profile list entry.
assert.match(app, /\/api\/leaderboard\/weekly/);
assert.match(app, /setLeaderboardMode\('weekly'\)/);
assert.match(app, /weekly_leaderboard_title/);
assert.match(app, /leaderboard_weekly/);
assert.match(app, /setProfileView\('leaderboard'\)/);
assert.match(styles, /\.profileLeaderboardView/);
for (const key of ['weekly_leaderboard_title', 'leaderboard_weekly', 'leaderboard_all_time']) {
  assert(i18n.includes(key), `i18n.js must retain shared leaderboard translation ${key}`);
}
for (const label of ['Weekly leaderboard reward', 'پاداش جدول هفتگی', 'د اونیز غوره لیست انعام']) {
  assert(i18n.includes(label), `i18n.js must retain neutral localized history label: ${label}`);
}

// Preserve the separate Wallet payout-channel data used outside Profile.
assert.match(appInfo, /payoutChannelUrl,/);
assert.match(appInfo, /payoutChannelUsername:/);
assert.doesNotMatch(appInfo, /communityChannelUrl|paymentChannelUrl|getPublicChannelLinks/);

console.log('Profile feature removal and shared leaderboard regression tests passed');
