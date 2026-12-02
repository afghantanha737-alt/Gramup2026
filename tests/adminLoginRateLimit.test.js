'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '..', 'routes', 'admin.js'), 'utf8');

assert.match(source, /createSensitiveRateLimit\('admin_login'/, 'admin login must use a dedicated limiter');
assert.match(source, /ipMaxRequests:\s*10/, 'admin login IP budget must remain bounded');
assert.match(source, /requireUser:\s*false/, 'login limiter must work before authentication');
assert.match(source, /router\.post\('\/login',\s*adminLoginRateLimit,\s*async/, 'limiter must execute before the login handler');

console.log('PASS — Admin login is protected by a bounded pre-authentication rate limit');
