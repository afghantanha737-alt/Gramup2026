'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/css/style.css'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'public/js/i18n.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');

for (const key of ['team_boost_referrals_label', 'team_boost_daily_label', 'team_boost_duration_label']) {
  assert.equal((i18n.match(new RegExp(`${key}:`, 'g')) || []).length, 3, `${key} must exist in fa, ps and en`);
}

assert.match(app, /class="teamBoostStats"/);
assert.match(app, /class="teamBoostStat"[\s\S]*team_boost_referrals_label/);
assert.match(app, /data\.progressTotal \|\| 10/);
assert.match(app, /data\.durationDays \|\| 10/);
assert.match(css, /\.teamBoostStats/);
assert.match(css, /\.teamBoostStat/);
assert.match(css, /radial-gradient\(circle at 50% 27%/);
assert.match(css, /data-vip-plan="0"/);
assert.match(index, /style\.css\?v=miners_reference_20261201_3/);
assert.match(index, /i18n\.js\?v=i18n_20261201_teamboost_1/);

console.log('PASS — Team Boost Miner uses the Bronze reference layout, three localized facts, team visual, and cache guards');
