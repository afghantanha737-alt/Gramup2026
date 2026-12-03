'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const formatters = require('../public/js/uiFormatters.js');

assert.strictEqual(formatters.formatPoints(1234.567891), '1,234.567891');
assert.strictEqual(formatters.formatCompactPoints(9999), '9,999');
assert.strictEqual(formatters.formatCompactPoints(12500), '12K');
assert.strictEqual(formatters.formatNumber(12.34567, 2), '12.35');
assert.strictEqual(formatters.formatFixed(12.3, 3), '12.300');
assert.strictEqual(formatters.truncateMiddle('1234567890', 3, 3), '123…890');
assert.strictEqual(formatters.getInitials({ first_name: 'Azizahmad', last_name: 'Waqad' }), 'AW');
assert.strictEqual(formatters.getInitials({}), 'A');
assert.strictEqual(formatters.timeAgo('2026-12-03T00:00:00.000Z', Date.parse('2026-12-03T00:00:45.000Z')), '•');
assert.strictEqual(formatters.timeAgo('2026-12-02T22:00:00.000Z', Date.parse('2026-12-03T00:00:00.000Z')), '2h');
assert.strictEqual(formatters.formatExactDateTime('not-a-date', 'en'), '—');
assert.strictEqual(formatters.escapeHTML('<img src="x">'), '&lt;img src=&quot;x&quot;&gt;');

const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const formatterScript = index.indexOf('js/uiFormatters.js');
const appScript = index.indexOf('js/app.js');
assert.ok(formatterScript >= 0 && formatterScript < appScript, 'formatter module must load before app.js');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
assert.match(app, /const UI_FORMATTERS = globalThis\.GramupUIFormatters/);
assert.match(app, /return UI_FORMATTERS\.formatExactDateTime\(dateString, state\.language\)/);

console.log('PASS — frontend formatter module preserves numeric, date, escaping and initials contracts');
