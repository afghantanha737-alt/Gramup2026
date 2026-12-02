'use strict';

const BALANCE_ASSETS = Object.freeze({
  points: Object.freeze({ field: 'points', scale: 1, asset: 'UP' }),
  usdt: Object.freeze({ field: 'usdtBalance', scale: 1_000_000, asset: 'USDT' }),
  gram: Object.freeze({ field: 'gramBalance', scale: 1_000_000_000, asset: 'GRAM' })
});

function getBalanceAsset(currency) {
  return BALANCE_ASSETS[String(currency || '').toLowerCase()] || null;
}

function toBalanceUnits(currency, value) {
  const asset = getBalanceAsset(currency);
  const numeric = Number(value);
  if (!asset || !Number.isFinite(numeric) || numeric < 0) return null;
  const units = Math.round(numeric * asset.scale);
  return Number.isSafeInteger(units) ? units : null;
}

function fromBalanceUnits(currency, units) {
  const asset = getBalanceAsset(currency);
  if (!asset || !Number.isSafeInteger(units)) return null;
  return units / asset.scale;
}

function calculateBalanceChange({ currency, action, beforeUnits, amountUnits }) {
  if (!getBalanceAsset(currency) || !Number.isSafeInteger(beforeUnits) || beforeUnits < 0 || !Number.isSafeInteger(amountUnits) || amountUnits < 0) {
    return { error: 'invalid_amount' };
  }

  let afterUnits;
  if (action === 'zero') afterUnits = 0;
  else if (action === 'set') afterUnits = amountUnits;
  else if (action === 'add') afterUnits = beforeUnits + amountUnits;
  else if (action === 'subtract') afterUnits = beforeUnits - amountUnits;
  else return { error: 'invalid_action' };

  if (!Number.isSafeInteger(afterUnits)) return { error: 'out_of_range' };
  if (afterUnits < 0) return { insufficient: true };

  return {
    before: fromBalanceUnits(currency, beforeUnits),
    change: fromBalanceUnits(currency, afterUnits - beforeUnits),
    after: fromBalanceUnits(currency, afterUnits)
  };
}

module.exports = { BALANCE_ASSETS, getBalanceAsset, toBalanceUnits, fromBalanceUnits, calculateBalanceChange };
