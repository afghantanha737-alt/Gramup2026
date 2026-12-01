'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/css/style.css'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'public/js/i18n.js'), 'utf8');
const imagePath = path.join(root, 'public/img/team-boost-team.png');
const helperStart = app.indexOf('function renderVipTeamBoostCard(');
const helperEnd = app.indexOf('\nfunction renderProfileVip()', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'Team Boost renderer must exist before the VIP page renderer');
assert.match(app, /<\/article>\$\{isFreeVip0 \? renderVipTeamBoostCard\(plans\) : ""\}/,
  'Team Boost must appear directly after the free miner card');
assert.match(app, /state\.activeInvitedCount\) \|\| 0/,
  'Team Boost must use the server-backed active/eligible invite count');
assert.match(app, /freePlan\?\.durationDays/,
  'the displayed Team Boost term must use the server-configured free-miner duration');
assert.match(css, /\.vipTeamBoostProgressTrack span\s*\{[^}]*width/);
assert.match(css, /\.vipTeamBoostArt img\s*\{[^}]*object-fit:\s*contain/);

const context = vm.createContext({
  window: {},
  state: { language: 'en', activeInvitedCount: 6 },
  escapeHTML: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
  formatPoints: value => String(Number(value) || 0)
});
context.window.state = context.state;
vm.runInContext(`${i18n}\nglobalThis.__translations = TRANSLATIONS;`, context);
vm.runInContext(app.slice(helperStart, helperEnd), context);

const plans = [{ planNumber: 0, durationDays: 100 }];
context.plans = plans;
context.state.language = 'en';
let html = vm.runInContext('renderVipTeamBoostCard(plans)', context);
assert.match(html, /Team Boost Miner/);
assert.match(html, /img\/team-boost-team\.png\?v=teamboost_20261201_1/);
assert.match(html, /6 \/ 10/);
assert.match(html, /\+30 UP \/ day/);
assert.match(html, /100 Days/);
assert.match(html, /aria-valuenow="6" aria-valuetext="6 of 10 active invites"/);
assert.match(html, /width:60%/);
assert.match(html, /not active yet/i);

context.state.activeInvitedCount = 12;
html = vm.runInContext('renderVipTeamBoostCard(plans)', context);
assert.match(html, /12 \/ 10/);
assert.match(html, /aria-valuenow="10"/);
assert.match(html, /width:100%/);

for (const [language, expectedPhrase] of [
  ['fa', 'تقویت تیم'],
  ['ps', 'د ټیم پیاوړتیا'],
  ['en', 'TEAM BOOST']
]) {
  context.state.language = language;
  html = vm.runInContext('renderVipTeamBoostCard(plans)', context);
  assert.ok(html.includes(expectedPhrase), `Team Boost eyebrow is translated in ${language}`);
  for (const key of [
    'team_boost_eyebrow', 'team_boost_title', 'team_boost_description',
    'team_boost_invites_label', 'team_boost_daily_label', 'team_boost_daily_value',
    'team_boost_progress', 'team_boost_progress_label', 'team_boost_not_active'
  ]) assert.ok(context.__translations[language][key], `${key} is translated in ${language}`);
}

assert.ok(fs.existsSync(imagePath), 'the team-building illustration must exist');
const image = fs.readFileSync(imagePath);
assert.strictEqual(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'the illustration is a valid PNG');
assert.strictEqual(image[25], 6, 'the PNG uses RGBA so the illustration can remain transparent');
assert.ok(image.length < 1_000_000, 'the mobile illustration is optimized to under 1 MB');
console.log('PASS — Team Boost card follows the free miner, shows live eligible invites, configured term, daily reward, translated status, progress, and a transparent optimized team illustration');
