import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { openEmbeddedCommerceDatabase } from '../server/commerce/embedded.js';
import { commerceConfig } from '../server/commerce/config.js';
import { createCommerceApp } from '../server/commerce/app.js';
import { createDevPreview } from '../server/commerce/dev-preview.js';
import { buildAskResponse, parseBudget, rankCatalogue } from '../server/commerce/ask.js';
import {
  askAgentHref,
  compareRecommendation,
  comparisonPair,
  conversationDateLabel,
  conversationTitle,
  localFallbackAnswer,
  parseAskBudget,
  recommendAgents,
} from '../frontend/src/ask-grid/data.ts';

const catalogue = [
  {
    id: 'follow-up-desk', title: 'Follow-up Desk',
    description: 'Turns your Pi invoice register into a source-linked follow-up queue.',
    category: 'Productivity', author: 'Handoff', price: '1.25',
  },
  {
    id: 'prospect-brief-desk', title: 'Prospect Brief Desk',
    description: 'Turns prospect notes into a concise brief with open questions and an outreach angle.',
    category: 'Sales', author: 'Handoff', price: '1.5',
  },
  {
    id: 'recap-desk', title: 'Recap Desk',
    description: 'Reviews meeting notes and drafts a recap with clear decisions and next steps.',
    category: 'Writing & Content', author: 'Handoff', price: '0.75',
  },
  {
    id: 'support-reply-desk', title: 'Support Reply Desk',
    description: 'Sorts customer messages by urgency and drafts source-linked replies for your review.',
    category: 'Customer Service', author: 'Handoff', price: '1',
  },
];

const listen = app => new Promise(resolve => {
  const server = app.listen(0, '127.0.0.1', () => resolve(server));
});

test('Ask Grid budget parsing reads Pi budgets from natural language', () => {
  for (const [message, expected] of [
    ['Find an agent under 1 Pi per task', 1],
    ['Show me something below 0.5π', 0.5],
    ['Max of 2 USDT', 2],
    ['Budget of 3', 3],
  ]) {
    assert.equal(parseBudget(message), expected);
    assert.equal(parseAskBudget(message), expected);
  }
  assert.equal(parseBudget('Find me the best agent for invoice follow-ups'), null);
  assert.equal(parseAskBudget('Find me the best agent for invoice follow-ups'), null);
});

test('Ask Grid ranks the live catalogue by keywords and enforces a Pi budget', () => {
  assert.equal(rankCatalogue('Find me the best agent for invoice follow-ups', catalogue)
    .candidates[0].agent.id, 'follow-up-desk');
  assert.equal(rankCatalogue('Which agent can sort my customer support messages?', catalogue)
    .candidates[0].agent.id, 'support-reply-desk');
  assert.equal(rankCatalogue('Review my meeting notes', catalogue)
    .candidates[0].agent.id, 'recap-desk');

  const budget = rankCatalogue('Find an agent under 1 Pi per task', catalogue);
  assert.equal(budget.budget, 1);
  assert.deepEqual(budget.candidates.map(candidate => candidate.agent.id).sort(),
    ['recap-desk', 'support-reply-desk']);

  const all = buildAskResponse({ message: 'Find me an agent', catalogue });
  assert.equal(all.recommendations.length, 4);
  assert.equal(all.suggestedAction, 'view');
  assert.match(all.answer, /Here are hosted bots from the Handoff catalogue/);
  assert.match(all.answer, /Follow-up Desk \(1\.25 Pi, Productivity\)/);
  assert.match(all.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(all.id, buildAskResponse({ message: 'Find me an agent', catalogue }).id);
});

test('Ask Grid compare prompts keep the named bots in mention order', () => {
  const response = buildAskResponse({ message: 'Compare Follow-up Desk and Recap Desk', catalogue });
  assert.deepEqual(response.recommendations.map(agent => agent.id),
    ['follow-up-desk', 'recap-desk']);
  assert.match(response.answer, /hosted bots you asked to compare/);
  assert.match(response.answer, /Review the comparison below/);
  const reversed = buildAskResponse({ message: 'Compare Recap Desk and Follow-up Desk', catalogue });
  assert.deepEqual(reversed.recommendations.map(agent => agent.id),
    ['recap-desk', 'follow-up-desk']);
  assert.deepEqual(comparisonPair('Compare Follow-up Desk and Recap Desk', catalogue),
    ['follow-up-desk', 'recap-desk']);
  assert.deepEqual(comparisonPair('Find me a follow-up agent', catalogue), []);
  assert.deepEqual(recommendAgents('Compare Follow-up Desk and Recap Desk', catalogue)
    .map(agent => agent.id), ['follow-up-desk', 'recap-desk']);
  assert.match(localFallbackAnswer('Compare Follow-up Desk and Recap Desk', catalogue),
    /Review the comparison below/);
});

test('Ask Grid explains an empty budget match without inventing listings', () => {
  const response = buildAskResponse({ message: 'Find an agent under 0.1 Pi per task', catalogue });
  assert.equal(response.recommendations.length, 0);
  assert.equal(response.suggestedAction, undefined);
  assert.match(response.answer, /lowest-priced bot is Recap Desk at 0\.75 Pi/);

  const empty = buildAskResponse({ message: 'Find an agent', catalogue: [] });
  assert.equal(empty.recommendations.length, 0);
  assert.match(empty.answer, /does not have any active hosted bots/);

  assert.throws(() => buildAskResponse({ message: '   ', catalogue }), /Ask Grid a question/);
  assert.throws(() => buildAskResponse({ message: 'x'.repeat(2001), catalogue }), /under 2,000 characters/);
});

test('Ask Grid local fallback matches server ranking and suggestions', () => {
  assert.equal(recommendAgents('invoice follow-ups', catalogue)[0].id, 'follow-up-desk');
  assert.equal(recommendAgents('customer support messages', catalogue)[0].id, 'support-reply-desk');
  assert.deepEqual(recommendAgents('under 1 Pi per task', catalogue).map(agent => agent.id).sort(),
    ['recap-desk', 'support-reply-desk']);
  assert.equal(recommendAgents('anything', catalogue).length, 4);
  assert.deepEqual(recommendAgents('anything', []), []);
  assert.match(localFallbackAnswer('under 0.1 Pi', catalogue), /lowest-priced bot is Recap Desk/);
  assert.match(localFallbackAnswer('anything', []), /No hosted bots are available/);
  assert.match(localFallbackAnswer('invoice follow-ups', catalogue), /Compare them below/);
});

test('Ask Grid conversation helpers format titles, dates, links, and comparisons', () => {
  assert.equal(conversationTitle('  Find me an agent  '), 'Find me an agent');
  assert.equal(conversationTitle('x'.repeat(60)).endsWith('…'), true);
  assert.ok(conversationTitle('x'.repeat(60)).length <= 48);
  const now = new Date(2026, 11, 22, 12).getTime();
  assert.equal(conversationDateLabel(new Date(2026, 11, 22, 8).getTime(), now), 'Today');
  assert.equal(conversationDateLabel(new Date(2026, 11, 21, 8).getTime(), now), 'Yesterday');
  assert.equal(conversationDateLabel(new Date(2026, 8, 3, 8).getTime(), now), 'Sep 3');
  assert.equal(conversationDateLabel(new Date(2025, 8, 3, 8).getTime(), now), 'Sep 3, 2025');
  assert.equal(askAgentHref('follow-up-desk'), '/agents/?agent=follow-up-desk');
  const comparison = compareRecommendation(catalogue[0], catalogue[2]);
  assert.match(comparison, /Follow-up Desk is the stronger first choice/);
  assert.match(comparison, /Recap Desk costs less at 0\.75 Pi/);
  assert.match(compareRecommendation(catalogue[2], catalogue[0]), /Recap Desk is the stronger first choice/);
});

test('Ask Grid endpoint requires a session and CSRF, then answers from the live catalogue', async t => {
  const db = await openEmbeddedCommerceDatabase(':memory:');
  const config = commerceConfig({
    HANDOFF_PI_AUTH_ENABLED: '0',
    HANDOFF_PI_CHECKOUT_ENABLED: '0',
    HANDOFF_PI_NETWORK: 'Pi Testnet',
    HANDOFF_PI_SANDBOX: '1',
  });
  const preview = createDevPreview({ database: db, config });
  await preview.prepare();

  const app = express();
  const server = await listen(app);
  const base = `http://127.0.0.1:${server.address().port}`;
  config.origin = base;
  config.origins = new Set([base]);
  app.use('/api/commerce', createCommerceApp({ config, database: db, previewSession: preview.session }));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await db.close();
  });

  const anonymous = await fetch(`${base}/api/commerce/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ message: 'Find an invoice agent' }),
  });
  assert.equal(anonymous.status, 401);

  const sessionResponse = await fetch(`${base}/api/commerce/session`);
  const session = await sessionResponse.json();
  const cookie = sessionResponse.headers.get('set-cookie').split(';')[0];

  const noCsrf = await fetch(`${base}/api/commerce/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base, Cookie: cookie },
    body: JSON.stringify({ message: 'Find an invoice agent' }),
  });
  assert.equal(noCsrf.status, 403);

  const response = await fetch(`${base}/api/commerce/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: base,
      Cookie: cookie,
      'X-Handoff-CSRF': session.csrf,
    },
    body: JSON.stringify({ message: 'Find an agent under 1 Pi per task', previousMessages: [] }),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.match(body.answer, /2 hosted bots at 1 Pi or less/);
  assert.deepEqual(body.recommendations.map(agent => agent.id).sort(),
    ['recap-desk', 'support-reply-desk']);
  assert.equal(body.suggestedAction, 'view');
});
