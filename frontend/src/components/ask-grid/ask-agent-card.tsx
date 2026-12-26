import { ArrowUpRight, Check, Scale, Send } from 'lucide-react'
import { agentAvatarUrl } from '../../agent-avatar'
import type { CatalogueAgent } from '../../commerce'
import { askAgentHref } from '../../ask-grid/data'

export default function AskAgentCard({
  agent,
  selected,
  compared,
  compareDisabled,
  onSelect,
  onCompare,
  onHire,
}: {
  agent: CatalogueAgent
  selected: boolean
  compared: boolean
  compareDisabled: boolean
  onSelect: () => void
  onCompare: () => void
  onHire: () => void
}) {
  return (
    <article className={`ask-agent-card${selected ? ' is-selected' : ''}`} data-selected={selected || undefined}>
      <div className="ask-agent-head">
        <img className="ask-agent-avatar" src={agentAvatarUrl(agent.title)} alt="" decoding="async" />
        <div className="ask-agent-identity">
          <button
            type="button"
            className="ask-agent-name"
            aria-pressed={selected}
            onClick={onSelect}
          >
            {agent.title}
            {selected && <Check size={14} aria-hidden="true" />}
          </button>
          <p className="ask-agent-meta">{agent.category} · Hosted by {agent.author}</p>
        </div>
      </div>
      <p className="ask-agent-description">{agent.description}</p>
      <div className="ask-agent-price">
        <strong>{agent.price} Pi</strong>
        <span>30-day access</span>
      </div>
      <div className="ask-agent-actions">
        <a className="hire-button ask-agent-view" href={askAgentHref(agent.id)}>
          View Agent <ArrowUpRight size={14} aria-hidden="true" />
        </a>
        <button
          type="button"
          className="hire-button"
          aria-pressed={compared}
          disabled={compareDisabled}
          title={compareDisabled ? 'Compare up to two agents' : undefined}
          onClick={onCompare}
        >
          <Scale size={14} aria-hidden="true" />
          {compared ? 'Selected' : 'Compare'}
        </button>
        <button type="button" className="hire-button hire-primary" onClick={onHire}>
          <Send size={14} aria-hidden="true" />
          Hire
        </button>
      </div>
    </article>
  )
}
