'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('public/js/app.js', 'utf8');
const cardStart = app.indexOf('<div class="taskItem" style="flex-wrap:wrap">');
assert.notEqual(cardStart, -1, 'task-list card markup exists');
const cardEnd = app.indexOf('</div>`;', cardStart);
assert.notEqual(cardEnd, -1, 'task-list card markup has a closing template boundary');
const taskCard = app.slice(cardStart, cardEnd);

assert.match(taskCard, /class="taskTitle"/, 'task names remain visible');
assert.match(taskCard, /class="taskReward"/, 'task rewards remain visible');
assert.doesNotMatch(taskCard, /taskDescription|task_latest_post_open_hint/, 'explanatory copy is omitted from task cards');
assert.match(taskCard, /special_task_deadline/, 'special-task deadline status remains visible');

const index = fs.readFileSync('public/index.html', 'utf8');
assert.match(index, /app\.js\?v=task_descriptions_hidden_20261201_1/, 'updated task UI is cache-busted');

console.log('PASS — task cards show names and rewards without explanatory descriptions');
