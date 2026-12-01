'use strict';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const script = path.join(__dirname, '..', 'scripts', 'migrate-gram-to-usdt.js');
const result = spawnSync(process.execPath, [script], {
  encoding: 'utf8',
  env: { ...process.env, MONGO_URI: 'mongodb://127.0.0.1:27017/gramup_migration_guard_test' }
});
assert.equal(result.status, 1, 'retired migration exits with a failure code');
assert.match(result.stderr, /retired for safety/i);
assert.match(result.stderr, /No database connection or changes were made/i);
assert.doesNotMatch(result.stderr, /ECONNREFUSED|MongoServer|connected/i, 'migration exits before connecting to MongoDB');
console.log('PASS — retired GRAM-to-USDT migration refuses to connect or mutate data');
