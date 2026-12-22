import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowUpRight, BotMessageSquare, Paperclip, Send, SquarePen } from 'lucide-react'
import AskGridShell from '../components/ask-grid/ask-grid-shell'
import AskAgentCard from '../components/ask-grid/ask-agent-card'
import ConversationHistory from '../components/ask-grid/conversation-history'
import PrepareHireDialog from '../components/ask-grid/prepare-hire-dialog'
import {
  askIntro,
  askSuggestions,
  compareRecommendation,
  comparisonPair,
  conversationTitle,
  localFallbackAnswer,
  recommendAgents,
  type AskConversation,
  type AskMessage,
} from '../ask-grid/data'
import { askGrid, type CatalogueAgent } from '../commerce'
import { fetchCommerceConfig } from '../pi-auth'
import { useAccountData } from '../purchases'

const HISTORY_LIMIT = 20

function makeId() {
  return globalThis.crypto?.randomUUID?.() ??
    `ask-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

function readStoredConversations(key: string): AskConversation[] {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((value): AskConversation[] => {
      if (!value || typeof value !== 'object') return []
      const item = value as Partial<AskConversation>
      if (typeof item.id !== 'string' || typeof item.title !== 'string' ||
          typeof item.createdAt !== 'number' || typeof item.updatedAt !== 'number' ||
          !Array.isArray(item.messages)) return []
      const messages = item.messages.flatMap((message): AskMessage[] => {
        if (!message || typeof message !== 'object') return []
        const entry = message as Partial<AskMessage>
        if ((entry.role !== 'user' && entry.role !== 'assistant') ||
            typeof entry.id !== 'string' || typeof entry.content !== 'string' ||
            entry.pending) return []
        return [{
          id: entry.id,
          role: entry.role,
          content: entry.content,
          ...(Array.isArray(entry.recommendations) ? { recommendations: entry.recommendations } : {}),
          ...(typeof entry.suggestedAction === 'string' ? { suggestedAction: entry.suggestedAction } : {}),
          ...(typeof entry.error === 'string' ? { error: entry.error } : {}),
        }]
      })
      if (!messages.length) return []
      return [{
        id: item.id,
        title: item.title,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        messages,
      }]
    }).slice(0, HISTORY_LIMIT)
  } catch {
    return []
  }
}

function recommendationCards(
  message: AskMessage,
  handlers: {
    selectedId: string | null
    compareIds: string[]
    onSelect: (id: string) => void
    onCompare: (id: string) => void
    onHire: (agent: CatalogueAgent) => void
  },
) {
  return message.recommendations?.map(agent => (
    <AskAgentCard
      key={agent.id}
      agent={agent}
      selected={handlers.selectedId === agent.id}
      compared={handlers.compareIds.includes(agent.id)}
      compareDisabled={handlers.compareIds.length >= 2 && !handlers.compareIds.includes(agent.id)}
      onSelect={() => handlers.onSelect(agent.id)}
      onCompare={() => handlers.onCompare(agent.id)}
      onHire={() => handlers.onHire(agent)}
    />
  ))
}

export default function AskGridPage() {
  const { account, catalogue, catalogueLoading, loading, signedOut, error, hydrated, reload } = useAccountData()
  const [conversations, setConversations] = useState<AskConversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [historyCollapsed, setHistoryCollapsed] = useState(false)
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [historyOwner, setHistoryOwner] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [network, setNetwork] = useState('Pi Network')
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [hireTarget, setHireTarget] = useState<CatalogueAgent | null>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const activeConversationRef = useRef<string | null>(null)

  useEffect(() => {
    activeConversationRef.current = activeConversationId
  }, [activeConversationId])

  const activeConversation = activeConversationId
    ? conversations.find(conversation => conversation.id === activeConversationId) ?? null
    : null
  const messages = activeConversation?.messages ?? []
  const catalogueMap = useMemo(
    () => new Map(catalogue.map(agent => [agent.id, agent])),
    [catalogue],
  )
  const compareAgents = compareIds
    .map(id => catalogueMap.get(id))
    .filter((agent): agent is CatalogueAgent => Boolean(agent))

  useEffect(() => {
    if (!hydrated || !account) return
    const controller = new AbortController()
    void fetchCommerceConfig(controller.signal)
      .then(config => {
        if (!controller.signal.aborted) setNetwork(config.network)
      })
      .catch(() => {
        // Keep the default Pi network label if config is unavailable.
      })
    return () => controller.abort()
  }, [hydrated, account?.id])

  useEffect(() => {
    if (!hydrated || !account?.id) {
      setHistoryLoaded(false)
      setHistoryOwner(null)
      return
    }
    setConversations(readStoredConversations(`handoff.ask-grid.${account.id}`))
    setActiveConversationId(null)
    setCompareIds([])
    setSelectedAgentId(null)
    setHistoryOwner(account.id)
    setHistoryLoaded(true)
  }, [hydrated, account?.id])

  useEffect(() => {
    if (!historyLoaded || !account?.id || historyOwner !== account.id) return
    try {
      localStorage.setItem(
        `handoff.ask-grid.${account.id}`,
        JSON.stringify(conversations.slice(0, HISTORY_LIMIT)),
      )
    } catch {
      // Conversation history is a local convenience if browser storage is unavailable.
    }
  }, [conversations, historyLoaded, historyOwner, account?.id])

  function updateAssistantMessage(
    conversationId: string,
    messageId: string,
    patch: Partial<AskMessage>,
  ) {
    setConversations(current => current.map(conversation => conversation.id === conversationId
      ? {
          ...conversation,
          updatedAt: Date.now(),
          messages: conversation.messages.map(message => message.id === messageId
            ? { ...message, ...patch }
            : message),
        }
      : conversation))
  }

  async function submitPrompt(rawPrompt: string) {
    const prompt = rawPrompt.trim()
    if (!prompt || submitting) return
    setDraft('')
    setSubmitting(true)
    setSelectedAgentId(null)
    setCompareIds([])

    const now = Date.now()
    const conversationId = activeConversation?.id ?? makeId()
    const userMessage: AskMessage = {
      id: makeId(),
      role: 'user',
      content: prompt,
    }
    const assistantId = makeId()
    const placeholder: AskMessage = {
      id: assistantId,
      role: 'assistant',
      content: 'Thinking…',
      pending: true,
    }

    if (activeConversation) {
      setConversations(current => current.map(conversation => conversation.id === activeConversation.id
        ? {
            ...conversation,
            updatedAt: now,
            messages: [...conversation.messages, userMessage, placeholder],
          }
        : conversation))
    } else {
      const created: AskConversation = {
        id: conversationId,
        title: conversationTitle(prompt),
        createdAt: now,
        updatedAt: now,
        messages: [userMessage, placeholder],
      }
      setConversations(current => [created, ...current])
      setActiveConversationId(conversationId)
    }

    try {
      const result = await askGrid(prompt)
      const recommendations = result.recommendations.length
        ? result.recommendations
        : recommendAgents(prompt, catalogue)
      updateAssistantMessage(conversationId, assistantId, {
        content: result.answer,
        pending: false,
        recommendations,
        ...(result.suggestedAction ? { suggestedAction: result.suggestedAction }
          : recommendations.length ? { suggestedAction: 'view' } : {}),
      })
      const pair = comparisonPair(prompt, catalogue)
        .filter(id => recommendations.some(agent => agent.id === id))
      if (pair.length === 2 && activeConversationRef.current === conversationId) {
        setCompareIds(pair)
      }
    } catch (failure) {
      const recommendations = recommendAgents(prompt, catalogue)
      updateAssistantMessage(conversationId, assistantId, {
        content: localFallbackAnswer(prompt, catalogue),
        pending: false,
        recommendations,
        ...(recommendations.length ? { suggestedAction: 'view' } : {}),
        error: failure instanceof Error
          ? failure.message
          : 'Grid could not answer that question. Try again.',
      })
      const pair = comparisonPair(prompt, catalogue)
        .filter(id => recommendations.some(agent => agent.id === id))
      if (pair.length === 2 && activeConversationRef.current === conversationId) {
        setCompareIds(pair)
      }
    } finally {
      setSubmitting(false)
    }
  }

  function selectConversation(id: string) {
    setActiveConversationId(id)
    setSelectedAgentId(null)
    setCompareIds([])
    setDraft('')
  }

  function startNewConversation() {
    setActiveConversationId(null)
    setSelectedAgentId(null)
    setCompareIds([])
    setDraft('')
    requestAnimationFrame(() => textarea.current?.focus())
  }

  function toggleCompare(id: string) {
    setCompareIds(current => {
      if (current.includes(id)) return current.filter(item => item !== id)
      if (current.length >= 2) return current
      return [...current, id]
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitPrompt(draft)
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      if (!submitting && draft.trim()) event.currentTarget.form?.requestSubmit()
    }
  }

  const cardHandlers = {
    selectedId: selectedAgentId,
    compareIds,
    onSelect: (id: string) => setSelectedAgentId(current => current === id ? null : id),
    onCompare: toggleCompare,
    onHire: (agent: CatalogueAgent) => setHireTarget(agent),
  }

  return (
    <AskGridShell>
      {!hydrated || signedOut ? (
        <section className="hire-state" aria-labelledby="ask-grid-signin-title">
          <h2 id="ask-grid-signin-title">Sign in to ask Grid</h2>
          <p className="hire-muted">
            Ask Grid finds, compares, and helps you hire hosted bots from the live Handoff catalogue with your Pi account.
          </p>
          <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
        </section>
      ) : loading || catalogueLoading ? (
        <section className="hire-state" role="status" aria-live="polite">
          <h2>Loading Ask Grid…</h2>
          <p className="hire-muted">Checking your Pi account and the hosted bot catalogue.</p>
        </section>
      ) : error ? (
        <section className="hire-state" role="alert">
          <h2>Ask Grid could not load</h2>
          <p className="hire-muted">{error}</p>
          <button className="hire-button" type="button" onClick={reload}>Try again</button>
        </section>
      ) : (
        <div className={`ask-grid-layout${historyCollapsed ? ' is-collapsed' : ''}`}>
          <ConversationHistory
            conversations={conversations}
            activeId={activeConversationId}
            collapsed={historyCollapsed}
            onToggle={() => setHistoryCollapsed(current => !current)}
            onSelect={selectConversation}
            onNew={startNewConversation}
          />

          <section className="hires-panel ask-grid-workspace" aria-labelledby="ask-grid-title">
            {!activeConversation ? (
              <div className="ask-grid-intro">
                <span className="ask-grid-intro-icon"><BotMessageSquare size={27} aria-hidden="true" /></span>
                <h1 id="ask-grid-title">Ask Grid</h1>
                <p>{askIntro}</p>
              </div>
            ) : (
              <>
                <div className="ask-grid-chat-head">
                  <div className="ask-grid-chat-title">
                    <span className="ask-grid-mark"><BotMessageSquare size={15} aria-hidden="true" /></span>
                    <h1 id="ask-grid-title">Ask Grid</h1>
                  </div>
                  <button type="button" className="hire-button" onClick={startNewConversation}>
                    <SquarePen size={15} aria-hidden="true" />
                    New question
                  </button>
                </div>
                <div className="ask-grid-conversation" role="log" aria-live="polite" aria-label="Conversation">
                  {messages.map(message => (
                    <div
                      key={message.id}
                      className={`ask-message ask-message--${message.role}${message.pending ? ' is-pending' : ''}`}
                    >
                      <div className="ask-message-role">
                        {message.role === 'assistant' && (
                          <span className="ask-grid-mark"><BotMessageSquare size={14} aria-hidden="true" /></span>
                        )}
                        <span>{message.role === 'user' ? 'You' : 'Grid'}</span>
                      </div>
                      <p className="ask-message-text">{message.pending ? 'Thinking…' : message.content}</p>
                      {message.role === 'assistant' && !message.pending && message.suggestedAction === 'view' && (
                        <a className="ask-browse-link" href="/agents/">
                          Browse agents <ArrowUpRight size={14} aria-hidden="true" />
                        </a>
                      )}
                      {message.role === 'assistant' && message.recommendations?.length ? (
                        <div className="ask-recommendations">
                          {recommendationCards(message, cardHandlers)}
                        </div>
                      ) : message.role === 'assistant' && !message.pending ? (
                        <p className="hire-muted ask-no-recommendations">
                          Try asking about a category, workflow, or Pi budget to find hosted bots.
                        </p>
                      ) : null}
                      {message.error && (
                        <p className="ask-grid-error" role="alert">{message.error}</p>
                      )}
                    </div>
                  ))}
                  {compareAgents.length === 2 && (
                    <section className="ask-compare-panel" aria-labelledby="ask-compare-title">
                      <div className="ask-compare-head">
                        <h2 id="ask-compare-title">Compare agents</h2>
                        <button type="button" className="ask-clear-compare" onClick={() => setCompareIds([])}>
                          Clear comparison
                        </button>
                      </div>
                      <div className="ask-compare-grid">
                        {compareAgents.map(agent => (
                          <div className="ask-compare-card" key={agent.id}>
                            <h3>{agent.title}</h3>
                            <dl>
                              <div><dt>Category</dt><dd>{agent.category}</dd></div>
                              <div><dt>Hosted by</dt><dd>{agent.author}</dd></div>
                              <div><dt>Price</dt><dd>{agent.price} Pi</dd></div>
                              <div><dt>Access</dt><dd>30-day access</dd></div>
                            </dl>
                          </div>
                        ))}
                      </div>
                      <p className="ask-compare-summary">
                        {compareRecommendation(compareAgents[0], compareAgents[1])}
                      </p>
                    </section>
                  )}
                </div>
              </>
            )}

            <div className="ask-grid-composer-wrap">
              {!activeConversation && (
                <div className="ask-grid-suggestions" role="group" aria-label="Suggested prompts">
                  {askSuggestions.map(prompt => (
                    <button
                      type="button"
                      key={prompt}
                      className="ask-suggestion"
                      onClick={() => void submitPrompt(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
              <form className="ask-grid-composer" onSubmit={handleSubmit}>
                <textarea
                  ref={textarea}
                  aria-label="What do you want to accomplish?"
                  placeholder="What do you want to accomplish?"
                  rows={3}
                  value={draft}
                  onChange={event => setDraft(event.target.value)}
                  onKeyDown={handleComposerKeyDown}
                />
                <div className="ask-grid-composer-actions">
                  <button type="button" className="hire-button ask-context-button">
                    <Paperclip size={15} aria-hidden="true" />
                    Add context
                  </button>
                  <button
                    type="submit"
                    className="hire-button hire-primary ask-send-button"
                    disabled={submitting || !draft.trim()}
                  >
                    <Send size={15} aria-hidden="true" />
                    Send
                  </button>
                </div>
              </form>
            </div>
          </section>
        </div>
      )}

      <PrepareHireDialog
        agent={hireTarget}
        network={network}
        onClose={() => setHireTarget(null)}
      />
    </AskGridShell>
  )
}
