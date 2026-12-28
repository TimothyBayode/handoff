import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTransactions,
  customRangeError,
  customRangeValid,
  dateFromKey,
  dateKeyFromDate,
  filterTransactions,
  formatTransactionAmount,
  formatTransactionAmountValue,
  isTransactionDetailPath,
  shortTransactionHash,
  transactionExplorerHref,
  transactionHref,
  transactionIdFromPath,
  transactionSummary,
  transactionAmountDirection,
} from '../frontend/src/transactions/data.ts';
import { transactionExportRows } from '../frontend/src/transactions/export.ts';

const DAY = 86_400_000;
const now = Date.now();
const today = new Date(now - 60_000).toISOString();
const twoDaysAgo = new Date(now - 2 * DAY).toISOString();
const tenDaysAgo = new Date(now - 10 * DAY).toISOString();
const fortyDaysAgo = new Date(now - 40 * DAY).toISOString();
const hundredDaysAgo = new Date(now - 100 * DAY).toISOString();
const future = new Date(now + 20 * DAY).toISOString();

function creditHire(id, startedAt, options = {}) {
  return {
    id, kind: 'credit', agentId: 'follow-up-desk', agent: 'Follow-up Desk',
    category: 'Productivity', description: 'Follow up', task: 'Follow-up Desk job credit',
    status: options.remaining === 0 ? 'Used' : 'Available',
    amountStroops: options.amountStroops ?? '12500000',
    network: options.network ?? 'Pi Testnet', startedAt,
    completedAt: options.completedAt ?? startedAt,
    ...(options.remaining !== undefined ? { remaining: options.remaining } : {}),
    ...(options.txid ? { txid: options.txid } : {}),
    ...(options.memo ? { memo: options.memo } : {}),
  };
}

function jobHire(id, startedAt) {
  return {
    id, kind: 'job', agentId: 'follow-up-desk', agent: 'Follow-up Desk',
    category: 'Productivity', description: 'Follow up', task: 'invoices.csv',
    status: 'Completed', amountStroops: '', network: '', startedAt,
    completedAt: startedAt, expiresAt: future, state: 'completed',
    draftCount: 2, approvedCount: 1,
  };
}

function paymentHire(id, state, startedAt, options = {}) {
  return {
    id, kind: 'payment', agentId: 'prospect-brief-desk', agent: 'Prospect Brief Desk',
    category: 'Sales', description: 'Brief prospects', task: 'Prospect Brief Desk checkout',
    status: state === 'approved' ? 'Payment Pending' : 'Awaiting Payment',
    amountStroops: options.amountStroops ?? '15000000',
    network: options.network ?? 'Pi Testnet', startedAt,
    expiresAt: future, state,
    ...(options.memo ? { memo: options.memo } : {}),
  };
}

test('transactions derive from credits and payments while hosted jobs add no Pi payment', () => {
  const txid = 'a'.repeat(64);
  const transactions = buildTransactions([
    creditHire('credit-1', today, { txid, memo: 'Handoff Follow-up Desk / 1 job' }),
    jobHire('job-1', today),
    paymentHire('pending-1', 'open', twoDaysAgo),
    paymentHire('approved-1', 'approved', tenDaysAgo),
  ]);

  assert.equal(transactions.length, 3);
  const hire = transactions.find(item => item.linkedHireId === 'credit-1');
  assert.equal(hire?.type, 'Agent Hire');
  assert.equal(hire?.status, 'Confirmed');
  assert.equal(hire?.description, 'Handoff Follow-up Desk / 1 job');
  assert.equal(hire?.amountStroops, '-12500000');
  assert.equal(hire?.asset, 'Pi');
  assert.equal(hire?.txid, txid);
  assert.ok(hire?.confirmedAt);
  assert.equal(transactions.some(item => item.linkedHireId === 'job-1'), false);

  const pending = transactions.find(item => item.linkedHireId === 'pending-1');
  assert.equal(pending?.type, 'Payment');
  assert.equal(pending?.status, 'Pending');
  assert.equal(pending?.description, 'Pi payment for Prospect Brief Desk job credit');
  assert.equal(pending?.confirmedAt, undefined);
  assert.equal(pending?.txid, undefined);

  const approved = transactions.find(item => item.linkedHireId === 'approved-1');
  assert.equal(approved?.status, 'Awaiting Signature');

  for (let index = 1; index < transactions.length; index += 1) {
    assert.ok(Date.parse(transactions[index - 1].timestamp) >= Date.parse(transactions[index].timestamp));
  }
});

test('transaction summary totals complete amounts and pending volume', () => {
  const transactions = buildTransactions([
    creditHire('credit-1', today, { amountStroops: '12500000' }),
    creditHire('credit-2', twoDaysAgo, { amountStroops: '7500000' }),
    paymentHire('pending-1', 'open', tenDaysAgo, { amountStroops: '15000000' }),
  ]);
  const summary = transactionSummary(transactions);
  assert.equal(summary.count, 3);
  assert.equal(summary.totalVolumeStroops, '35000000');
  assert.equal(summary.totalSpentStroops, '35000000');
  assert.equal(summary.pendingStroops, '15000000');

  const empty = transactionSummary([]);
  assert.deepEqual(empty, {
    totalVolumeStroops: '0', totalSpentStroops: '0', pendingStroops: '0', count: 0,
  });
});

test('transaction type, status, network, asset, and text filters use live records', () => {
  const transactions = buildTransactions([
    creditHire('credit-1', today, { txid: 'f'.repeat(64) }),
    creditHire('credit-2', twoDaysAgo, { network: 'Pi Network' }),
    paymentHire('pending-1', 'open', tenDaysAgo),
    paymentHire('approved-1', 'approved', tenDaysAgo),
  ]);

  const count = (options) => filterTransactions(transactions, { now, ...options }).length;
  assert.equal(count({ filter: 'All' }), 4);
  assert.equal(count({ filter: 'Hires' }), 2);
  assert.equal(count({ filter: 'Payments' }), 2);
  assert.equal(count({ filter: 'Earnings' }), 0);
  assert.equal(count({ filter: 'Contract Interactions' }), 0);
  assert.equal(count({ filter: 'Pending' }), 2);
  assert.equal(count({ filter: 'Failed' }), 0);

  assert.equal(count({ network: 'Pi Network' }), 1);
  assert.equal(count({ network: 'Pi Testnet' }), 3);
  assert.equal(count({ asset: 'Pi' }), 4);
  assert.equal(count({ asset: 'USDT' }), 0);

  assert.equal(count({ query: 'Agent Hire' }), 2);
  assert.equal(count({ query: 'Prospect Brief Desk' }), 2);
  assert.equal(count({ query: '1 job credit' }), 2);
  assert.equal(count({ query: 'Awaiting Signature' }), 1);
  assert.equal(count({ query: 'ffffffff' }), 1);
  assert.equal(count({ query: 'no-such-transaction' }), 0);

  const failed = [{
    ...transactions[0],
    id: 'failed-1',
    status: 'Failed',
    failureReason: 'Transaction reverted.',
  }, {
    ...transactions[0],
    id: 'rejected-1',
    status: 'Rejected',
  }];
  assert.equal(filterTransactions(failed, { filter: 'Failed' }).length, 2);
});

test('period filters and custom date ranges follow transaction timestamps', () => {
  const transactions = buildTransactions([
    creditHire('credit-today', today),
    creditHire('credit-2d', twoDaysAgo),
    creditHire('credit-10d', tenDaysAgo),
    creditHire('credit-40d', fortyDaysAgo),
    creditHire('credit-100d', hundredDaysAgo),
  ]);
  const count = (period, range = null) => filterTransactions(transactions, {
    period, range, now,
  }).length;

  assert.equal(count('All time'), 5);
  assert.equal(count('1D'), 1);
  assert.equal(count('7D'), 2);
  assert.equal(count('1W'), 2);
  assert.equal(count('4W'), 3);
  assert.equal(count('1M'), 3);
  assert.equal(count('3M'), 4);

  assert.equal(customRangeError(null), 'Choose both a start and an end date.');
  assert.equal(customRangeError({ start: '2026-05-01', end: '' }), 'Choose both a start and an end date.');
  assert.equal(customRangeValid({ start: '2026-05-10', end: '2026-05-01' }), false);
  assert.equal(customRangeValid({ start: '2026-01-01', end: '2026-12-31' }), false);
  assert.equal(customRangeValid({ start: '2026-03-01', end: '2026-05-01' }), true);
  assert.match(customRangeError({ start: '2026-01-01', end: '2026-12-31' }), /155 days or less/);

  const localNoon = (year, month, day) => new Date(year, month - 1, day, 12).toISOString();
  const customTransactions = buildTransactions([
    creditHire('in-range', localNoon(2026, 5, 10)),
    creditHire('end-day', localNoon(2026, 5, 15)),
    creditHire('out-of-range', localNoon(2026, 5, 20)),
    creditHire('before-range', localNoon(2026, 4, 30)),
  ]);
  const filtered = filterTransactions(customTransactions, {
    period: 'Custom',
    range: { start: '2026-05-01', end: '2026-05-15' },
  });
  assert.deepEqual(filtered.map(item => item.linkedHireId).sort(), ['end-day', 'in-range']);
  assert.equal(dateKeyFromDate(dateFromKey('2026-05-01')), '2026-05-01');
  assert.equal(dateFromKey('2026-02-30'), null);
});

test('transaction amount formatting shows signed values and an em dash for zero', () => {
  assert.equal(formatTransactionAmount('-12500000'), '-1.25');
  assert.equal(formatTransactionAmount('7500000'), '+0.75');
  assert.equal(formatTransactionAmount('0'), '—');
  assert.equal(formatTransactionAmountValue('-12500000'), '-1.25');
  assert.equal(formatTransactionAmountValue('7500000'), '0.75');
  assert.equal(transactionAmountDirection('1'), 'credit');
  assert.equal(transactionAmountDirection('-1'), 'debit');
  assert.equal(transactionAmountDirection('0'), 'zero');
});

test('transaction exports include every required column in order', () => {
  const txid = 'b'.repeat(64);
  const transactions = buildTransactions([
    creditHire('credit-1', today, { txid, memo: 'Follow-up credit' }),
  ]);
  const rows = transactionExportRows(transactions);
  assert.deepEqual(rows[0], [
    'Date', 'Type', 'Agent', 'Description', 'Amount', 'Asset', 'Network', 'Status', 'Transaction',
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], [
    rows[1][0], 'Agent Hire', 'Follow-up Desk', 'Follow-up credit', '-1.25',
    'Pi', 'Pi Testnet', 'Confirmed', txid,
  ]);
});

test('transaction detail routing, hashes, and explorer links match Handoff paths', () => {
  assert.equal(transactionHref('abc'), '/transactions/abc/');
  assert.equal(transactionIdFromPath('/transactions/transaction-credit-1/'), 'transaction-credit-1');
  assert.equal(transactionIdFromPath('/transactions/detail/'), null);
  assert.equal(transactionIdFromPath('/transactions/'), null);
  assert.equal(isTransactionDetailPath('/transactions/detail/'), true);
  assert.equal(isTransactionDetailPath('/transactions/transaction-credit-1/'), true);
  assert.equal(isTransactionDetailPath('/transactions/'), false);
  assert.equal(shortTransactionHash('a'.repeat(64)), `${'a'.repeat(8)}…${'a'.repeat(6)}`);
  assert.equal(transactionExplorerHref('abc', 'Pi Testnet'),
    'https://blockexplorer.minepi.com/testnet/transactions/abc');
  assert.equal(transactionExplorerHref('abc', 'Pi Network'),
    'https://blockexplorer.minepi.com/mainnet/transactions/abc');
});
