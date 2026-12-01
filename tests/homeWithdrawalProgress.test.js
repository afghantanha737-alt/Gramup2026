'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('public/js/app.js', 'utf8');
const i18n = fs.readFileSync('public/js/i18n.js', 'utf8');
const homeStart = app.indexOf('function renderHome() {');
const homeEnd = app.indexOf('\n/* ================= TASKS ================= */', homeStart);
assert.ok(homeStart >= 0 && homeEnd > homeStart, 'Home renderer must be present');

const homeRenderer = app.slice(homeStart, homeEnd);
assert.doesNotMatch(homeRenderer, /withdrawal_progress_title|withdrawal_progress_remaining|withdrawalProgress|withdrawalRemainingUsdt/,
  'the first-withdrawal progress card must remain absent from Home');
assert.match(homeRenderer, /onclick="showWithdraw\(\)"/, 'the normal withdrawal action remains available');
assert.doesNotMatch(i18n, /withdrawal_progress_(?:title|remaining)/,
  'unused first-withdrawal progress copy must stay removed from all locales');

console.log('PASS — first-withdrawal progress card stays removed from Home while withdrawal remains available');
