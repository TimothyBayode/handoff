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

const catalogue = [{
  id: 'follow-up-desk', title: 'Follow-up Desk', description: 'Follow up',
  category: 'Productivity', author: 'Handoff', price: '1.25',
}];

function accessHire(id, startedAt, options = {}) {
  return {
    id, kind: 'access', agentId: 'follow-up-desk', agent: 'Follow-up Desk',
    category: 'Productivity', description: 'Follow up', task: 'Follow-up Desk access',
    status: 'Active', amountStroops: '12500000', network: 'Pi Testnet',
    startedAt, completedAt: startedAt, expiresAt: options.expiresAt ?? future,
    ...(options.txid ? { txid: options.txid } : {}),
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

const devices = [
  { id: 'device-1', name: 'MacBook', agent: 'follow-up-desk', created_at: now - 120_000, last_seen_at: now, revoked_at: null },
  { id: 'device-2', name: 'Old Laptop', created_at: now - 180_000, last_seen_at: now, revoked_at: now - 30_000 },
];

test('activity events derive from live hires, payments, and devices', () => {
  const events = buildActivityEvents([
    accessHire('hire-1', today, { txid: 'a'.repeat(64) }),
    accessHire('hire-2', yesterday, { expiresAt: yesterday }),
    paymentHire('pending-1', 'open', today),
    paymentHire('approved-1', 'approved', today),
  ], devices, catalogue);

  const ids = new Set(events.map(event => event.id));
  assert.ok(ids.has('hire-hire-1-hired'));
  assert.ok(ids.has('hire-hire-1-started'));
  assert.ok(ids.has('hire-hire-1-transaction'));
  assert.ok(ids.has('hire-hire-2-ended'));
  assert.ok(ids.has('hire-pending-1-checkout'));
  assert.ok(ids.has('hire-pending-1-payment'));
  assert.ok(ids.has('hire-approved-1-payment'));
  assert.ok(ids.has('device-device-1-paired'));
  assert.ok(ids.has('device-device-2-paired'));
  assert.ok(ids.has('device-device-2-revoked'));

  const approved = events.find(event => event.id === 'hire-approved-1-payment');
  assert.equal(approved?.type, 'Payment sent');
  assert.equal(approved?.category, 'Payments');
  const pending = events.find(event => event.id === 'hire-pending-1-payment');
  assert.equal(pending?.type, 'Payment pending');
  const transaction = events.find(event => event.id === 'hire-hire-1-transaction');
  assert.equal(transaction?.transactionHash, 'a'.repeat(64));
  assert.equal(transaction?.category, 'Transactions');
  for (let index = 1; index < events.length; index += 1) {
    assert.ok(Date.parse(events[index - 1].timestamp) >= Date.parse(events[index].timestamp));
  }
});

test('activity grouping, filters, counts, and dates follow the selected period', () => {
  assert.equal(activityDateGroup(today), 'Today');
  assert.equal(activityDateGroup(yesterday), 'Yesterday');
  assert.match(activityDateGroup(older), /\d{4}/);

  const events = buildActivityEvents([
    accessHire('hire-1', today, { txid: 'b'.repeat(64) }),
    accessHire('hire-2', yesterday),
    paymentHire('pending-1', 'open', today),
  ], devices, catalogue);

  const allTime = filterActivityEvents(events, 'All', 'All time', '');
  const counts = activityCounts(allTime);
  assert.equal(counts.activities, events.length);
  assert.equal(counts.hires, 3);
  assert.equal(counts.transactions, 3);
  assert.equal(counts.ai, 0);

  const todayOnly = filterActivityEvents(events, 'All', 'Today', '');
  assert.ok(todayOnly.length > 0);
  assert.ok(todayOnly.every(event => event.dateGroup === 'Today'));

  const security = filterActivityEvents(events, 'Security', 'All time', '');
  assert.ok(security.length >= 3);
  assert.ok(security.every(event => event.category === 'Security'));

  const searched = filterActivityEvents(events, 'All', 'All time', 'checkout opened');
  assert.ok(searched.some(event => event.id === 'hire-pending-1-checkout'));
  assert.equal(filterActivityEvents(events, 'All', 'All time', 'no-such-event').length, 0);
});

test('activity exports include the required columns in the current order', () => {
  const events = buildActivityEvents([accessHire('hire-1', today, { txid: 'c'.repeat(64) })], [], catalogue);
  const rows = activityExportRows(events);
  assert.deepEqual(rows[0], ['Type', 'Category', 'Activity', 'Details', 'Time', 'Transaction']);
  assert.equal(rows.length, events.length + 1);
  const transactionRow = rows.find(row => row[0] === 'Transaction confirmed');
  assert.equal(transactionRow?.[5], 'c'.repeat(64));
});

test('activity detail routing and explorer links match Handoff paths', () => {
  assert.equal(explorerTxHref('abc', 'Pi Testnet'), 'https://blockexplorer.minepi.com/testnet/transactions/abc');
  assert.equal(explorerTxHref('abc', 'Pi Network'), 'https://blockexplorer.minepi.com/mainnet/transactions/abc');
  assert.equal(activityIdFromPath('/activity/hire-hire-1-hired/'), 'hire-hire-1-hired');
  assert.equal(activityIdFromPath('/activity/detail/'), null);
  assert.equal(activityIdFromPath('/activity/'), null);
  assert.equal(isActivityDetailPath('/activity/detail/'), true);
  assert.equal(isActivityDetailPath('/activity/hire-hire-1-hired/'), true);
  assert.equal(isActivityDetailPath('/activity/'), false);
});
