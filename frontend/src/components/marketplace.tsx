import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react'
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Funnel,
  LayoutGrid,
  Search,
  Send,
  TextAlignStart,
  X,
} from 'lucide-react'
import { agentAvatarUrl } from '../agent-avatar'
import { personAvatarUrl } from '../person-avatar'
import { fetchCatalogue, hireAgent, type CatalogueAgent } from '../commerce'
import { hireHref } from '../hires/data'
import { navigate } from '../navigate'
import { useHydrated } from '../hydrated'
import { isMobileViewport, subscribeToMobileViewport } from '../viewport'
import AppShell from './app-shell'
import SearchBar from './search-bar'
import SortMenu, { type AgentSort } from './sort-menu'
import { usePopover } from './use-popover'

type Agent = CatalogueAgent & {
  avatarUrl: string
  authorAvatarUrl: string
  priceValue: number
}

function toAgent(item: CatalogueAgent): Agent {
  return {
    ...item,
    avatarUrl: agentAvatarUrl(item.title),
    authorAvatarUrl: personAvatarUrl(item.author),
    priceValue: Number.parseFloat(item.price) || 0,
  }
}

function CheckGroup({
  title,
  options,
  selected,
  onToggle,
  defaultOpen = false,
}: {
  title: string
  options: [string, string][]
  selected: string[]
  onToggle: (value: string) => void
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  if (!options.length) return null
  return (
    <section className="filter-section">
      <button
        className="filter-heading"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {title}
        {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
      </button>
      {open && (
        <div className="filter-options">
          {options.map(([label, count]) => (
            <label className="filter-option" key={label}>
              <input
                type="checkbox"
                aria-label={label}
                checked={selected.includes(label)}
                onChange={() => onToggle(label)}
              />
              <span>{label}</span>
              <span className="filter-count">{count}</span>
            </label>
          ))}
        </div>
      )}
    </section>
  )
}

function AgentBookmark({
  title,
  saved,
  onSave,
  showLabel,
}: {
  title: string
  saved: boolean
  onSave: () => void
  showLabel?: boolean
}) {
  return (
    <button
      type="button"
      className={saved ? 'save-button saved' : 'save-button'}
      onClick={onSave}
      aria-label={saved ? `Remove ${title} from saved agents` : `Save ${title}`}
      aria-pressed={saved}
    >
      <Bookmark size={20} fill={saved ? 'currentColor' : 'none'} />
      {showLabel && <span>Save</span>}
    </button>
  )
}

function AgentCard({
  agent,
  saved,
  listView,
  onSave,
  onOpen,
}: {
  agent: Agent
  saved: boolean
  listView: boolean
  onSave: () => void
  onOpen: () => void
}) {
  const emblem = (
    <img
      className="agent-emblem"
      src={agent.avatarUrl}
      alt=""
      decoding="async"
    />
  )

  return (
    <article className="agent-card">
      <div className="card-banner">
        <span className="pricing-badge">{`${agent.price} Pi`}</span>
        {listView && emblem}
      </div>
      {!listView && emblem}
      <div className="card-content">
        <h2 title={agent.title}>{agent.title}</h2>
        <p className="agent-description">{agent.description}</p>
        <p className="agent-category">{agent.category}</p>
        <div className="author">
          <img
            className="avatar"
            src={agent.authorAvatarUrl}
            alt=""
            decoding="async"
          />
          <strong>{agent.author}</strong>
        </div>
        <div className="card-actions">
          <button
            className="go-button"
            onClick={onOpen}
            aria-label={`Open ${agent.title}`}
          >
            <Send size={15} fill="currentColor" />
            Go
          </button>
          <AgentBookmark
            title={agent.title}
            saved={saved}
            onSave={onSave}
            showLabel={listView}
          />
        </div>
      </div>
    </article>
  )
}

function isDialogBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false

  // The native backdrop and the dialog's padding both target the dialog.
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < left ||
    event.clientX >= right ||
    event.clientY < top ||
    event.clientY >= bottom
  )
}

function AgentDetails({
  agent,
  saved,
  hiring,
  hireFeedback,
  onSave,
  onHire,
  onClose,
}: {
  agent: Agent
  saved: boolean
  hiring: boolean
  hireFeedback: string
  onSave: () => void
  onHire: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)

  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => node?.close()
  }, [agent])

  return (
    <dialog
      ref={dialog}
      className="agent-dialog"
      aria-labelledby="dialog-title"
      onPointerDown={(event) => {
        pressedBackdrop.current = isDialogBackdrop(event)
      }}
      onClick={(event) => {
        const shouldClose = pressedBackdrop.current && isDialogBackdrop(event)
        pressedBackdrop.current = false
        if (shouldClose) event.currentTarget.close()
      }}
      onClose={(event) => {
        // Ignore a stale close event from React Strict Mode's effect cleanup if
        // the dialog has already reopened for the active listing.
        if (!event.currentTarget.open) onClose()
      }}
    >
      <button
        className="dialog-close"
        aria-label="Close agent details"
        onClick={() => dialog.current?.close()}
      >
        <X size={20} />
      </button>
      <img className="dialog-avatar" src={agent.avatarUrl} alt="" />
      <h2 id="dialog-title">{agent.title}</h2>
      <p>{agent.description}</p>
      <div className="dialog-meta">
        Built by <strong>{agent.author}</strong> · {agent.category}
      </div>
      <p className="dialog-checkout-note">
        {agent.price === '0'
          ? `Hosted by ${agent.author}. No Pi charge is required for this bot.`
          : `Hosted by ${agent.author}. ${agent.price} Pi for 1 job credit.`}
        {hireFeedback ? ` ${hireFeedback}` : ''}
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          className="go-button dialog-launch"
          aria-label={`Hire ${agent.title}`}
          aria-busy={hiring}
          disabled={hiring}
          onClick={onHire}
        >
          <Send size={15} fill="currentColor" />
          <span className="dialog-launch-label">
            <span>{hiring ? 'Hiring…' : 'Hire'}</span>
          </span>
        </button>
        <AgentBookmark
          title={agent.title}
          saved={saved}
          onSave={onSave}
        />
      </div>
    </dialog>
  )
}

function toggleValue(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value]
}

export default function Marketplace() {
  const hydrated = useHydrated()
  const [query, setQuery] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [selectedPrices, setSelectedPrices] = useState<string[]>([])
  const [sort, setSort] = useState<AgentSort>('Name A–Z')
  const [saved, setSaved] = useState<string[]>([])
  const [desktopListView, setDesktopListView] = useState(false)
  const isMobile = useSyncExternalStore(
    subscribeToMobileViewport,
    isMobileViewport,
    () => false,
  )
  const listView = !isMobile && desktopListView
  const [viewSliding, setViewSliding] = useState(false)
  const viewTrack = useRef<HTMLDivElement>(null)
  const filters = usePopover({ dismissOnScroll: false })
  const [showSaved, setShowSaved] = useState(false)
  const [openedAgentId, setOpenedAgentId] = useState<string | null>(null)
  const [catalogue, setCatalogue] = useState<CatalogueAgent[]>([])
  const [catalogueLoading, setCatalogueLoading] = useState(true)
  const [hiring, setHiring] = useState(false)
  const [hireFeedback, setHireFeedback] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void fetchCatalogue(controller.signal).then((items) => {
      if (controller.signal.aborted) return
      setCatalogue(items)
      setCatalogueLoading(false)
    })
    return () => controller.abort()
  }, [])

  const agents = useMemo(() => catalogue.map(toAgent), [catalogue])
  const openedAgent = openedAgentId
    ? agents.find(agent => agent.id === openedAgentId) ?? null
    : null

  useEffect(() => {
    if (!agents.length) return
    const title = new URLSearchParams(window.location.search).get('agent')
    if (!title) return
    const requestedAgent = agents.find(agent => agent.id === title || agent.title === title)
    if (requestedAgent) setOpenedAgentId(requestedAgent.id)
  }, [agents])

  const categories = useMemo<[string, string][]>(() => {
    const counts = new Map<string, number>()
    for (const agent of agents) counts.set(agent.category, (counts.get(agent.category) ?? 0) + 1)
    return [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([category, count]) => [category, String(count)])
  }, [agents])

  const priceOptions = useMemo<[string, string][]>(() => {
    const counts = new Map<string, number>()
    for (const agent of agents) {
      const label = `${agent.price} Pi`
      counts.set(label, (counts.get(label) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort(([left], [right]) => Number.parseFloat(left) - Number.parseFloat(right))
      .map(([label, count]) => [label, String(count)])
  }, [agents])

  const toggleCategory = (value: string) =>
    setSelectedCategories((current) => toggleValue(current, value))
  const togglePrice = (value: string) =>
    setSelectedPrices((current) => toggleValue(current, value))
  const visibleAgents = useMemo(() => {
    const term = query.trim().toLowerCase()
    const filtered = agents.filter((agent) => {
      const matchesQuery =
        !term ||
        `${agent.title} ${agent.description} ${agent.category} ${agent.author}`
          .toLowerCase()
          .includes(term)
      const matchesCategory =
        !selectedCategories.length || selectedCategories.includes(agent.category)
      const matchesPrice =
        !selectedPrices.length || selectedPrices.includes(`${agent.price} Pi`)
      const savedFilter = !showSaved || saved.includes(agent.id)
      return matchesQuery && matchesCategory && matchesPrice && savedFilter
    })
    if (sort === 'Price: low to high')
      return filtered.sort((a, b) => a.priceValue - b.priceValue || a.title.localeCompare(b.title))
    if (sort === 'Price: high to low')
      return filtered.sort((a, b) => b.priceValue - a.priceValue || a.title.localeCompare(b.title))
    return filtered.sort((a, b) => a.title.localeCompare(b.title))
  }, [agents, query, selectedCategories, selectedPrices, sort, showSaved, saved])

  useLayoutEffect(() => {
    if (!viewSliding) return

    const animation = viewTrack.current?.getAnimations?.()[0]
    if (!animation) {
      setViewSliding(false)
      return
    }

    let current = true
    const finish = () => {
      if (current) setViewSliding(false)
    }
    void animation.finished.then(finish, finish)
    return () => {
      current = false
    }
  }, [listView, viewSliding])

  function switchView(nextListView: boolean) {
    if (nextListView === listView || (nextListView && isMobileViewport())) return
    setViewSliding(
      visibleAgents.length > 0 &&
        'inert' in HTMLElement.prototype &&
        window.matchMedia('(prefers-reduced-motion: no-preference)').matches,
    )
    setDesktopListView(nextListView)
  }

  const toggleSave = (id: string) =>
    setSaved((current) => toggleValue(current, id))
  const clearAll = () => {
    setQuery('')
    setSelectedCategories([])
    setSelectedPrices([])
    setShowSaved(false)
    setSort('Name A–Z')
  }
  async function hire(agent: Agent) {
    if (!agent.id || hiring) return
    setHiring(true)
    setHireFeedback('Opening Pi checkout...')
    try {
      const result = await hireAgent(agent.id, setHireFeedback)
      setHireFeedback('Job credit added. Opening its desk…')
      navigate(hireHref(result.credit.id))
    } catch (error) {
      setHireFeedback(error instanceof Error ? error.message : 'The hire did not finish.')
    } finally {
      setHiring(false)
    }
  }
  const agentView = listView ? 'list' : 'grid'
  const renderAgentCards = (inListView: boolean) =>
    visibleAgents.map((agent) => (
      <AgentCard
        key={agent.id}
        agent={agent}
        saved={saved.includes(agent.id)}
        listView={inListView}
        onSave={() => toggleSave(agent.id)}
        onOpen={() => {
          setHireFeedback('')
          setOpenedAgentId(agent.id)
        }}
      />
    ))

  const search = (
    <>
      <SearchBar
        value={query}
        onValueChange={setQuery}
        suggestions={visibleAgents.map(({ title, category, author }) => ({
          title,
          subtitle: `${category} · ${author}`,
        }))}
        label="Search agents"
        entityLabel="Agent"
        placeholder="Search agents, use cases, categories"
        action={(
          <button
            ref={filters.trigger}
            type="button"
            className="icon-button filter-toggle"
            aria-label="Show filters"
            aria-haspopup="dialog"
            aria-controls={filters.id}
            aria-expanded={filters.open}
            onClick={filters.toggle}
          >
            <Funnel size={20} aria-hidden="true" />
          </button>
        )}
      />
      <section
        ref={filters.panel}
        id={filters.id}
        className="popover filters-popover"
        role="dialog"
        aria-labelledby={`${filters.id}-title`}
        tabIndex={-1}
        hidden={filters.style === null}
        style={filters.style ?? undefined}
      >
          <div className="filter-top">
            <h2 id={`${filters.id}-title`}>Filters</h2>
            <button
              type="button"
              className="collapse-button"
              aria-label="Close filters"
              onClick={filters.close}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="filter-actions">
            <button
              type="button"
              aria-pressed={showSaved}
              onClick={() => {
                setShowSaved(!showSaved)
                filters.close()
              }}
            >
              <Bookmark size={15} aria-hidden="true" /> Saved agents
            </button>
          </div>
          <CheckGroup
            title="Category"
            options={categories}
            selected={selectedCategories}
            onToggle={toggleCategory}
            defaultOpen
          />
          <CheckGroup
            title="Price"
            options={priceOptions}
            selected={selectedPrices}
            onToggle={togglePrice}
            defaultOpen
          />
          <button className="clear-button" onClick={clearAll}>
            Clear All Filters
          </button>
      </section>
    </>
  )

  return (
    <AppShell
      search={search}
      after={openedAgent && (
        <AgentDetails
          agent={openedAgent}
          saved={saved.includes(openedAgent.id)}
          onSave={() => toggleSave(openedAgent.id)}
          onClose={() => setOpenedAgentId(null)}
          hiring={hiring}
          hireFeedback={hireFeedback}
          onHire={() => void hire(openedAgent)}
        />
      )}
    >
      <section className="results-panel">
            <div className="results-toolbar">
              <div className="results-count">
                <strong>{visibleAgents.length}</strong>
                <span>Agents</span>
                {showSaved && (
                  <button
                    className="clear-saved"
                    onClick={() => setShowSaved(false)}
                  >
                    Clear saved view <X size={13} />
                  </button>
                )}
              </div>
              <a className="sample-compare-link" href="/sample/">Compare on a sample brief</a>
              <div className="result-controls">
                <SortMenu value={sort} onChange={setSort} />
                <div
                  className="view-toggle"
                  data-view={agentView}
                  role="group"
                  aria-label="Agent view"
                >
                  <button
                    className="view-button"
                    aria-label="Grid view"
                    aria-pressed={!listView}
                    onClick={() => switchView(false)}
                  >
                    <LayoutGrid size={21} aria-hidden="true" />
                  </button>
                  <button
                    className="view-button list-view-button"
                    aria-label="List view"
                    aria-pressed={listView}
                    disabled={isMobile}
                    onClick={() => switchView(true)}
                  >
                    <TextAlignStart size={21} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            {!hydrated ? (
              <div className="empty-state">
                <Search size={28} />
                <strong>Hosted bot catalogue</strong>
                <span>Open this page in a JavaScript-enabled browser to load the current bots and Pi prices.</span>
              </div>
            ) : catalogueLoading ? (
              <div className="empty-state" role="status" aria-live="polite">
                <Search size={28} />
                <strong>Loading hosted bots</strong>
                <span>Fetching the live Handoff catalogue.</span>
              </div>
            ) : visibleAgents.length ? (
              <div
                className="agent-view-viewport"
                data-sliding={viewSliding || undefined}
              >
                <div
                  className="agent-view-track"
                  data-view={agentView}
                  ref={viewTrack}
                >
                  {['grid', 'list'].map((view) => {
                    const active = view === agentView
                    return (
                      <div
                        key={view}
                        className="agent-view-pane"
                        inert={!active}
                        aria-hidden={active ? undefined : true}
                      >
                        {(active || viewSliding) && (
                          <div className={view === 'list' ? 'agent-grid list-view' : 'agent-grid'}>
                            {renderAgentCards(view === 'list')}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : agents.length === 0 ? (
              <div className="empty-state">
                <Search size={28} />
                <strong>No hosted bots available</strong>
                <span>The catalogue did not return any active hosted bots.</span>
              </div>
            ) : (
              <div className="empty-state">
                <Search size={28} />
                <strong>No agents found</strong>
                <span>Try another search or clear your filters.</span>
                <button onClick={clearAll}>Clear filters</button>
              </div>
            )}
          </section>
    </AppShell>
  )
}
