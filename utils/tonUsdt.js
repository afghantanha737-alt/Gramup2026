'use strict';

const crypto = require('crypto');
const { beginCell, Address, Cell } = require('@ton/core');
const {
  TONCENTER_BASE,
  TONCENTER_V2_BASE,
  TONAPI_BASE,
  normalizeTonAddress,
  normalizeTonTxHash,
  collectTextValues
} = require('./tonNativeDepositVerify');

const USDT_MASTER_ADDRESS = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';
const USDT_DECIMALS = 6;
const USDT_BASE_UNIT = 10n ** BigInt(USDT_DECIMALS);
const UP_PER_USDT = 10000;
const TON_MAINNET_CHAIN = '-239';
const JETTON_TRANSFER_OPCODE = 0x0f8a7ea5;
const TONCENTER_REQUEST_TIMEOUT_MS = 12000;
const PROVIDER_FALLBACK_STATUSES = new Set([401, 403, 404, 408, 425, 429, 500, 502, 503, 504]);

function usdtToBaseUnits(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  try {
    const raw = BigInt(whole) * USDT_BASE_UNIT + BigInt(fraction.padEnd(USDT_DECIMALS, '0') || 0);
    return raw > 0n ? raw : null;
  } catch {
    return null;
  }
}

function baseUnitsToUsdt(raw) {
  let value;
  try { value = BigInt(String(raw)); } catch { return null; }
  if (value < 0n) return null;
  const whole = value / USDT_BASE_UNIT;
  const fraction = (value % USDT_BASE_UNIT).toString().padStart(USDT_DECIMALS, '0').replace(/0+$/, '');
  const numeric = Number(fraction ? `${whole}.${fraction}` : whole.toString());
  return Number.isFinite(numeric) ? numeric : null;
}

function upToUsdt(up) {
  const amount = Number(up);
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  return amount / UP_PER_USDT;
}

function usdtToUp(usdt) {
  const raw = usdtToBaseUnits(usdt);
  if (raw == null) return null;
  const up = (raw * BigInt(UP_PER_USDT)) / USDT_BASE_UNIT;
  return up <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(up) : null;
}

function normalizeReferenceText(transfer) {
  const values = [transfer?.decoded_forward_payload, transfer?.forward_payload, transfer?.decoded_custom_payload, transfer?.custom_payload];
  return collectTextValues(values).map(value => String(value).trim());
}

function hasReference(transfer, reference) {
  const expected = String(reference || '').trim();
  return Boolean(expected && normalizeReferenceText(transfer).some(text => text === expected));
}

function transferMaster(transfer) {
  return transfer?.jetton_master || transfer?.jetton_master_address || transfer?.jetton?.address || transfer?.jetton?.master || '';
}

function transferSource(transfer) {
  return transfer?.source || transfer?.source_address || transfer?.source_wallet || transfer?.sender || transfer?.sender_address || '';
}

function transferDestination(transfer) {
  return transfer?.destination || transfer?.destination_address || transfer?.destination_wallet || transfer?.recipient || transfer?.recipient_address || '';
}

function transferAmount(transfer) {
  return transfer?.amount ?? transfer?.jetton_amount ?? transfer?.amount_raw ?? 0;
}

function transferHashes(transfer) {
  return [transfer?.transaction_hash, transfer?.source_transaction_hash, transfer?.destination_transaction_hash, transfer?.tx_hash, transfer?.event_id]
    .map(normalizeTonTxHash)
    .filter(Boolean);
}

function normalizeUsdtTxHashQuery(value) {
  const text = String(value || '').trim().replace(/^0x/i, '').toLowerCase();
  const fullHash = normalizeTonTxHash(text);
  if (fullHash) return { kind: 'exact', value: fullHash };
  // Wallet UIs sometimes copy a shortened hexadecimal transaction hash.
  // A 40-character prefix is long enough to resolve uniquely while still
  // allowing the provider response to supply and persist the canonical hash.
  if (/^[a-f\d]{40,63}$/.test(text)) return { kind: 'prefix', value: text };
  return null;
}

async function tonCenterGet(path, params = {}, { fetchImpl = globalThis.fetch, apiKey = process.env.TONCENTER_API_KEY } = {}) {
  const url = new URL(`${TONCENTER_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TONCENTER_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/json', ...(apiKey ? { 'X-API-Key': apiKey } : {}) }, signal: controller.signal });
    if (!response.ok) {
      if (path === '/jetton/wallets' && params?.owner_address && PROVIDER_FALLBACK_STATUSES.has(response.status)) {
        const fallbackUrl = new URL(`${TONAPI_BASE}/accounts/${encodeURIComponent(String(params.owner_address))}/jettons`);
        const fallback = await fetchImpl(fallbackUrl, { headers: { accept: 'application/json' }, signal: controller.signal });
        if (!fallback.ok) throw new Error('TON_PROVIDER_UNAVAILABLE');
        const payload = await fallback.json();
        if (!Array.isArray(payload?.balances)) throw new Error('TON_PROVIDER_UNAVAILABLE');
        return {
          jetton_wallets: payload.balances.map(item => ({
            address: tonApiAddress(item?.wallet_address),
            owner: params.owner_address,
            jetton: tonApiAddress(item?.jetton),
            balance: item?.balance
          }))
        };
      }
      if (path === '/jetton/transfers' && params?.owner_address && PROVIDER_FALLBACK_STATUSES.has(response.status)) {
        return tonApiJettonTransfers(params.owner_address, params.jetton_master, { fetchImpl, signal: controller.signal });
      }
      if (path === '/transactions' && params?.account && PROVIDER_FALLBACK_STATUSES.has(response.status)) {
        return tonCenterV2AccountTransactions(params.account, { fetchImpl, apiKey, signal: controller.signal });
      }
      throw new Error('TON_PROVIDER_UNAVAILABLE');
    }
    return response.json();
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('TON_PROVIDER_TIMEOUT');
    if (error?.message === 'TON_PROVIDER_UNAVAILABLE') throw error;
    throw new Error('TON_PROVIDER_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}

function normalizeV2Transaction(transaction) {
  const hash = normalizeTonTxHash(transaction?.transaction_id?.hash);
  const sourceDescription = transaction?.description || {};
  const computePhase = sourceDescription.compute_ph || transaction?.compute_ph || transaction?.compute_phase || transaction?.compute;
  const actionPhase = sourceDescription.action || transaction?.action_ph || transaction?.action_phase || transaction?.action;
  const description = {};
  const aborted = typeof sourceDescription.aborted === 'boolean' ? sourceDescription.aborted : transaction?.aborted;
  if (typeof aborted === 'boolean') description.aborted = aborted;
  if (typeof computePhase?.success === 'boolean') description.compute_ph = { success: computePhase.success };
  if (typeof actionPhase?.success === 'boolean') description.action = { success: actionPhase.success };
  return {
    hash: hash || transaction?.transaction_id?.hash || '',
    mc_block_seqno: transaction?.mc_block_seqno,
    finality: transaction?.finality,
    description,
    in_msg: { bounced: typeof transaction?.in_msg?.bounced === 'boolean' ? transaction.in_msg.bounced : undefined },
    transaction_now: transaction?.utime
  };
}

async function tonCenterV2AccountTransactions(account, { fetchImpl = globalThis.fetch, apiKey = process.env.TONCENTER_API_KEY, signal } = {}) {
  const url = new URL(`${TONCENTER_V2_BASE}/getTransactions`);
  url.searchParams.set('address', String(account));
  url.searchParams.set('limit', '100');
  const response = await fetchImpl(url, { headers: { accept: 'application/json', ...(apiKey ? { 'X-API-Key': apiKey } : {}) }, signal });
  if (!response.ok) throw new Error('TON_PROVIDER_UNAVAILABLE');
  const payload = await response.json();
  if (payload?.ok !== true || !Array.isArray(payload.result)) throw new Error('TON_PROVIDER_UNAVAILABLE');
  return { transactions: payload.result.map(normalizeV2Transaction) };
}

function tonApiAddress(value) {
  if (typeof value === 'string') return value;
  return value?.address || value?.account_address || '';
}

function normalizeTonApiTransfer(event, jettonMaster) {
  const action = (event?.actions || []).find(item => String(item?.type || '').toLowerCase() === 'jettontransfer') || event;
  const transfer = action?.JettonTransfer || action?.jetton_transfer || action?.jettonTransfer || action;
  const jetton = transfer?.jetton || action?.jetton || {};
  return {
    transaction_hash: event?.transaction?.hash || event?.tx_hash || event?.transaction_hash || event?.event_id || '',
    trace_id: event?.trace_id || event?.traceId || event?.transaction?.trace_id || '',
    jetton_master: tonApiAddress(jetton) || jettonMaster,
    source: tonApiAddress(transfer?.sender || transfer?.source),
    destination: tonApiAddress(transfer?.recipient || transfer?.destination),
    amount: transfer?.amount,
    decoded_forward_payload: transfer?.forward_payload || transfer?.payload || '',
    transaction_aborted: event?.aborted === true
  };
}

async function tonApiJettonTransfers(ownerAddress, jettonMaster, { fetchImpl = globalThis.fetch, signal } = {}) {
  const url = new URL(`${TONAPI_BASE}/accounts/${encodeURIComponent(String(ownerAddress))}/jettons/${encodeURIComponent(String(jettonMaster))}/events`);
  url.searchParams.set('limit', '100');
  const response = await fetchImpl(url, { headers: { accept: 'application/json' }, signal });
  if (!response.ok) throw new Error('TON_PROVIDER_UNAVAILABLE');
  const payload = await response.json();
  if (!Array.isArray(payload?.events)) throw new Error('TON_PROVIDER_UNAVAILABLE');
  return { jetton_transfers: payload.events.map(event => normalizeTonApiTransfer(event, jettonMaster)) };
}

async function getUsdtJettonWallet(ownerAddress, options = {}) {
  const owner = normalizeTonAddress(ownerAddress);
  if (!owner) return null;
  const data = await tonCenterGet('/jetton/wallets', { owner_address: owner, jetton_address: USDT_MASTER_ADDRESS, limit: 10 }, options);
  const wallets = Array.isArray(data?.jetton_wallets) ? data.jetton_wallets : Array.isArray(data?.jetton_wallets?.items) ? data.jetton_wallets.items : [];
  const match = wallets.find(wallet => normalizeTonAddress(wallet?.owner) === owner && normalizeTonAddress(wallet?.jetton || wallet?.jetton_master) === normalizeTonAddress(USDT_MASTER_ADDRESS));
  return match ? normalizeTonAddress(match.address) : null;
}

async function getUsdtBalance(ownerAddress, options = {}) {
  const walletAddress = await getUsdtJettonWallet(ownerAddress, options);
  if (!walletAddress) return { status: 'ok', address: normalizeTonAddress(ownerAddress), jettonWallet: null, balanceRaw: '0', balance: 0 };
  const data = await tonCenterGet('/jetton/wallets', { address: walletAddress, limit: 1 }, options);
  const wallet = Array.isArray(data?.jetton_wallets) ? data.jetton_wallets[0] : null;
  const raw = String(wallet?.balance ?? '0');
  const balance = baseUnitsToUsdt(raw);
  if (balance == null) return { status: 'mismatch', code: 'USDT_BALANCE_INVALID' };
  return { status: 'ok', address: normalizeTonAddress(ownerAddress), jettonWallet: walletAddress, balanceRaw: raw, balance };
}

function buildUsdtTransferBody({ destination, amountRaw, queryId = 0n, responseDestination, forwardPayload }) {
  const destinationNormalized = normalizeTonAddress(destination);
  const responseNormalized = normalizeTonAddress(responseDestination || destination);
  if (!destinationNormalized || !responseNormalized) throw new Error('Invalid TON address in USDT transfer.');
  let transferAmount;
  try { transferAmount = BigInt(String(amountRaw)); } catch { transferAmount = 0n; }
  if (transferAmount <= 0n) throw new Error('Invalid USDT Jetton amount.');
  const destinationAddress = Address.parse(destinationNormalized);
  const responseAddress = Address.parse(responseNormalized);
  let builder = beginCell()
    .storeUint(JETTON_TRANSFER_OPCODE, 32)
    .storeUint(BigInt(queryId), 64)
    .storeCoins(transferAmount)
    .storeAddress(destinationAddress)
    .storeAddress(responseAddress)
    .storeBit(0)
    .storeCoins(1_000_000n);
  if (forwardPayload) {
    builder = builder.storeBit(1).storeRef(Buffer.isBuffer(forwardPayload) ? beginCell().storeBuffer(forwardPayload).endCell() : forwardPayload);
  } else {
    builder = builder.storeBit(0);
  }
  return builder.endCell().toBoc().toString('base64');
}

function isFinalTransaction(transaction) {
  const seqno = Number(transaction?.mc_block_seqno);
  const finality = String(transaction?.finality || '').toLowerCase();
  const hasFinality = (Number.isInteger(seqno) && seqno > 0) || transaction?.finality === 1 || finality === 'finalized';
  return hasFinality
    && transaction?.description?.aborted === false
    && transaction?.description?.compute_ph?.success !== false
    && transaction?.description?.action?.success !== false
    && transaction?.in_msg?.bounced === false;
}

async function transactionIsFinal(txHash, options = {}, accountAddress = '') {
  const normalized = normalizeTonTxHash(txHash);
  if (!normalized) return false;
  const data = await tonCenterGet('/transactions', { hash: normalized, account: accountAddress, limit: 10 }, options);
  const transactions = Array.isArray(data?.transactions) ? data.transactions : [];
  return transactions.some(item => normalizeTonTxHash(item?.hash) === normalized && isFinalTransaction(item) && item?.in_msg?.bounced !== true);
}

async function traceIdsByTransactionOrMessageHash(txHash, options = {}) {
  let data = await tonCenterGet('/traces', { tx_hash: txHash, limit: 10 }, options);
  let traces = Array.isArray(data?.traces) ? data.traces : [];
  if (!traces.length) {
    data = await tonCenterGet('/traces', { msg_hash: txHash, limit: 10 }, options);
    traces = Array.isArray(data?.traces) ? data.traces : [];
  }
  return new Set(traces.map(trace => normalizeTonTxHash(trace?.trace_id)).filter(Boolean));
}

async function tonApiGetJson(path, { fetchImpl = globalThis.fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TONCENTER_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${TONAPI_BASE}${path}`, {
      headers: { accept: 'application/json' },
      signal: controller.signal
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function findUsdtTransferByTonApiEvent({ txHash, ownerAddress, sourceAddress, destinationAddress, amountRaw, reference }, options = {}) {
  const hashQuery = normalizeUsdtTxHashQuery(txHash);
  if (!hashQuery || hashQuery.kind !== 'exact') return null;

  const owner = normalizeTonAddress(ownerAddress);
  const expectedDestinationOwner = destinationAddress ? normalizeTonAddress(destinationAddress) : owner;
  const expectedSource = sourceAddress ? normalizeTonAddress(sourceAddress) : null;
  const expectedAmount = BigInt(String(amountRaw));
  const event = await tonApiGetJson(`/events/${encodeURIComponent(hashQuery.value)}`, options);
  const eventHash = normalizeTonTxHash(event?.event_id);
  const externalMessageHash = normalizeTonTxHash(event?.ext_msg_hash);
  if (!event || (eventHash !== hashQuery.value && externalMessageHash !== hashQuery.value)) return null;

  const actions = (Array.isArray(event.actions) ? event.actions : [])
    .filter(action => String(action?.type || '').toLowerCase() === 'jettontransfer');
  const match = actions.find(action => {
    const transfer = action?.JettonTransfer || action?.jetton_transfer || action?.jettonTransfer || action;
    const master = normalizeTonAddress(tonApiAddress(transfer?.jetton));
    const recipient = normalizeTonAddress(tonApiAddress(transfer?.recipient || transfer?.destination));
    const source = normalizeTonAddress(tonApiAddress(transfer?.sender || transfer?.source));
    let amount;
    try { amount = BigInt(String(transfer?.amount ?? '')); } catch { return false; }
    const referenceMatches = !reference || hasReference(transfer, reference) || String(transfer?.comment || '').trim() === String(reference).trim();
    return master === normalizeTonAddress(USDT_MASTER_ADDRESS)
      && recipient === expectedDestinationOwner
      && amount === expectedAmount
      && (!expectedSource || source === expectedSource)
      && referenceMatches;
  });
  if (!match) return { status: 'mismatch', code: 'USDT_TRANSFER_MISMATCH' };
  if (event.is_scam === true || event.in_progress !== false || String(match.status || '').toLowerCase() !== 'ok') {
    return { status: 'pending', code: 'TON_TRANSACTION_NOT_FINAL' };
  }

  const transfer = match.JettonTransfer || match.jetton_transfer || match.jettonTransfer || match;
  const senderOwner = normalizeTonAddress(tonApiAddress(transfer?.sender || transfer?.source));
  const recipientJettonWallet = normalizeTonAddress(tonApiAddress(transfer?.recipients_wallet || transfer?.recipient_jetton_wallet));
  const baseTransactions = Array.isArray(match.base_transactions)
    ? match.base_transactions
    : Array.isArray(event.base_transactions) ? event.base_transactions : [];
  if (!recipientJettonWallet || !baseTransactions.length) return { status: 'pending', code: 'TON_TRANSACTION_NOT_INDEXED' };

  for (const rawHash of baseTransactions.slice(0, 20)) {
    const baseHash = normalizeTonTxHash(rawHash);
    if (!baseHash) continue;
    const transaction = await tonApiGetJson(`/blockchain/transactions/${encodeURIComponent(baseHash)}`, options);
    if (!transaction || normalizeTonAddress(tonApiAddress(transaction.account)) !== recipientJettonWallet) continue;

    const inbound = transaction.in_msg || {};
    const body = inbound.decoded_body || {};
    let receiptAmount;
    try { receiptAmount = BigInt(String(body.amount ?? '')); } catch { receiptAmount = null; }
    if (transaction.success !== true || transaction.aborted === true || inbound.bounced === true) {
      return { status: 'pending', code: 'TON_TRANSACTION_NOT_FINAL' };
    }
    if (String(inbound.decoded_op_name || '').toLowerCase() !== 'jetton_internal_transfer'
      || receiptAmount !== expectedAmount
      || normalizeTonAddress(body.from || body.sender) !== senderOwner) continue;

    const canonicalHash = normalizeTonTxHash(transaction.hash || baseHash);
    if (!canonicalHash) continue;
    return {
      status: 'verified',
      txHash: canonicalHash,
      amountRaw: String(receiptAmount),
      amount: baseUnitsToUsdt(receiptAmount),
      sourceAddress: senderOwner || '',
      destinationAddress: expectedDestinationOwner,
      destinationJettonWallet: recipientJettonWallet,
      jettonMaster: normalizeTonAddress(USDT_MASTER_ADDRESS),
      confirmedAt: new Date((Number(transaction.utime) || Math.floor(Date.now() / 1000)) * 1000)
    };
  }

  return { status: 'pending', code: 'TON_TRANSACTION_NOT_FINAL' };
}

async function findUsdtTransfer({ txHash, ownerAddress, sourceAddress, destinationAddress, amountRaw, reference }, options = {}) {
  const owner = normalizeTonAddress(ownerAddress);
  const expectedSource = sourceAddress ? normalizeTonAddress(sourceAddress) : null;
  const expectedDestinationOwner = destinationAddress ? normalizeTonAddress(destinationAddress) : owner;
  const expectedAmount = BigInt(String(amountRaw));
  if (!owner || !expectedDestinationOwner || !Number.isInteger(Number(expectedAmount)) || expectedAmount <= 0n) return { status: 'mismatch', code: 'INVALID_USDT_DETAILS' };

  // A TEP-74 transfer targets the recipient's USDT Jetton Wallet contract,
  // not necessarily the recipient's user-facing TON owner address. Keep the
  // owner address as a compatibility candidate because some indexers expose
  // the owner in their normalized transfer response.
  const expectedDestinations = new Set([expectedDestinationOwner]);
  let destinationJettonWallet = null;
  try {
    destinationJettonWallet = await getUsdtJettonWallet(expectedDestinationOwner, options);
    if (destinationJettonWallet) expectedDestinations.add(destinationJettonWallet);
  } catch {
    // The transfer endpoint remains authoritative; a provider outage is
    // surfaced by the transfer/finality query rather than accepting a guess.
  }

  let data;
  try {
    data = await tonCenterGet('/jetton/transfers', {
      owner_address: owner,
      jetton_master: USDT_MASTER_ADDRESS,
      direction: 'in',
      limit: 1000,
      sort: 'desc'
    }, options);
  } catch (error) {
    const fallback = await findUsdtTransferByTonApiEvent({ txHash, ownerAddress: owner, sourceAddress: expectedSource, destinationAddress: expectedDestinationOwner, amountRaw, reference }, options);
    if (fallback) return fallback;
    throw error;
  }
  const transfers = Array.isArray(data?.jetton_transfers) ? data.jetton_transfers : [];
  const hashQuery = txHash ? normalizeUsdtTxHashQuery(txHash) : null;
  if (txHash && !hashQuery) return { status: 'mismatch', code: 'INVALID_TX_HASH' };
  const transferHash = item => transferHashes(item)[0] || null;
  const candidates = transfers.filter(item => {
    if (!hashQuery) return true;
    const hashes = transferHashes(item);
    return hashQuery.kind === 'exact'
      ? hashes.includes(hashQuery.value)
      : hashes.some(hash => hash.startsWith(hashQuery.value));
  });

  let scopedCandidates = candidates;
  if (hashQuery?.kind === 'exact' && !candidates.length) {
    let traceIds = new Set();
    try { traceIds = await traceIdsByTransactionOrMessageHash(hashQuery.value, options); } catch { /* direct TonAPI event fallback follows */ }
    if (traceIds.size) {
      scopedCandidates = transfers.filter(item => traceIds.has(normalizeTonTxHash(item?.trace_id)));
    }
  }

  const candidate = scopedCandidates.find(item => {
    if (normalizeTonAddress(transferMaster(item)) !== normalizeTonAddress(USDT_MASTER_ADDRESS)) return false;
    if (!expectedDestinations.has(normalizeTonAddress(transferDestination(item)))) return false;
    if (expectedSource && normalizeTonAddress(transferSource(item)) !== expectedSource) return false;
    if (BigInt(String(transferAmount(item))) !== expectedAmount) return false;
    if (reference && !hasReference(item, reference)) return false;
    // Do not trust a trace-level aborted flag alone: a later wallet notification
    // can abort after the recipient Jetton Wallet has already credited the tokens.
    // The actual recipient-side transaction is checked for finality below.
    return true;
  });
  if (!candidate) {
    const fallback = await findUsdtTransferByTonApiEvent({ txHash, ownerAddress: owner, sourceAddress: expectedSource, destinationAddress: expectedDestinationOwner, amountRaw, reference }, options);
    if (fallback) return fallback;
    return { status: scopedCandidates.length ? 'mismatch' : 'pending', code: scopedCandidates.length ? 'USDT_TRANSFER_MISMATCH' : 'TON_TRANSACTION_NOT_INDEXED' };
  }
  const canonicalHash = transferHash(candidate);
  const finalityAccount = destinationJettonWallet || normalizeTonAddress(transferDestination(candidate)) || expectedDestinationOwner;
  let isFinal = false;
  if (canonicalHash) {
    try { isFinal = await transactionIsFinal(canonicalHash, options, finalityAccount); } catch { isFinal = false; }
  }
  if (!canonicalHash || !isFinal) {
    const fallback = await findUsdtTransferByTonApiEvent({ txHash, ownerAddress: owner, sourceAddress: expectedSource, destinationAddress: expectedDestinationOwner, amountRaw, reference }, options);
    if (fallback) return fallback;
    return { status: 'pending', code: 'TON_TRANSACTION_NOT_FINAL' };
  }
  return {
    status: 'verified',
    txHash: canonicalHash,
    amountRaw: String(transferAmount(candidate)),
    amount: baseUnitsToUsdt(transferAmount(candidate)),
    sourceAddress: normalizeTonAddress(transferSource(candidate)) || '',
    destinationAddress: normalizeTonAddress(transferDestination(candidate)) || '',
    jettonMaster: normalizeTonAddress(transferMaster(candidate)),
    confirmedAt: new Date((Number(candidate.transaction_now) || Math.floor(Date.now() / 1000)) * 1000)
  };
}

function messageHashFromBoc(boc) {
  const encoded = String(boc || '').trim();
  if (!encoded || encoded.length > 20000) return null;
  try {
    const roots = Cell.fromBoc(Buffer.from(encoded, 'base64'));
    return normalizeTonTxHash(roots[0]?.hash().toString('hex'));
  } catch {
    return null;
  }
}

function createUsdtReference(prefix = 'GRAMUP') {
  return `${prefix}:USDT:${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
}

module.exports = {
  USDT_MASTER_ADDRESS,
  USDT_DECIMALS,
  USDT_BASE_UNIT,
  UP_PER_USDT,
  TONCENTER_V2_BASE,
  TONAPI_BASE,
  TON_MAINNET_CHAIN,
  JETTON_TRANSFER_OPCODE,
  usdtToBaseUnits,
  baseUnitsToUsdt,
  upToUsdt,
  usdtToUp,
  tonCenterGet,
  getUsdtJettonWallet,
  getUsdtBalance,
  buildUsdtTransferBody,
  findUsdtTransfer,
  transactionIsFinal,
  findUsdtTransferByTonApiEvent,
  messageHashFromBoc,
  createUsdtReference,
  hasReference
};
