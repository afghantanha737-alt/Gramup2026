'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/css/style.css'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public/css/theme-selector.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const start = app.indexOf('function renderProfileVip()');
const end = app.indexOf('function retryVipPlans', start);
assert.ok(start >= 0 && end > start, 'VIP renderer exists');
const renderer = app.slice(start, end);
assert.match(renderer, /Number\(planNumber\) <= 3 \? "starter" : Number\(planNumber\) <= 7 \? "pro"/);
assert.match(renderer, /const isProPlan = !isFreeVip0 && getPlanCategory\(planNumber\) === "pro"/);
assert.match(renderer, /plan\.displayName \|\| minerDisplayName\(plan\.planNumber\)/, 'existing dynamic plan names remain in use');
for (const filename of ['neon', 'platinum', 'sapphire', 'emerald']) {
  assert.ok(renderer.includes(`vip-pro-${filename}-crystal.webp`), `${filename} art mapping exists`);
  assert.ok(css.includes(`vipProMinerCard--${filename}`), `${filename} visual palette exists`);
}
assert.match(renderer, /vipProMinerStat[\s\S]*displayedDurationDays[\s\S]*upRewardMarkup\(plan\.pricePoints, false\)[\s\S]*dailyIncomePoints/,
  'duration, actual plan price and daily rate are data-driven');
assert.match(renderer, /formatNumber\(miningDailyRate, 2\)[\s\S]*UP\/day[\s\S]*UP\/s/);
assert.match(renderer, /onclick="purchaseVipPlan\(\$\{planNumber\}\)"/);
assert.match(renderer, /activateVip0FreePlan\(\)/, 'free miner activation remains available');
assert.match(renderer, /<article class="vipPlanCard vipPlanCard--\$\{theme\}\$\{spotlightClass\}"/,
  'non-Pro cards keep the existing renderer');
assert.match(css, /\/\* Pro miner cards only:[^*]+\*\//);
assert.match(css, /\.vipProMinerRateTrack/);
assert.match(themeCss, /html\[data-theme="silver"\] #content \.vipRedesign \.vipProMinerCard/);
assert.match(html, /style\.css\?v=pro_crystal_cards_20261201_1/);
assert.match(html, /app\.js\?v=pro_crystal_cards_20261201_1/);
console.log('PASS — Pro miner cards use current dynamic plan data and purchase flow; Free/Starter/Ultimate paths remain intact.');
