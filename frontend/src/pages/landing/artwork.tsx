import {
  Bot, CalendarDays, Check, CircleCheck, ClipboardList, FileText, FolderOpen, Layers3,
  LockKeyhole, Search, Sparkles, UserRound,
} from 'lucide-react'
import { agentAvatarUrl } from '../../agent-avatar'
import { formatCost, previewHires } from '../../hires/data'

const agents = [
  { title: 'Buyer Persona Builder', category: 'Marketing' },
  { title: 'Meeting Notes Assistant', category: 'Productivity' },
  { title: 'Sales Email Coach', category: 'Sales' },
  { title: 'Domain Idea Generator', category: 'Productivity' },
  { title: 'Campaign Copy Studio', category: 'Marketing' },
  { title: 'Video Script Generator', category: 'Writing & Content' },
].map(agent => ({ ...agent, avatar: agentAvatarUrl(agent.title) }))

const exampleHire = previewHires[0]
const exampleHireAvatar = agentAvatarUrl(exampleHire.agent)

export function HeroArtwork() {
  return (
    <div className="landing-hero-art" aria-hidden="true">
      <svg className="landing-hero-ribbon" viewBox="0 0 1000 350" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id="landing-ribbon">
            <stop stopColor="#fff" stopOpacity="0" />
            <stop offset=".37" stopColor="#fff" stopOpacity=".72" />
            <stop offset=".62" stopColor="#fff" stopOpacity=".73" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 16C258 156 738 156 1000 16V342C737 205 258 205 0 342Z" fill="url(#landing-ribbon)" />
      </svg>
      <span className="landing-hero-divider" />
      {['one', 'two', 'three', 'four'].map(position => (
        <span className={`landing-hero-person landing-hero-person--${position}`} key={position}>
          <UserRound />
        </span>
      ))}
      {agents.slice(0, 4).map((agent, index) => (
        <span className={`landing-hero-bot landing-hero-bot--${index + 1}`} key={agent.title}>
          <img src={agent.avatar} alt="" width={128} height={128} />
          <span className="landing-hero-status"><Check /></span>
        </span>
      ))}
      <span className="landing-hero-note landing-hero-note--tasks"><ClipboardList /> New tasks</span>
      <span className="landing-hero-note landing-hero-note--brief"><FileText /> Open brief</span>
      <span className="landing-hero-note landing-hero-note--queue"><Layers3 /> In the queue</span>
      <span className="landing-hero-note landing-hero-note--match"><Bot /> Agent matched</span>
      <span className="landing-hero-note landing-hero-note--draft"><Check /> Draft ready</span>
      <span className="landing-hero-spark landing-hero-spark--top"><Sparkles /></span>
      <span className="landing-hero-spark landing-hero-spark--middle"><Check /></span>
    </div>
  )
}

export function CatalogueArtwork() {
  return (
    <div className="landing-art landing-catalogue-art" aria-hidden="true">
      {agents.slice(0, 3).map(agent => (
        <div className="landing-art-row" key={agent.title}>
          <img src={agent.avatar} alt="" width={36} height={36} loading="lazy" />
          <span><strong>{agent.title}</strong><small>{agent.category}</small></span>
          <Check />
        </div>
      ))}
    </div>
  )
}

export function BriefArtwork({ featured = false }: { featured?: boolean }) {
  return (
    <div className={`landing-art landing-brief-art${featured ? ' landing-brief-art--featured' : ''}`} aria-hidden="true">
      <div className="landing-art-sheet">
        <div className="landing-art-sheet-head"><ClipboardList /> {featured ? 'Your brief' : 'Listing details'}</div>
        <div className="landing-art-row">
          <img src={agents[1].avatar} alt="" width={36} height={36} loading="lazy" />
          <span><strong>Meeting Notes Assistant</strong><small>Decisions &amp; action items</small></span>
        </div>
        {featured ? (
          <div className="landing-art-checklist">
            <span><CircleCheck /> Summarize the discussion</span>
            <span><CircleCheck /> Pull out key decisions</span>
            <span><CircleCheck /> List next steps</span>
          </div>
        ) : <span className="landing-art-action">View agent details <span>↗</span></span>}
      </div>
      {!featured && <div className="landing-art-skeleton"><i /><span><i /><i /></span></div>}
    </div>
  )
}

export function ChartArtwork() {
  return (
    <div className="landing-art landing-chart-art" aria-hidden="true">
      <div className="landing-chart-label">
        <strong>Activity</strong>
        <span><i /> Started <i /> Completed</span>
      </div>
      <svg viewBox="0 0 280 132" focusable="false">
        <path className="landing-chart-grid" d="M28 15H277M28 42H277M28 69H277M28 96H277M28 123H277" />
        <g className="landing-chart-axis"><text x="0" y="19">12</text><text x="5" y="46">9</text><text x="5" y="73">6</text><text x="5" y="100">3</text></g>
        <path className="landing-chart-line" d="M28 103C42 95 43 84 60 85S81 92 96 75 118 49 136 58 155 65 172 47 195 35 213 46 230 50 245 33 267 21 277 17" />
        <path className="landing-chart-line landing-chart-line--violet" d="M28 116C42 109 41 102 59 102S82 112 96 97 116 76 134 85 156 95 171 77 189 61 208 70 227 77 243 58 263 40 277 36" />
        <path className="landing-chart-line landing-chart-line--muted" d="M28 108C44 103 48 94 61 92S78 93 94 83 119 57 136 66 154 75 167 63 188 49 207 56 226 60 243 47 266 31 277 28" />
      </svg>
    </div>
  )
}

export function MatchArtwork() {
  return (
    <div className="landing-art landing-match-art" aria-hidden="true">
      <div className="landing-match-nodes">
        {agents.map(agent => <img key={agent.title} src={agent.avatar} alt="" width={38} height={38} loading="lazy" />)}
      </div>
      <span className="landing-art-orb"><Bot /></span>
      <span className="landing-art-chip"><CircleCheck /> Agent matched</span>
    </div>
  )
}

const waveform = [25, 39, 24, 56, 68, 47, 71, 49, 34, 59, 72, 87, 52, 35, 66, 78, 53, 38, 55, 28]

export function WaveformArtwork() {
  return (
    <div className="landing-art landing-wave-art" aria-hidden="true">
      <span><i /> Live preview</span>
      <svg viewBox="0 0 280 96" focusable="false">
        <defs>
          <linearGradient id="landing-wave" x2="0" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor="#83ead0" />
            <stop offset="1" stopColor="#17a175" />
          </linearGradient>
        </defs>
        <g fill="url(#landing-wave)">
          {waveform.map((height, index) => <rect key={index} x={index * 14 + 2} y={(96 - height) / 2} width={9} height={height} rx={4.5} />)}
        </g>
      </svg>
    </div>
  )
}

export function WorkspaceArtwork() {
  return (
    <div className="landing-art landing-workspace-art" aria-hidden="true">
      <span><FileText /></span><span><FolderOpen /></span>
      <span className="landing-art-orb"><Sparkles /></span>
      <span><LockKeyhole /></span><span><Check /></span>
    </div>
  )
}

export function ApprovalArtwork() {
  return (
    <div className="landing-art landing-approval-art" aria-hidden="true">
      <div className="landing-art-sheet">
        <div className="landing-art-row"><span className="landing-art-check"><Check /></span><span><strong>Draft approved</strong><small>Ready to export</small></span></div>
      </div>
    </div>
  )
}

export function StatusArtwork() {
  return (
    <div className="landing-art landing-status-art" aria-hidden="true">
      <div className="landing-art-row"><span className="landing-art-check"><ClipboardList /></span><span><strong>Review requested</strong><small>Reminder drafts</small></span></div>
      <strong className="landing-status-wordmark">Handoff</strong>
      <div className="landing-art-row"><span className="landing-art-check"><Check /></span><span><strong>Review completed</strong><small>Approved for export</small></span></div>
    </div>
  )
}

export function SearchArtwork() {
  return (
    <div className="landing-onboard-search">
      <span><Search /> Search agents</span>
      <div className="landing-search-nodes">
        <i><FileText /></i><i><Bot /></i><i><Layers3 /></i>
      </div>
      <strong>Handoff</strong>
    </div>
  )
}

export function WorkflowArtwork() {
  return (
    <div className="landing-onboard-document">
      <span className="landing-art-check"><Sparkles /></span>
      <strong>Agent workflow</strong>
      <div className="landing-art-skeleton"><i /><i /><i /></div>
    </div>
  )
}

export function HireArtwork() {
  return (
    <div className="landing-onboard-receipt">
      <div><span>Hire preview</span><strong>{formatCost(exampleHire.costCents)}</strong></div>
      <div><span>Status</span><strong>{exampleHire.status}</strong></div>
      <div className="landing-art-row">
        <img src={exampleHireAvatar} alt="" width={30} height={30} loading="lazy" />
        <span><strong>{exampleHire.agent}</strong><small>Sample hire</small></span>
      </div>
    </div>
  )
}

export function ReviewArtwork() {
  return (
    <div className="landing-onboard-calendar">
      <span><CalendarDays /> Review queue</span>
      <div><Check /> Read the draft</div>
      <div><Check /> Approve for export</div>
    </div>
  )
}
