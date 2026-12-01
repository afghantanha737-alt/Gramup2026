'use strict';

// This legacy migration has no reliable conversion-rate or ledger policy for
// the current multi-currency balance model. Refuse to connect to MongoDB or
// mutate any user/deposit records until a reviewed replacement is supplied.
console.error([
  'The legacy GRAM-to-USDT migration has been retired for safety.',
  'It copied balances 1:1 across currencies and rejected pending native GRAM deposits.',
  'No database connection or changes were made.',
  'Use a separately reviewed migration with an explicit conversion policy and ledger audit.'
].join('\n'));
process.exitCode = 1;
