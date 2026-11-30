'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const Settings = require('../models/Settings');
const adminLog = require('../utils/adminLog');

const originalGetGlobal = Settings.getGlobal;
const originalRecordAdminLog = adminLog.recordAdminLog;
const validTonAddress = 'EQDKbjIcfM6ezt8KjKJJLshZJJSqX7XOA4ff-W72r5gqPrHF';
let saveCount = 0;
const storedSettings = new Settings({
  rate: 0.0001,
  adMinUsers: 50,
  adMaxUsers: 50000,
  referralLevelRates: [10, 5, 3, 1, 1, 1, 1, 1, 1, 1],
  luckySpinPrizes: [{ id: 'gram_005', kind: 'gram', amount: 0.05, label: '+0.05 GRAM', probability: 2.5 }],
  depositEnabled: false,
  depositNetwork: 'TON_MAINNET',
  depositWalletAddressUsdt: '',
  depositWalletAddressGram: '',
  minimumDepositUsdt: 0.1,
  minimumDepositGram: 0.1,
  minimumWithdrawalUsdt: 1,
  minimumWithdrawalGram: 0.1
});
storedSettings.save = async function save() {
  await this.validate();
  saveCount += 1;
};
Settings.getGlobal = async () => storedSettings;
adminLog.recordAdminLog = () => Promise.resolve();

function responseRecorder() {
  const result = { status: 200, body: null };
  return {
    result,
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; }
  };
}

(async () => {
  try {
    const legacySettings = new Settings({
      luckySpinPrizes: [{ id: 'gram_005', kind: 'gram', amount: 0.05, label: '+0.05 GRAM', probability: 2.5 }]
    });
    await assert.doesNotReject(() => legacySettings.validate(), 'legacy GRAM prizes must not block unrelated settings saves');

    const router = require('../routes/admin');
    const layer = router.stack.find(item => item.route?.path === '/settings' && item.route.methods.put);
    assert.ok(layer, 'admin settings PUT endpoint must be registered');
    const saveSettings = layer.route.stack.at(-1).handle;
    const res = responseRecorder();
    await saveSettings({
      body: {
        rate: 0.0001,
        minimumWithdrawalUsdt: 0,
        minimumWithdrawalGram: 0,
        depositEnabled: true,
        depositNetwork: 'TON_MAINNET',
        depositWalletAddressUsdt: validTonAddress,
        depositWalletAddressGram: validTonAddress,
        minimumDepositUsdt: 0,
        minimumDepositGram: 0
      },
      adminActor: 'threshold-test'
    }, res, error => { throw error; });

    assert.equal(res.result.status, 200);
    assert.equal(res.result.body.success, true);
    assert.equal(saveCount, 1, 'settings are saved once after validation');
    assert.equal(storedSettings.minimumWithdrawalUsdt, 0);
    assert.equal(storedSettings.minimumWithdrawalGram, 0);
    assert.equal(storedSettings.minimumDepositUsdt, 0);
    assert.equal(storedSettings.minimumDepositGram, 0);
    assert.equal(storedSettings.depositWalletAddressUsdt, validTonAddress);
    assert.equal(storedSettings.depositWalletAddressGram, validTonAddress);
    assert.equal(storedSettings.depositWalletAddress, validTonAddress, 'legacy USDT wallet alias stays synchronized');

    const invalid = responseRecorder();
    await saveSettings({ body: { minimumWithdrawalGram: 0.0000000001 }, adminActor: 'threshold-test' }, invalid, error => { throw error; });
    assert.equal(invalid.result.status, 400, 'precision beyond 9 GRAM decimals is rejected');
    assert.equal(saveCount, 1, 'invalid threshold values are never persisted');

    const ui = fs.readFileSync('public/admin.html', 'utf8');
    assert.match(ui, /id="setMinimumWithdrawalUsdt"/);
    assert.match(ui, /id="setMinimumWithdrawalGram"/);
    assert.match(ui, /minimumWithdrawalUsdt: Number\(/);
    assert.match(ui, /minimumWithdrawalGram: Number\(/);
    assert.match(ui, /minimumDepositUsdt: Number\(/);
    assert.match(ui, /minimumDepositGram: Number\(/);
    assert.match(ui, /depositWalletAddressUsdt:/);
    assert.match(ui, /depositWalletAddressGram:/);

    console.log('PASS — admin settings persist all four minima including zero and keep both receiving addresses');
  } finally {
    Settings.getGlobal = originalGetGlobal;
    adminLog.recordAdminLog = originalRecordAdminLog;
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
