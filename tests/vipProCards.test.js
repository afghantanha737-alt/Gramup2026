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
assert.match(renderer, /proTitleMarkup[\s\S]*vipProMinerTitleType/);
assert.match(renderer, /const proBadgeIcon[\s\S]*<svg viewBox=/);
for (const filename of ['neon', 'sapphire', 'emerald']) {
  assert.ok(css.includes(`vipProMinerCard--${filename}`), `${filename} visual palette exists`);
}
assert.match(renderer, /vipProMinerFallback/, 'Pro cards use a lightweight fallback instead of artwork');
assert.doesNotMatch(renderer, /vip-pro-[^"'`]+\.webp|miners\/[^"'`]+\.(?:png|webp)/, 'Pro cards contain no image references');
assert.ok(css.includes('vipProMinerCard--platinum'), 'platinum visual palette exists');
assert.match(renderer, /vipProMinerBody[\s\S]*vipProMinerArtwork[\s\S]*vipProMinerStats[\s\S]*vip_plan_duration_label[\s\S]*vip_daily_total_label[\s\S]*vip_plan_cost_label/,
  'the crystal sits left of the duration, daily-income, and cost tiles in reference order');
assert.match(renderer, /vipProMinerRateDaily[\s\S]*formatNumber\(miningDailyRate, 2\)[\s\S]*vipProMinerRateSecond[\s\S]*vipProMinerRateCaption/,
  'the rate ribbon shows live daily and per-second values with its label');
assert.match(renderer, /vipProMinerButtonText[\s\S]*vipProMinerArrow/,
  'the full-width CTA includes its centered label and arrow');
assert.match(renderer, /onclick="purchaseVipPlan\(\$\{planNumber\}\)"/,
  'the CTA retains the existing purchase function');
assert.doesNotMatch(renderer, /vipProMinerTotal|vipProMinerRateTrack/, 'remove the extra total row and progress track absent from the reference');
assert.match(renderer, /activateVip0FreePlan\(\)/, 'free miner activation remains available');
assert.match(renderer, /<article class="vipPlanCard vipPlanCard--\$\{theme\}\$\{ultimateClass\}\$\{spotlightClass\}"/,
  'non-Pro cards keep the existing renderer');
assert.match(css, /\/\* Pro miner cards only:[^*]+\*\//);
assert.match(css, /\.vipProMinerRateCaption/);
assert.match(css, /\.vipProMinerArrow/);
assert.match(css, /Miner list reference layout/);
assert.match(css, /vipProMinerCard \{[\s\S]*grid-template-areas: "icon name duration cost income action"/);
assert.match(themeCss, /html\[data-theme="silver"\] #content \.vipRedesign \.vipProMinerCard/);
assert.match(html, /style\.css\?v=miner_row_20270101_2/);
assert.match(html, /app\.js\?v=miner_row_20270101_2/);
assert.match(html, /theme-selector\.css\?v=original_miner_artwork_20261201_1/);
console.log('PASS — Pro miner cards use current dynamic plan data and purchase flow; Free/Starter/Ultimate paths remain intact.');
