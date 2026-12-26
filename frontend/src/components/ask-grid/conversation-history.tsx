import { SquarePen } from 'lucide-react'
import { conversationDateLabel, type AskConversation } from '../../ask-grid/data'

export default function ConversationHistory({
  conversations,
  activeId,
  onSelect,
  onNew,
}: {
  conversations: AskConversation[]
  activeId: string | null
  onSelect: (id: string) => void
  onNew: () => void
}) {
  return (
    <aside className="hires-panel ask-history-panel" aria-label="Conversations">
      <div className="ask-history-head">
        <h2>Conversations</h2>
        <div className="ask-history-controls">
          <button
            type="button"
            className="ask-history-icon"
            aria-label="New conversation"
            title="New conversation"
            onClick={onNew}
          >
            <SquarePen size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      {conversations.length ? (
        <nav className="ask-history-list" aria-label="Conversation history">
          {conversations.map(conversation => (
            <button
              type="button"
              key={conversation.id}
              className={`ask-history-item${conversation.id === activeId ? ' is-active' : ''}`}
              aria-current={conversation.id === activeId ? 'true' : undefined}
              onClick={() => onSelect(conversation.id)}
            >
              <span className="ask-history-title">{conversation.title}</span>
              <span className="ask-history-date">
                {conversationDateLabel(conversation.updatedAt)}
              </span>
            </button>
          ))}
        </nav>
      ) : (
        <p className="hire-muted ask-history-empty">
          Start a question and it will appear here.
        </p>
      )}
    </aside>
  )
}
