'use strict';

const assert = require('assert');
const fs = require('fs');

const app = fs.readFileSync('public/js/app.js', 'utf8');
const admin = fs.readFileSync('public/admin.html', 'utf8');

assert.match(app, /function renderAsyncState\(\{ kind = "loading"/, 'user frontend must expose one shared async-state renderer');
assert.match(app, /state\.referralLoading = true;/, 'referral loading must be set before the request is rendered');
assert.match(app, /data-state="loading" aria-busy="true" aria-live="polite"/, 'wallet chain balance must expose loading state');
assert.match(app, /data-state=\"success\" aria-busy=\"false\"/, 'successful wallet/miner render must expose success state');
assert.match(app, /data-state=\"\$\{pending \? \"loading\" : \"error\"\}\"/, 'miner must distinguish loading and error states');
assert.match(app, /data-state="error".*aria-live="assertive"/, 'referral errors must be announced assertively');
assert.match(app, /renderAsyncState\(\{ kind: "empty"/, 'wallet empty states must use the shared renderer');
assert.match(admin, /function renderAdminState\(kind, message, retryAction = ""\)/, 'admin must expose one shared async-state renderer');
assert.match(admin, /renderAdminState\("loading"/, 'admin loaders must expose loading state');
assert.match(admin, /renderAdminState\("error"/, 'admin loaders must expose retryable error state');
assert.match(admin, /renderAdminState\("empty"/, 'admin loaders must expose explicit empty state');
assert.match(admin, /dataset\.state = "success"/, 'admin loaders must mark successful data render');

console.log('PASS — Wallet, Miner, Referral and Admin async-state contracts');
