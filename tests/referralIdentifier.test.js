'use strict';
const assert = require('assert');
const { createSignedReferralIdentifier, createMiniAppReferralLink, referralIdentifierQuery } = require('../utils/referralCore');

const secret = 'referral-test-secret';
process.env.REFERRAL_LINK_SECRET = secret;
delete process.env.ALLOW_LEGACY_UNSIGNED_REFERRALS;
const telegramId = '8977745850';
const signed = createSignedReferralIdentifier(telegramId, secret);
assert.match(signed, /^8977745850_[a-f0-9]{24}$/);
assert.deepStrictEqual(referralIdentifierQuery(signed, secret), { telegramId });
assert.deepStrictEqual(referralIdentifierQuery(`ref_${signed}`, secret), { telegramId });

const referralLink = createMiniAppReferralLink('Gram_up_bot', '8351243288');
assert.strictEqual(referralLink, `https://t.me/Gram_up_bot?start=${createSignedReferralIdentifier('8351243288', secret)}`);
assert.strictEqual(createMiniAppReferralLink('@Gram_up_bot', '8351243288'), referralLink);
const startPayload = new URL(referralLink).searchParams.get('start');
assert.strictEqual(new URL(referralLink).searchParams.has('startapp'), false, 'new referral links open the bot instead of launching the Mini App');
assert.deepStrictEqual(referralIdentifierQuery(startPayload, secret), { telegramId: '8351243288' }, 'new signed /start payload resolves to the inviter');
assert.strictEqual(createMiniAppReferralLink('invalid bot', '8351243288'), '');
assert.strictEqual(createMiniAppReferralLink('Gram_up_bot', 'not-a-telegram-id'), '');
assert.strictEqual(referralIdentifierQuery('8351243288', secret), null, 'unsigned legacy Telegram IDs are rejected by default');
assert.strictEqual(referralIdentifierQuery('ref_8351243288', secret), null, 'unsigned legacy ref_ IDs are rejected by default');
assert.strictEqual(referralIdentifierQuery('r123abc9'), null, 'unsigned referral codes are rejected by default');

process.env.ALLOW_LEGACY_UNSIGNED_REFERRALS = 'true';
assert.deepStrictEqual(referralIdentifierQuery('8351243288', secret), { telegramId: '8351243288' }, 'migration opt-in temporarily accepts legacy numeric payloads');
assert.deepStrictEqual(referralIdentifierQuery('ref_8351243288', secret), { telegramId: '8351243288' });
assert.deepStrictEqual(referralIdentifierQuery('r123abc9'), { referralCode: 'R123ABC9' });
assert.deepStrictEqual(referralIdentifierQuery('ref_r123abc9'), { referralCode: 'R123ABC9' });
process.env.ALLOW_LEGACY_UNSIGNED_REFERRALS = 'false';
assert.strictEqual(referralIdentifierQuery('8351243288', secret), null, 'disabling migration opt-in rejects unsigned identifiers again');
assert.deepStrictEqual(referralIdentifierQuery(signed, secret), { telegramId }, 'signed identifiers remain valid independently of migration mode');
assert.strictEqual(referralIdentifierQuery(signed.replace(/^\d+/, '8977745851'), secret), null, 'changing the Telegram ID invalidates its signature');
assert.strictEqual(referralIdentifierQuery(signed, 'different-secret'), null, 'signatures are server-secret-specific');
assert.strictEqual(referralIdentifierQuery(''), null);
assert.strictEqual(referralIdentifierQuery('$where'), null);
assert.strictEqual(referralIdentifierQuery('bad-id with spaces'), null);
console.log('ALL PASS — signed referral links and opt-in legacy migration behavior');
