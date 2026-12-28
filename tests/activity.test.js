import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activityCounts,
  activityDateGroup,
  activityIdFromPath,
  buildActivityEvents,
  explorerTxHref,
  filterActivityEvents,
  isActivityDetailPath,
} from '../frontend/src/activity/data.ts';
import { activityExportRows } from '../frontend/src/activity/export.ts';

const DAY = 86_400_000;
const now = Date.now();
const today = new Date(now - 60_000).toISOString();
const yesterday = new Date(now - DAY - 60_000).toISOString();
const older = new Date(now - 5 * DAY).toISOString();
const future = new Date(now + 20 * DAY).toISOString();

function creditHire(id, startedAt, options = {}) {
  const total = options.total ?? 1;
  const used = options.used ?? 0;
  const remaining = options.remaining ?? Math.max(0, total - used);
  return {
    id, kind: 'credit', agentId: 'follow-up-desk', agent: 'Follow-up Desk',
    category: 'Productivity', description: 'Follow up', task: 'Follow-up Desk job credit',
    status: remaining > 0 ? 'Available' : 'Used', amountStroops: '12500000',
    network: 'Pi Testnet', startedAt,
    ...(options.completedAt ? { completedAt: options.completedAt } : { completedAt: startedAt }),
    total, used, remaining,
    ...(options.txid ? { txid: options.txid } : {}),
  };
}

function jobHire(id, state, startedAt, options = {}) {
  return {
    id, kind: 'job', agentId: 'follow-up-desk', agent: 'Follow-up Desk',
    category: 'Productivity', description: 'Follow up', task: options.name ?? 'invoices.csv',
    status: state === 'completed' ? 'Completed' : state === 'failed' ? 'Failed' : 'Running',
    amountStroops: '', network: '', startedAt,
    ...(options.finishedAt ? { completedAt: options.finishedAt } : {}),
    expiresAt: future, state,
    draftCount: options.draftCount ?? 0,
    approvedCount: options.approvedCount ?? 0,
    ...(options.jobError ? { jobError: options.jobError } : {}),
  };
}

function paymentHire(id, state, startedAt) {
  return {
    id, kind: 'payment', agentId: 'follow-up-desk', agent: 'Follow-up Desk',
    category: 'Productivity', description: 'Follow up', task: 'Follow-up Desk checkout',
    status: state === 'approved' ? 'Payment Pending' : 'Awaiting Payment',
    amountStroops: '12500000', network: 'Pi Testnet', startedAt,
    expiresAt: future, state,
  };
}

test('activity events derive from live credits, hosted jobs, and payments', () => {
  const events = buildActivityEvents([
    creditHire('credit-1', today, { txid: 'a'.repeat(64) }),
    creditHire('credit-2', yesterday, { used: 1, remaining: 0 }),
    jobHire('job-1', 'completed', today, { draftCount: 2, approvedCount: 1 }),
    jobHire('job-2', 'failed', today, { jobError: 'MODEL_UNAVAILABLE' }),
    paymentHire('pending-1', 'open', today),
    paymentHire('approved-1', 'approved', today),
  ]);

  const ids = new Set(events.map(event => event.id));
  assert.ok(ids.has('hire-credit-1-credit'));
  assert.ok(ids.has('hire-credit-1-transaction'));
  assert.ok(ids.has('hire-credit-2-credit'));
  assert.ok(ids.has('hire-credit-2-transaction'));
  assert.ok(ids.has('hire-job-1-job-start'));
  assert.ok(ids.has('hire-job-1-job-complete'));
  assert.ok(ids.has('hire-job-1-drafts-ready'));
  assert.ok(ids.has('hire-job-1-drafts-approved'));
  assert.ok(ids.has('hire-job-2-job-failed'));
  assert.ok(ids.has('hire-pending-1-checkout'));
  assert.ok(ids.has('hire-pending-1-payment'));
  assert.ok(ids.has('hire-approved-1-payment'));
  assert.equal(ids.has('hire-job-2-drafts-ready'), false);

  const approvedPayment = events.find(event => event.id === 'hire-approved-1-payment');
  assert.equal(approvedPayment?.type, 'Payment sent');
  assert.equal(approvedPayment?.category, 'Payments');
  const pendingPayment = events.find(event => event.id === 'hire-pending-1-payment');
  assert.equal(pendingPayment?.type, 'Payment pending');
  const transaction = events.find(event => event.id === 'hire-credit-1-transaction');
  assert.equal(transaction?.transactionHash, 'a'.repeat(64));
  assert.equal(transaction?.category, 'Transactions');
  const failedJob = events.find(event => event.id === 'hire-job-2-job-failed');
  assert.equal(failedJob?.type, 'Hosted job failed');
  assert.match(failedJob?.description ?? '', /MODEL_UNAVAILABLE/);
  for (let index = 1; index < events.length; index += 1) {
    assert.ok(Date.parse(events[index - 1].timestamp) >= Date.parse(events[index].timestamp));
  }
});

test('activity grouping, filters, counts, and dates follow the selected period', () => {
  assert.equal(activityDateGroup(today), 'Today');
  assert.equal(activityDateGroup(yesterday), 'Yesterday');
  assert.match(activityDateGroup(older), /\d{4}/);

  const events = buildActivityEvents([
    creditHire('credit-1', today, { txid: 'b'.repeat(64) }),
    creditHire('credit-2', yesterday),
    jobHire('job-1', 'completed', today, { draftCount: 2, approvedCount: 1 }),
    paymentHire('pending-1', 'open', today),
  ]);

  const allTime = filterActivityEvents(events, 'All', 'All time', '');
  const counts = activityCounts(allTime);
  assert.equal(counts.activities, events.length);
  assert.equal(counts.hires, 3);
  assert.equal(counts.transactions, 3);
  assert.equal(counts.ai, 2);

  const todayOnly = filterActivityEvents(events, 'All', 'Today', '');
  assert.ok(todayOnly.length > 0);
  assert.ok(todayOnly.every(event => event.dateGroup === 'Today'));

  const ai = filterActivityEvents(events, 'AI', 'All time', '');
  assert.equal(ai.length, 2);
  assert.ok(ai.every(event => event.category === 'AI'));

  const security = filterActivityEvents(events, 'Security', 'All time', '');
  assert.equal(security.length, 0);

  const searched = filterActivityEvents(events, 'All', 'All time', 'checkout opened');
  assert.ok(searched.some(event => event.id === 'hire-pending-1-checkout'));
  assert.equal(filterActivityEvents(events, 'All', 'All time', 'no-such-event').length, 0);
});

test('activity exports include the required columns in the current order', () => {
  const events = buildActivityEvents([creditHire('credit-1', today, { txid: 'c'.repeat(64) })]);
  const rows = activityExportRows(events);
  assert.deepEqual(rows[0], ['Type', 'Category', 'Activity', 'Details', 'Time', 'Transaction']);
  assert.equal(rows.length, events.length + 1);
  const transactionRow = rows.find(row => row[0] === 'Transaction confirmed');
  assert.equal(transactionRow?.[5], 'c'.repeat(64));
});

test('activity detail routing and explorer links match Handoff paths', () => {
  assert.equal(explorerTxHref('abc', 'Pi Testnet'), 'https://blockexplorer.minepi.com/testnet/transactions/abc');
  assert.equal(explorerTxHref('abc', 'Pi Network'), 'https://blockexplorer.minepi.com/mainnet/transactions/abc');
  assert.equal(activityIdFromPath('/activity/hire-credit-1-credit/'), 'hire-credit-1-credit');
  assert.equal(activityIdFromPath('/activity/detail/'), null);
  assert.equal(activityIdFromPath('/activity/'), null);
  assert.equal(isActivityDetailPath('/activity/detail/'), true);
  assert.equal(isActivityDetailPath('/activity/hire-credit-1-credit/'), true);
  assert.equal(isActivityDetailPath('/activity/'), false);
});
