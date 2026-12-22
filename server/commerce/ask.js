import { randomUUID } from 'node:crypto';
import { demand } from '../errors.js';

const MAX_MESSAGE_LENGTH = 2000;
const STOP_WORDS = new Set([
  'a', 'about', 'an', 'and', 'are', 'at', 'be', 'best', 'bot', 'bots', 'can', 'compare',
  'could', 'do', 'find', 'for', 'from', 'get', 'help', 'i', 'in', 'is', 'it', 'me', 'my',
  'need', 'of', 'on', 'or', 'per', 'please', 'show', 'task', 'that', 'the', 'these', 'this',
  'to', 'two', 'under', 'want', 'which', 'with', 'would', 'you', 'agent', 'agents', 'handoff',
]);

const KEYWORDS = {
  'follow-up-desk': [
    'invoice', 'invoices', 'follow', 'followup', 'follow-up', 'billing', 'reminder',
    'overdue', 'payment', 'payments', 'queue', 'receivables',
  ],
  'recap-desk': [
    'meeting', 'meetings', 'notes', 'recap', 'recaps', 'summary', 'summarize', 'decisions',
    'actions', 'writing', 'content', 'minutes',
  ],
  'support-reply-desk': [
    'support', 'customer', 'customers', 'ticket', 'tickets', 'message', 'messages', 'reply',
    'replies', 'service', 'urgency', 'inbox', 'inquiry', 'inquiries',
  ],
  'prospect-brief-desk': [
    'prospect', 'prospects', 'sales', 'outreach', 'lead', 'leads', 'brief', 'briefs',
    'client', 'clients', 'account', 'accounts',
  ],
};

function words(value) {
  return value.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
}

function priceValue(price) {
  const value = Number.parseFloat(price);
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
}

export function parseBudget(message) {
  const match = message.match(
    /(?:under|below|less than|at most|max(?:imum)?(?: of)?|budget(?: of)?)\s*(?:π|pi)?\s*(\d+(?:\.\d+)?)\s*(?:π|pi|usd|usdt)?/i,
  );
  if (!match) return null;
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function rankCatalogue(message, catalogue) {
  const tokens = words(message).filter(token => !STOP_WORDS.has(token));
  const budget = parseBudget(message);
  const pair = comparisonPair(message, catalogue);
  const allowed = pair.length === 2 ? new Set(pair.map(agent => agent.id)) : null;
  const candidates = catalogue
    .map((agent, index) => {
      const haystack = `${agent.title} ${agent.description} ${agent.category} ${agent.author}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) score += 2;
      }
      for (const keyword of KEYWORDS[agent.id] ?? []) {
        if (message.toLowerCase().includes(keyword)) score += 3;
      }
      return { agent, index, score };
    })
    .filter(({ agent }) => budget === null || priceValue(agent.price) <= budget)
    .filter(({ agent }) => !allowed || allowed.has(agent.id));

  const hasMatches = Boolean(allowed) || candidates.some(candidate => candidate.score > 0);
  if (allowed) {
    const order = pair.map(agent => agent.id);
    candidates.sort((left, right) => order.indexOf(left.agent.id) - order.indexOf(right.agent.id));
  } else {
    candidates.sort((left, right) =>
      (hasMatches ? right.score - left.score : 0) || left.index - right.index);
  }
  return { candidates, budget, hasMatches, comparing: Boolean(allowed) };
}

function comparisonPair(message, catalogue) {
  if (!/\bcompare\b/i.test(message)) return [];
  const lower = message.toLowerCase();
  const mentioned = catalogue
    .map(agent => ({ agent, position: lower.indexOf(agent.title.toLowerCase()) }))
    .filter(entry => entry.position >= 0)
    .sort((left, right) => left.position - right.position);
  return mentioned.length >= 2 ? mentioned.slice(0, 2).map(entry => entry.agent) : [];
}

export function buildAskResponse({ message, catalogue }) {
  demand(typeof message === 'string' && message.trim().length > 0,
    'BAD_MESSAGE', 'Ask Grid a question to get started.');
  const prompt = message.trim();
  demand(prompt.length <= MAX_MESSAGE_LENGTH,
    'MESSAGE_TOO_LONG', 'Keep your question under 2,000 characters.');

  const { candidates, budget, hasMatches, comparing } = rankCatalogue(prompt, catalogue);
  const recommendations = candidates.slice(0, 4).map(candidate => candidate.agent);

  if (budget !== null && recommendations.length === 0) {
    const cheapest = [...catalogue].sort((left, right) => priceValue(left.price) - priceValue(right.price))[0];
    return {
      id: randomUUID(),
      answer: cheapest
        ? `No hosted bot in the Handoff catalogue is priced at ${budget} Pi or less. The lowest-priced bot is ${cheapest.title} at ${cheapest.price} Pi.`
        : 'The Handoff catalogue does not have any active hosted bots right now.',
      recommendations: [],
    };
  }

  if (recommendations.length === 0) {
    return {
      id: randomUUID(),
      answer: 'The Handoff catalogue does not have any active hosted bots right now. Try again once the catalogue is available.',
      recommendations: [],
    };
  }

  const listed = recommendations
    .map(agent => `${agent.title} (${agent.price} Pi, ${agent.category})`)
    .join(', ');
  const prefix = comparing
    ? 'Here are the hosted bots you asked to compare:'
    : budget !== null
      ? `I found ${recommendations.length} hosted ${recommendations.length === 1 ? 'bot' : 'bots'} at ${budget} Pi or less:`
      : hasMatches
        ? `I found ${recommendations.length} hosted ${recommendations.length === 1 ? 'bot' : 'bots'} in the Handoff catalogue that fit your goal:`
        : `Here are hosted bots from the Handoff catalogue that may fit your goal:`;
  const answer = `${prefix} ${listed}. ${comparing ? 'Review the comparison below' : 'Compare them below'}, or open one to hire 30-day access with Pi.`;

  return {
    id: randomUUID(),
    answer,
    recommendations,
    suggestedAction: 'view',
  };
}
