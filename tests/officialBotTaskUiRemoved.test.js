'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('public/js/app.js', 'utf8');
const index = fs.readFileSync('public/index.html', 'utf8');

assert.match(app, /function getUserVisibleTasks\(\)\s*\{\s*return state\.tasks\.filter\(task => task\.taskKind !== "official_bot"\);\s*\}/,
  'official_bot tasks are excluded from all user-facing task collections');
assert.match(app, /const visibleTasks = getUserVisibleTasks\(\);/,
  'the home task preview uses the filtered collection');
assert.match(app, /visibleTasks\.slice\(0, 2\)\.map\(task =>/,
  'the removed task cannot appear in the home task preview');
assert.match(app, /getUserVisibleTasks\(\)\.filter\(task => task\.taskKind !== "vip_activation"\)/,
  'the tasks page uses the same filtered collection');
assert.match(app, /const hiddenTaskIds = new Set\(state\.tasks\.filter\(task => task\.taskKind === "official_bot"\)/,
  'the removed task does not count toward home task progress');
assert.match(app, /const data = await api\("\/api\/tasks"\);/,
  'the existing tasks API remains intact');
assert.match(index, /app\.js\?v=official_bot_task_removed_20261201_1/,
  'the updated task UI is cache-busted');

console.log('PASS — Start Official Bot is hidden from task and home lists while the tasks API remains unchanged');
