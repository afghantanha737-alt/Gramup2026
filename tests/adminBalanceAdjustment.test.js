'use strict';

const assert = require('assert');
const fs = require('fs');
const {
  getBalanceAsset,
  toBalanceUnits,
  fromBalanceUnits,
  calculateBalanceChange
} = require('../utils/adminBalanceAdjustment');

const adminRoutes = fs.readFileSync('routes/admin.js', 'utf8');
const adminHtml = fs.readFileSync('public/admin.html', 'utf8');
const auditSchema = fs.readFileSync('models/BalanceAudit.js', 'utf8');
const ledgerSchema = fs.readFileSync('models/PointsLedger.js', 'utf8');

assert.strictEqual(getBalanceAsset('gram').field, 'gramBalance');
assert.strictEqual(getBalanceAsset('gram').asset, 'GRAM');
assert.strictEqual(getBalanceAsset('gram').scale, 1_000_000_000);
assert.strictEqual(toBalanceUnits('gram', 0.123456789), 123_456_789);
assert.strictEqual(fromBalanceUnits('gram', 1), 0.000000001);
assert.strictEqual(toBalanceUnits('gram', Number.MAX_VALUE), null);

const exactDebit = calculateBalanceChange({
  currency: 'gram', action: 'subtract',
  beforeUnits: toBalanceUnits('gram', 0.8),
  amountUnits: toBalanceUnits('gram', 0.799999999)
});
assert.deepStrictEqual(exactDebit, { before: 0.8, change: -0.799999999, after: 0.000000001 });

const debitToZero = calculateBalanceChange({
  currency: 'gram', action: 'subtract',
  beforeUnits: toBalanceUnits('gram', 0.8),
  amountUnits: toBalanceUnits('gram', 0.8)
});
assert.strictEqual(debitToZero.after, 0);
assert.strictEqual(debitToZero.change, -0.8);

const overDebit = calculateBalanceChange({
  currency: 'gram', action: 'subtract',
  beforeUnits: toBalanceUnits('gram', 0.8),
  amountUnits: toBalanceUnits('gram', 0.800000001)
});
assert.strictEqual(overDebit.insufficient, true, 'one nanotoken beyond the balance must be refused');
assert.strictEqual(toBalanceUnits('gram', 0.0000000001), 0, 'sub-nanogram values normalize to zero and are rejected by the endpoint');

const exactSet = calculateBalanceChange({
  currency: 'gram', action: 'set',
  beforeUnits: toBalanceUnits('gram', 2),
  amountUnits: toBalanceUnits('gram', 0.123456789)
});
assert.strictEqual(exactSet.after, 0.123456789);

assert.match(adminRoutes, /!\['points', 'usdt', 'gram'\]\.includes\(currency\)/, 'individual admin balance route must accept GRAM');
assert.match(adminRoutes, /asset: getBalanceAsset\(currency\)\.asset/, 'GRAM adjustment must carry its canonical asset into the ledger journal');
assert.match(adminRoutes, /currentGram: Number\(user\.gramBalance\)/, 'admin account response must expose the current GRAM balance');
assert.match(auditSchema, /enum: \['points', 'usdt', 'gram', 'account'\]/, 'balance audit schema must accept GRAM');
assert.match(ledgerSchema, /enum: \['points', 'usdt', 'gram'\]/, 'ledger schema must accept GRAM');
assert.match(adminHtml, /<option value="gram">GRAM<\/option>/, 'manual balance currency selector must include GRAM');
assert.match(adminHtml, /setAccountBalanceStep\(\)/, 'input precision must adapt to the selected asset');
assert.match(adminHtml, /currentGram/, 'account summary must show the current GRAM balance');
console.log('PASS — admin GRAM balance adjustment, nano-unit arithmetic, audit, ledger, and UI contracts');
