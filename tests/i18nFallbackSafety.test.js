'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public/js/i18n.js'), 'utf8');
const context = { window: { state: { language: 'fa' } } };
vm.createContext(context);
vm.runInContext(`${source}\nglobalThis.__translations = TRANSLATIONS; globalThis.__errors = ERROR_CODE_MAP; globalThis.__translate = t;`, context);

const translations = context.__translations;
for (const locale of ['fa', 'ps', 'en']) {
  const unavailable = translations[locale].translation_unavailable;
  assert.ok(unavailable && !/translation unavailable|ترجمهٔ? این متن در دسترس نیست|ژباړه شتون نه لري/i.test(unavailable), `${locale} must not expose technical missing-translation copy`);
  context.window.state.language = locale;
  const missing = context.__translate('__missing_translation_key__');
  assert.strictEqual(missing, unavailable, `${locale} missing-key fallback must use localized safe copy`);
  assert.doesNotMatch(missing, /\{[^{}]+\}/);
}

for (const [code, messages] of Object.entries(context.__errors)) {
  for (const locale of ['fa', 'ps', 'en']) {
    assert.strictEqual(typeof messages[locale], 'string', `${code}.${locale} must be translated`);
    assert.ok(messages[locale].trim(), `${code}.${locale} must not be blank`);
  }
}

const wallet = fs.readFileSync(path.join(root, 'public/js/walletConnect.js'), 'utf8');
assert.match(wallet, /function localizedError\(error, fallback\)/);
assert.match(wallet, /window\.translateServerMessage\(error\?\.code, message\)/);
assert.doesNotMatch(wallet, /state\.error\s*=\s*error\?\.message\s*\|\|/);
assert.doesNotMatch(wallet, /translation_unavailable|ترجمهٔ این متن در دسترس نیست|ژباړه شتون نه لري/);

console.log(`PASS — ${Object.keys(translations.en).length} catalog keys, ${Object.keys(context.__errors).length} server error codes, and wallet fallback safety across fa/ps/en`);
