'use strict';

const assert = require('node:assert/strict');
const Settings = require('../models/Settings');
const PointsLedger = require('../models/PointsLedger');
const Withdrawal = require('../models/Withdrawal');
const idempotency = require('../utils/idempotency');
const botUtils = require('../utils/bot');
const payoutChannel = require('../utils/payoutChannel');

const originalGetGlobal = Settings.getGlobal;
const originalLedgerAggregate = PointsLedger.aggregate;
const originalFindById = Withdrawal.findById;
const originalExecuteIdempotently = idempotency.executeIdempotently;
const originalNotifyUser = botUtils.notifyUser;
const originalPostWithdrawalRequested = payoutChannel.postWithdrawalRequested;
let configuredSettings = { minimumWithdrawalUsdt: 1, minimumWithdrawalGram: 0.1 };
let passedMinimumCheck = false;
Settings.getGlobal = async () => configuredSettings;
PointsLedger.aggregate = async () => [];
Withdrawal.findById = () => ({ lean: async () => ({ _id: 'withdraw-test' }) });
botUtils.notifyUser = async () => true;
payoutChannel.postWithdrawalRequested = async () => true;
idempotency.executeIdempotently = async () => {
  passedMinimumCheck = true;
  return { status: 201, body: { success: true } };
};

const pointsRouter = require('../routes/points');
const withdrawRoute = pointsRouter.stack.find(layer => layer.route?.path === '/withdraw' && layer.route.methods.post);
assert.ok(withdrawRoute, 'withdraw endpoint must be registered');
const withdraw = withdrawRoute.route.stack.at(-1).handle;
const profileRoute = pointsRouter.stack.find(layer => layer.route?.path === '/me' && layer.route.methods.get);
assert.ok(profileRoute, 'profile endpoint must be registered');
const profile = profileRoute.route.stack.at(-1).handle;
const walletAddress = 'EQtest-wallet-address';

async function requestProfile() {
  const result = { status: 200, body: null };
  const req = { dbUser: { _id: 'withdraw-minimum-test', points: 0, usdtBalance: 10, gramBalance: 10 } };
  const res = { json(body) { result.body = body; return this; } };
  await profile(req, res, error => { throw error; });
  return result;
}

async function requestWithdrawal(asset, amount) {
  const result = { status: 200, body: null };
  const wallet = {
    address: walletAddress,
    network: '-239',
    proofPublicKey: 'verified-proof',
    proofVerifiedAt: new Date(Date.now() - 1000)
  };
  const req = {
    body: { asset, amount, address: walletAddress },
    dbUser: { _id: 'withdraw-minimum-test', connectedWallet: wallet, usdtBalance: 10, gramBalance: 10 },
    get: () => ''
  };
  const res = {
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; }
  };
  await withdraw(req, res, error => { throw error; });
  return result;
}

(async () => {
  try {
    const usdt = await requestWithdrawal('USDT', 0.999999);
    assert.equal(usdt.status, 400);
    assert.equal(usdt.body.code, 'BELOW_MIN_WITHDRAW');
    assert.match(usdt.body.message, /1 USDT/);

    const gram = await requestWithdrawal('GRAM', 0.099999999);
    assert.equal(gram.status, 400);
    assert.equal(gram.body.code, 'BELOW_MIN_WITHDRAW');
    assert.match(gram.body.message, /0\.1 GRAM/);

    configuredSettings = { minimumWithdrawalUsdt: 0.5, minimumWithdrawalGram: 0 };
    const profileResult = await requestProfile();
    assert.equal(profileResult.body.minWithdrawUsdt, 0.5, 'profile API returns the configured USDT minimum');
    assert.equal(profileResult.body.minWithdrawGram, 0, 'profile API preserves a configured zero GRAM minimum');
    const configuredUsdt = await requestWithdrawal('USDT', 0.499999);
    assert.equal(configuredUsdt.status, 400);
    assert.equal(configuredUsdt.body.code, 'BELOW_MIN_WITHDRAW');
    assert.match(configuredUsdt.body.message, /0\.5 USDT/);

    const zeroGram = await requestWithdrawal('GRAM', 0);
    assert.equal(zeroGram.status, 400, 'zero withdrawal amount remains invalid when its configured minimum is zero');
    assert.equal(zeroGram.body.code, 'INVALID_AMOUNT');

    passedMinimumCheck = false;
    const positiveGram = await requestWithdrawal('GRAM', 0.000000001);
    assert.equal(positiveGram.status, 201, 'a positive withdrawal is not rejected by a zero configured minimum');
    assert.equal(passedMinimumCheck, true);

    console.log('PASS — backend enforces configured withdrawal minima; zero removes the floor but never permits a zero-valued withdrawal');
  } finally {
    Settings.getGlobal = originalGetGlobal;
    PointsLedger.aggregate = originalLedgerAggregate;
    Withdrawal.findById = originalFindById;
    idempotency.executeIdempotently = originalExecuteIdempotently;
    botUtils.notifyUser = originalNotifyUser;
    payoutChannel.postWithdrawalRequested = originalPostWithdrawalRequested;
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
