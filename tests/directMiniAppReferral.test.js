'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '..', 'public/js/app.js'), 'utf8');
const referralCore = fs.readFileSync(path.join(__dirname, '..', 'utils/referralCore.js'), 'utf8');
assert.match(app, /function getReferralStartParam\(\)/);
assert.match(app, /initDataUnsafe\?\.start_param/);
assert.match(app, /params\.get\("startapp"\)/, 'legacy direct Mini App referral links remain readable');
assert.match(app, /params\.get\("start"\)/, 'legacy query payload remains readable');
assert.match(app, /const ref = getReferralStartParam\(\)/);
assert.match(app, /function isSignedReferralShareLink\(value\)/);
assert.match(app, /state\.shareLink = isSignedReferralShareLink\(shareLink\) \? shareLink : ""/,
  'the client only displays a server-provided signed referral URL');
assert.doesNotMatch(app, /buildInstantReferralLink|primeReferralLink|start=\$\{encodeURIComponent\(telegramId\)\}/,
  'the client must not construct unsigned referral URLs');
assert.match(app, /gramup_referral_cache_v2/, 'old cached unsigned referral payloads are not reused');
assert.match(referralCore, /const identifier = createSignedReferralIdentifier\(id\)/);
assert.match(referralCore, /return identifier \? `https:\/\/t\.me\/\$\{bot\}\?start=\$\{identifier\}` : ''/);

const signedLinkStart = app.indexOf('function isSignedReferralShareLink(');
const signedLinkEnd = app.indexOf('\nfunction readReferralClientCache()', signedLinkStart);
assert.ok(signedLinkStart >= 0 && signedLinkEnd > signedLinkStart, 'signed referral URL validator is present');
const vm = require('node:vm');
const referralLinkContext = vm.createContext({ URL });
vm.runInContext(app.slice(signedLinkStart, signedLinkEnd), referralLinkContext);
const signedId = `900001_${'a'.repeat(24)}`;
assert.strictEqual(vm.runInContext(`isSignedReferralShareLink("https://t.me/Gram_up_bot?start=${signedId}")`, referralLinkContext), true);
assert.strictEqual(vm.runInContext('isSignedReferralShareLink("https://t.me/Gram_up_bot?start=900001")', referralLinkContext), false);
assert.strictEqual(vm.runInContext(`isSignedReferralShareLink("https://evil.example/Gram_up_bot?start=${signedId}")`, referralLinkContext), false);

const userPath = require.resolve('../models/User');
const created = [];
const userModel = {
  findOne: async () => null,
  create: async values => {
    const user = { _id: 'direct-user', createdAt: new Date(), ...values, save: async () => user };
    created.push(user);
    return user;
  }
};
require.cache[userPath] = { id: userPath, filename: userPath, loaded: true, exports: userModel };
const { getOrCreateUser } = require('../utils/telegramAuth');

(async () => {
  const user = await getOrCreateUser({ id: 900001, first_name: 'Direct', allows_write_to_pm: true }, '');
  assert.strictEqual(created.length, 1);
  assert.strictEqual(user.botReminderEnabled, true, 'new Mini App users default to bot reminders enabled');
  console.log('PASS — bot-first referral links coexist with legacy startapp parsing and new Mini App defaults');
})().catch(error => { console.error(error); process.exitCode = 1; });
