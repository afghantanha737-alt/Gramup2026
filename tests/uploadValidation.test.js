'use strict';

const assert = require('node:assert/strict');
const { validateImageUpload } = require('../utils/uploadValidation');

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = Buffer.from('RIFF1234WEBP', 'ascii');

assert.equal(validateImageUpload({ mimetype: 'image/jpeg', buffer: jpeg }).ok, true);
assert.equal(validateImageUpload({ mimetype: 'image/png', buffer: png }).ok, true);
assert.equal(validateImageUpload({ mimetype: 'image/webp', buffer: webp }).ok, true);
assert.equal(validateImageUpload({ mimetype: 'image/png', buffer: Buffer.from('<script>alert(1)</script>') }).ok, false);
assert.equal(validateImageUpload({ mimetype: 'image/jpeg', buffer: png }).ok, false);
assert.equal(validateImageUpload({ mimetype: 'application/javascript', buffer: jpeg }).ok, false);
assert.equal(validateImageUpload({ mimetype: 'image/jpeg', buffer: Buffer.alloc(0) }).ok, false);

console.log('PASS — admin image uploads require an allowed MIME type and matching binary signature');
