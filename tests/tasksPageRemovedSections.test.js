'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('public/js/app.js', 'utf8');
const index = fs.readFileSync('public/index.html', 'utf8');
const tasksStart = app.indexOf('function renderTasks() {');
const tasksEnd = app.indexOf('\nasync function retryTasks()', tasksStart);
assert.ok(tasksStart >= 0 && tasksEnd > tasksStart, 'Tasks renderer must be present');

const tasksRenderer = app.slice(tasksStart, tasksEnd);
assert.doesNotMatch(tasksRenderer, /tasksOverview|tasksProgressTrack|taskProgress/,
  'the daily task progress summary must remain removed');
assert.doesNotMatch(tasksRenderer, /setTaskSection\('vip'\)/,
  'the VIP/Miners category shortcut must remain removed from the Tasks page');
assert.doesNotMatch(tasksRenderer, /renderAdvertiserCard\(\)/,
  'the advertiser promo card must remain removed from the Tasks page');
assert.match(tasksRenderer, /renderDailyCheckinCard\(\)/,
  'daily check-in must remain available');
assert.match(tasksRenderer, /class="taskList"/,
  'the task list must remain available');
assert.match(index, /data-tab="vip"/,
  'the primary Miners tab must remain available');

console.log('PASS — red-marked Tasks-page sections stay removed while daily check-in, tasks, and main Miners tab remain');
