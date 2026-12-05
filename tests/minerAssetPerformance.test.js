'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const rendererStart = app.indexOf('function renderProfileVip()');
const rendererEnd = app.indexOf('function retryVipPlans', rendererStart);
assert.ok(rendererStart >= 0 && rendererEnd > rendererStart, 'VIP renderer exists');
const renderer = app.slice(rendererStart, rendererEnd);

for (const asset of ['silver-miner', 'gold-miner', 'platinum-miner']) {
  const assetPath = path.join(root, `public/img/miners/${asset}.webp`);
  assert.ok(fs.existsSync(assetPath), `${asset} WebP asset exists`);
  assert.ok(fs.statSync(assetPath).size > 0, `${asset} WebP asset is non-empty`);
  assert.doesNotMatch(renderer, new RegExp(`miners/${asset}\\.png`), `${asset} renderer no longer references PNG`);
  assert.match(renderer, new RegExp(`img/miners/${asset}\\.webp`), `${asset} renderer references WebP`);
}

assert.match(renderer, /class="vipPlanArtwork" src="\$\{artwork\}" alt="" loading="lazy" decoding="async"/,
  'regular miner artwork is lazy-loaded and decoded asynchronously');
assert.match(renderer, /class="ultimateMinerArtwork" src="\$\{ultimateMinerArtworkByType\[ultimateMinerType\]\}" alt="" loading="lazy" decoding="async"/,
  'ultimate miner artwork keeps lazy loading');
assert.match(server, /path\.extname\(filePath\)\.toLowerCase\(\) === '\.webp'/,
  'static middleware identifies WebP assets');
assert.match(server, /public, max-age=31536000, immutable/,
  'miner WebP assets use long-lived immutable browser caching');
assert.match(server, /filePath\.includes\(`\$\{path\.sep\}img\$\{path\.sep\}miners\$\{path\.sep\}`\)/,
  'immutable cache scope is limited to miner image assets');

console.log('PASS — miner artwork uses optimized WebP files, lazy loading, async decoding, and immutable browser caching');
