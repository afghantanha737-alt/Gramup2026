'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const rendererStart = app.indexOf('function renderProfileVip()');
const rendererEnd = app.indexOf('function retryVipPlans', rendererStart);
assert.ok(rendererStart >= 0 && rendererEnd > rendererStart, 'VIP renderer exists');
const renderer = app.slice(rendererStart, rendererEnd);

assert.strictEqual(fs.readdirSync(path.join(root, 'public/img/miners')).length, 0,
  'dedicated Miner artwork directory is empty');
assert.doesNotMatch(renderer, /miners\/[^"'`]+\.(?:png|webp)/,
  'Miner renderer has no dedicated image references');
assert.doesNotMatch(renderer, /vip-pro-[^"'`]+\.webp/,
  'Pro Miner renderer has no artwork references');
assert.match(renderer, /vipProMinerFallback/, 'Pro Miner cards use a lightweight fallback');
assert.match(renderer, /vipPlanFallbackArt/, 'starter Miner cards use a lightweight fallback');
assert.match(renderer, /ultimateMinerFallback/, 'Ultimate Miner cards use a lightweight fallback');

console.log('PASS — Miner artwork assets are removed and cards use lightweight CSS/SVG fallbacks');
