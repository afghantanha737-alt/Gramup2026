const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/css/style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');

const tabStart = app.indexOf('const sectionTabs =');
const tabEnd = app.indexOf('if (!state.tasks.length', tabStart);
assert.ok(tabStart >= 0 && tabEnd > tabStart, 'task section tab markup exists');
const taskTabs = app.slice(tabStart, tabEnd);

assert.doesNotMatch(app, /class="adMarketplaceEntry card"|class="adEntryButton" data-ad-open/,
  'the visible advertisement entry card is removed');
assert.match(app, /function renderAdMarketplaceModal\s*\(/,
  'the hidden ad modal template is retained without the visible entry card');
assert.doesNotMatch(app, /tasksOverview|tasksProgressTrack|tasksOverviewMeta/,
  'task-progress overview markup and calculation hooks are removed');
assert.doesNotMatch(css, /\.tasksOverview|\.tasksProgressTrack|\.tasksOverviewMeta/,
  'task-progress card styles are removed');
assert.doesNotMatch(taskTabs, /setTaskSection\(['"]vip['"]\)|vip_title/,
  'the internal miners category is not rendered on the tasks page');
assert.match(taskTabs, /setTaskSection\(['"]daily['"]\)/,
  'the daily task category remains available');
assert.match(taskTabs, /setTaskSection\(['"]invite['"]\)/,
  'the invitation category remains available');

const navStart = html.indexOf('<nav id="tabbar"');
const navEnd = html.indexOf('</nav>', navStart);
assert.ok(navStart >= 0 && navEnd > navStart, 'main bottom navigation exists');
const mainNav = html.slice(navStart, navEnd);
assert.match(mainNav, /class="bottomNav"/, 'main bottom navigation styling remains');
assert.match(mainNav, /data-tab="vip"/, 'the main Miners navigation button remains');

console.log('PASS — task progress, internal Miners category and advertisement card removed; main Miners navigation retained');
