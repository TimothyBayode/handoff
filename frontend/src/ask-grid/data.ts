import type { CatalogueAgent } from '../commerce'

export const askSuggestions = [
  'Find me the best agent for invoice follow-ups',
  'Compare Follow-up Desk and Recap Desk',
  'Which agent can sort my customer support messages?',
  'Find an agent under 1 Pi per task',
] as const

export const askIntro = "Tell Grid what you want to accomplish. I'll find, compare, and help you hire the right agent."

export type AskMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  pending?: boolean
  recommendations?: CatalogueAgent[]
  suggestedAction?: string
  error?: string
}

export type AskConversation = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: AskMessage[]
}

const STOP_WORDS = new Set([
  'a', 'about', 'an', 'and', 'are', 'at', 'be', 'best', 'bot', 'bots', 'can', 'compare',
  'could', 'do', 'find', 'for', 'from', 'get', 'help', 'i', 'in', 'is', 'it', 'me', 'my',
  'need', 'of', 'on', 'or', 'per', 'please', 'show', 'task', 'that', 'the', 'these', 'this',
  'to', 'two', 'under', 'want', 'which', 'with', 'would', 'you', 'agent', 'agents', 'handoff',
])

const KEYWORDS: Record<string, string[]> = {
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
}

export function parseAskBudget(message: string): number | null {
  const match = message.match(
    /(?:under|below|less than|at most|max(?:imum)?(?: of)?|budget(?: of)?)\s*(?:π|pi)?\s*(\d+(?:\.\d+)?)\s*(?:π|pi|usd|usdt)?/i,
  )
  if (!match) return null
  const value = Number.parseFloat(match[1])
  return Number.isFinite(value) && value >= 0 ? value : null
}

const priceValue = (price: string) => {
  const value = Number.parseFloat(price)
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY
}

/** Returns the two named bots in mention order when a prompt asks to compare them. */
export function comparisonPair(message: string, catalogue: CatalogueAgent[]): string[] {
  if (!/\bcompare\b/i.test(message)) return []
  const lower = message.toLowerCase()
  const mentioned = catalogue
    .map(agent => ({ agent, position: lower.indexOf(agent.title.toLowerCase()) }))
    .filter(entry => entry.position >= 0)
    .sort((left, right) => left.position - right.position)
  return mentioned.length >= 2 ? mentioned.slice(0, 2).map(entry => entry.agent.id) : []
}

/** Local fallback used when the assistant request fails or returns no recommendations. */
export function recommendAgents(message: string, catalogue: CatalogueAgent[]): CatalogueAgent[] {
  const budget = parseAskBudget(message)
  const pair = comparisonPair(message, catalogue)
  if (pair.length === 2) {
    return pair
      .map(id => catalogue.find(agent => agent.id === id))
      .filter((agent): agent is CatalogueAgent => Boolean(agent))
      .filter(agent => budget === null || priceValue(agent.price) <= budget)
  }
  const tokens = (message.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [])
    .filter(token => !STOP_WORDS.has(token))
  const candidates = catalogue
    .map((agent, index) => {
      const haystack = `${agent.title} ${agent.description} ${agent.category} ${agent.author}`.toLowerCase()
      let score = 0
      for (const token of tokens) {
        if (haystack.includes(token)) score += 2
      }
      for (const keyword of KEYWORDS[agent.id] ?? []) {
        if (message.toLowerCase().includes(keyword)) score += 3
      }
      return { agent, index, score }
    })
    .filter(({ agent }) => budget === null || priceValue(agent.price) <= budget)
  const hasMatches = candidates.some(candidate => candidate.score > 0)
  candidates.sort((left, right) =>
    (hasMatches ? right.score - left.score : 0) || left.index - right.index)
  return candidates.slice(0, 4).map(candidate => candidate.agent)
}

export function localFallbackAnswer(message: string, catalogue: CatalogueAgent[]): string {
  const agents = recommendAgents(message, catalogue)
  const budget = parseAskBudget(message)
  if (comparisonPair(message, catalogue).length === 2) {
    return 'Here are the hosted bots you asked to compare. Review the comparison below, or open one to hire 30-day access with Pi.'
  }
  if (budget !== null && agents.length === 0) {
    const cheapest = [...catalogue].sort((left, right) => priceValue(left.price) - priceValue(right.price))[0]
    return cheapest
      ? `No hosted bot in the Handoff catalogue is priced at ${budget} Pi or less. The lowest-priced bot is ${cheapest.title} at ${cheapest.price} Pi.`
      : 'The Handoff catalogue does not have any active hosted bots right now.'
  }
  return agents.length
    ? `Here are hosted bots from the Handoff catalogue that may fit your goal. Compare them below, or open one to hire 30-day access with Pi.`
    : 'No hosted bots are available right now. Try asking again once the catalogue is available.'
}

export function conversationTitle(message: string): string {
  const singleLine = message.replace(/\s+/g, ' ').trim()
  if (singleLine.length <= 48) return singleLine
  return `${singleLine.slice(0, 47).trimEnd()}…`
}

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const yearDayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export function conversationDateLabel(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const today = new Date(now)
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const dayDifference = Math.round((startOfToday - startOfDate) / 86_400_000)
  if (dayDifference === 0) return 'Today'
  if (dayDifference === 1) return 'Yesterday'
  return date.getFullYear() === today.getFullYear()
    ? dayFormat.format(date)
    : yearDayFormat.format(date)
}

export function compareRecommendation(first: CatalogueAgent, second: CatalogueAgent): string {
  const firstPrice = priceValue(first.price)
  const secondPrice = priceValue(second.price)
  const priceNote = firstPrice === secondPrice
    ? `Both are priced at ${first.price} Pi for 30-day access.`
    : firstPrice < secondPrice
      ? `${first.title} costs less at ${first.price} Pi, while ${second.title} is ${second.price} Pi.`
      : `${second.title} costs less at ${second.price} Pi, while ${first.title} is ${first.price} Pi.`
  const secondNote = first.category === second.category
    ? `pick ${second.title} if you want a second hosted bot in ${second.category.toLowerCase()}.`
    : `pick ${second.title} for ${second.category.toLowerCase()}.`
  return `${priceNote} Based on catalogue fit and your selection order, ${first.title} is the stronger first choice when you need ${first.category.toLowerCase()}; ${secondNote}`
}

export function askAgentHref(agentId: string): string {
  return `/agents/?agent=${encodeURIComponent(agentId)}`
}
