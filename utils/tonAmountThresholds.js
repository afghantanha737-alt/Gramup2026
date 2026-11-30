'use strict';

const { amountToNanoGram } = require('./tonNativeDepositVerify');
const { usdtToBaseUnits } = require('./tonUsdt');

function zeroAtPrecision(value, decimals) {
  const text = String(value ?? '').trim();
  const zeroPattern = new RegExp(`^0+(?:\\.0{1,${decimals}})?$`);
  return zeroPattern.test(text) ? 0n : null;
}

function usdtMinimumToBaseUnits(value) {
  const zero = zeroAtPrecision(value, 6);
  return zero !== null ? zero : usdtToBaseUnits(value);
}

function gramMinimumToNanoGram(value) {
  const zero = zeroAtPrecision(value, 9);
  return zero !== null ? zero : amountToNanoGram(value);
}

module.exports = { usdtMinimumToBaseUnits, gramMinimumToNanoGram };
