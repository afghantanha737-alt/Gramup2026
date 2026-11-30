'use strict';

const assert = require('node:assert/strict');
const Settings = require('../models/Settings');

const originalGetGlobal = Settings.getGlobal;
Settings.getGlobal = async () => ({ minWithdrawPoints: 1000 });

const pointsRouter = require('../routes/points');
const withdrawRoute = pointsRouter.stack.find(layer => layer.route?.path === '/withdraw' && layer.route.methods.post);
assert.ok(withdrawRoute, 'withdraw endpoint must be registered');
const withdraw = withdrawRoute.route.stack.at(-1).handle;
const walletAddress = 'EQtest-wallet-address';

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

    console.log('PASS — backend enforces minimum withdrawals of 1 USDT and 0.1 GRAM');
  } finally {
    Settings.getGlobal = originalGetGlobal;
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
