'use strict';

const assert = require('assert');
const logger = require('../utils/logger');
const { acceptedRequestId } = require('../utils/metrics');

assert.strictEqual(acceptedRequestId('request-1234'), 'request-1234');
assert.notStrictEqual(acceptedRequestId('bad id with spaces'), 'bad id with spaces');
assert.notStrictEqual(acceptedRequestId('short'), 'short');
assert.strictEqual(acceptedRequestId('x'.repeat(101)).length, 36);

const secret = logger.sanitize({
  authorization: 'Bearer secret-token',
  idempotencyKey: 'payment:private-key',
  nested: { password: 'password-value', visible: 'safe' }
});
assert.strictEqual(secret.authorization, '[REDACTED]');
assert.strictEqual(secret.idempotencyKey, '[REDACTED]');
assert.strictEqual(secret.nested.password, '[REDACTED]');
assert.strictEqual(secret.nested.visible, 'safe');

const firstHash = logger.hashIdentifier('payment:private-key');
assert.strictEqual(firstHash.length, 16);
assert.strictEqual(firstHash, logger.hashIdentifier('payment:private-key'));
assert.notStrictEqual(firstHash, 'payment:private-key');

let output = '';
const originalInfo = console.info;
console.info = value => { output = String(value); };
try {
  logger.info('test_event', { idempotencyKey: 'must-not-appear', idempotencyKeyHash: firstHash, requestId: 'request-1234' });
} finally {
  console.info = originalInfo;
}
assert.match(output, /"event":"test_event"/);
assert.match(output, /\[REDACTED\]/);
assert.match(output, new RegExp(firstHash));
assert.doesNotMatch(output, /must-not-appear/);

console.log('PASS — structured logger redacts secrets, hashes idempotency identifiers, and validates correlation IDs');
