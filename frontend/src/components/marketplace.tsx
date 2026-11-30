import { Avatar, Style } from '@dicebear/core'
import bottts from '@dicebear/styles/bottts.json' with { type: 'json' }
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
  Activity,
  Bookmark,
  BotMessageSquare,
  BriefcaseBusiness,
  ChevronDown,
  ChevronUp,
  Compass,
  Funnel,
  Heart,
  LayoutGrid,
  Moon,
  ReceiptText,
  Search,
  Send,
  Star,
  Sun,
  TextAlignStart,
  X,
} from 'lucide-react'
import { personAvatarUrl } from '../person-avatar'
import { toggleTheme, useTheme } from '../theme'
import AgentSearch from './agent-search'
import Notifications from './notifications'
import ProfileMenu from './profile-menu'
import SortMenu, { type AgentSort } from './sort-menu'
import { usePopover } from './use-popover'

type Agent = {
  title: string
  description: string
  rating: string
  reviews: string
  stats: { hires: number; likes: number; bookmarks: number }
  author: string
  authorId: string
  authorAvatarUrl: string
  category: string
  pricing: 'Free' | 'Paid' | 'Premium'
  avatarUrl: string
  score: number
}

const agentListings: Omit<Agent, 'avatarUrl' | 'authorAvatarUrl'>[] = [
  {
    title: 'Buyer Persona Builder',
    description:
      "Most messaging fails because it's written for a generic buyer. This agent helps you define who you're really talking to.",
    rating: '4.39',
    reviews: '1.4K',
    stats: { hires: 128, likes: 364, bookmarks: 92 },
    author: 'Shaalin Parekh',
    authorId: 'preview-person-01',
    category: 'Marketing',
    pricing: 'Premium',
    score: 94,
  },
  {
    title: 'HubSpot App Marketplace Scout',
    description:
      'This agent evaluates your HubSpot App Marketplace listing and helps you grow your reach.',
    rating: '4.32',
    reviews: '1.2K',
    stats: { hires: 96, likes: 278, bookmarks: 81 },
    author: 'Hugh Durkin',
    authorId: 'preview-person-02',
    category: 'CRM',
    pricing: 'Premium',
    score: 91,
  },
  {
    title: 'Domain Idea Generator',
    description:
      'Generate domain ideas and provide data on which ones are available for your next big idea.',
    rating: '4.40',
    reviews: '2.4K',
    stats: { hires: 213, likes: 486, bookmarks: 159 },
    author: 'Arlene McCoy',
    authorId: 'preview-person-03',
    category: 'Productivity',
    pricing: 'Paid',
    score: 89,
  },
  {
    title: 'Prospect Research by Sell',
    description:
      'Walk into every meeting armed with your prospect’s own words and the context that matters.',
    rating: '4.30',
    reviews: '1.6K',
    stats: { hires: 171, likes: 327, bookmarks: 103 },
    author: 'Cody Fisher',
    authorId: 'preview-person-04',
    category: 'Sales',
    pricing: 'Free',
    score: 86,
  },
  {
    title: 'Video Script Generator',
    description:
      'Creates engaging scripts for various types of video content, such as product demos and social clips.',
    rating: '4.39',
    reviews: '1.4K',
    stats: { hires: 112, likes: 308, bookmarks: 97 },
    author: 'Darlene Robertson',
    authorId: 'preview-person-05',
    category: 'Writing & Content',
    pricing: 'Premium',
    score: 84,
  },
  {
    title: 'Recent LinkedIn Post',
    description:
      'This agent summarizes the latest posts from a number of LinkedIn creators you follow.',
    rating: '4.39',
    reviews: '1.4K',
    stats: { hires: 118, likes: 297, bookmarks: 106 },
    author: 'Brooklyn Simmons',
    authorId: 'preview-person-06',
    category: 'Marketing',
    pricing: 'Paid',
    score: 82,
  },
  {
    title: 'Build Your Brand DNA',
    description:
      'This agent helps you build your brand foundation by defining your voice and values.',
    rating: '4.39',
    reviews: '1.4K',
    stats: { hires: 105, likes: 335, bookmarks: 114 },
    author: 'Eleanor Pena',
    authorId: 'preview-person-07',
    category: 'Marketing',
    pricing: 'Premium',
    score: 79,
  },
  {
    title: 'Meme Maker',
    description:
      'Automatically generates funny, on-trend memes by picking the right format and caption.',
    rating: '4.39',
    reviews: '1.4K',
    stats: { hires: 189, likes: 442, bookmarks: 76 },
    author: 'Leslie Alexander',
    authorId: 'preview-person-08',
    category: 'Other',
    pricing: 'Free',
    score: 77,
  },
  {
    title: 'Customer Success Companion',
    description:
      'Keep every customer conversation thoughtful, timely, and focused on the next best step.',
    rating: '4.28',
    reviews: '986',
    stats: { hires: 84, likes: 219, bookmarks: 69 },
    author: 'Marvin McKinney',
    authorId: 'preview-person-09',
    category: 'Customer Service',
    pricing: 'Free',
    score: 75,
  },
  {
    title: 'Campaign Copy Studio',
    description:
      'Draft clear campaign concepts and polished copy for every channel in your launch.',
    rating: '4.36',
    reviews: '812',
    stats: { hires: 72, likes: 185, bookmarks: 63 },
    author: 'Esther Howard',
    authorId: 'preview-person-10',
    category: 'Marketing',
    pricing: 'Paid',
    score: 72,
  },
  {
    title: 'Meeting Notes Assistant',
    description:
      'Turn long meetings into clean summaries, decisions, and action items your team can use.',
    rating: '4.31',
    reviews: '730',
    stats: { hires: 64, likes: 163, bookmarks: 54 },
    author: 'Jenny Wilson',
    authorId: 'preview-person-11',
    category: 'Productivity',
    pricing: 'Free',
    score: 70,
  },
  {
    title: 'Sales Email Coach',
    description:
      'Improve your outreach with concise, personal emails built around your prospect’s needs.',
    rating: '4.26',
    reviews: '654',
    stats: { hires: 53, likes: 149, bookmarks: 48 },
    author: 'Robert Fox',
    authorId: 'preview-person-12',
    category: 'Sales',
    pricing: 'Premium',
    score: 68,
  },
]

const avatarStyle = new Style(bottts)
const avatarBackgrounds = [
  '#dbeafe',
  '#dcfce7',
  '#fef3c7',
  '#ede9fe',
  '#fce7f3',
  '#cffafe',
]
const agents: Agent[] = agentListings.map((agent) => ({
  ...agent,
  authorAvatarUrl: personAvatarUrl(agent.authorId),
  avatarUrl: new Avatar(avatarStyle, {
    // The catalogue uses agent titles as keys, including for saved agents.
    seed: agent.title,
    size: 128,
    scale: 0.9,
    backgroundColor: avatarBackgrounds,
  }).toDataUri(),
}))

const categories: [string, string][] = [
  ['Marketing', '1,425'],
  ['Productivity', '1,105'],
  ['Sales', '656'],
  ['Customer Service', '513'],
  ['Other', '365'],
  ['CRM', '256'],
  ['Writing & Content', '145'],
].map(([category]) => [
  category,
  String(agents.filter((agent) => agent.category === category).length),
])
const sections = [
  'Team',
  'Agent Type',
  'Integrations',
  'Author',
  'Rating',
  'Publish Date',
]
const nav = [
  { label: 'Discover', icon: Compass },
  { label: 'My Hires', icon: BriefcaseBusiness },
  { label: 'Activity', icon: Activity },
  { label: 'Transactions', icon: ReceiptText },
  { label: 'Ask Relay', icon: BotMessageSquare },
]
const mobileViewportQuery = '(max-width: 640px)'

function isMobileViewport() {
  return window.matchMedia(mobileViewportQuery).matches
}

function subscribeToMobileViewport(onChange: () => void) {
  const viewport = window.matchMedia(mobileViewportQuery)
  viewport.addEventListener('change', onChange)
  return () => viewport.removeEventListener('change', onChange)
}

function CheckGroup({
  title,
  options,
  selected,
  onToggle,
  defaultOpen = false,
  disabled = false,
}: {
  title: string
  options: [string, string][]
  selected: string[]
  onToggle: (value: string) => void
  defaultOpen?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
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
                disabled={disabled}
                title={
                  disabled ? 'Backend data is not connected yet' : undefined
                }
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

function Header() {
  const [activeIndex, setActiveIndex] = useState(0)
  const [navHidden, setNavHidden] = useState(false)
  const navigation = useRef<HTMLElement>(null)
  const dark = useTheme() === 'dark'

  useEffect(() => {
    const mobile = window.matchMedia(mobileViewportQuery)
    const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']
    // Ignore elastic overscroll at either end of the page.
    const scrollPosition = () => {
      const { scrollHeight, clientHeight } = document.documentElement
      return Math.max(0, Math.min(window.scrollY, scrollHeight - clientHeight))
    }
    let previousY = scrollPosition()
    let hasScrollInput = false

    function startTrackingScroll() {
      if (mobile.matches) hasScrollInput = true
    }

    function handleWheel(event: WheelEvent) {
      if (event.deltaY && !event.ctrlKey && !event.defaultPrevented) {
        startTrackingScroll()
      }
    }

    function handleScrollKey(event: KeyboardEvent) {
      if (hasScrollInput || event.defaultPrevented || !scrollKeys.includes(event.key)) return

      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.matches('input, textarea, select') ||
          (event.key === ' ' && target.matches('button')))
      ) {
        return
      }

      startTrackingScroll()
    }

    function handleScroll() {
      if (!mobile.matches) return

      const y = scrollPosition()
      // Automatic repositioning updates the baseline without hiding the bar.
      if (!hasScrollInput) {
        previousY = y
        return
      }
      if (y > 0 && Math.abs(y - previousY) < 4) return

      const focused = document.activeElement
      const keyboardFocus =
        navigation.current?.contains(focused) && focused?.matches(':focus-visible')
      setNavHidden(y > previousY && !keyboardFocus)
      previousY = y
    }

    function resetScrollPosition() {
      previousY = scrollPosition()
      hasScrollInput = false
      setNavHidden(false)
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) resetScrollPosition()
    }

    const subscriptions = new AbortController()
    const { signal } = subscriptions
    const passive = { passive: true, signal }
    window.addEventListener('wheel', handleWheel, passive)
    window.addEventListener('touchmove', startTrackingScroll, passive)
    window.addEventListener('keydown', handleScrollKey, { signal })
    window.addEventListener('scroll', handleScroll, passive)
    window.addEventListener('pageshow', handlePageShow, { signal })
    mobile.addEventListener('change', resetScrollPosition, { signal })
    return () => subscriptions.abort()
  }, [])

  return (
    <header className={`topbar ${dark ? 'dark-mode' : ''}`}>
      <a className="brand" href="#top" aria-label="Relay home">
        <img
          className="brand-wordmark brand-wordmark--light"
          src="/wordmark-white.png"
          width={1600}
          height={500}
          alt=""
        />
        <img
          className="brand-wordmark brand-wordmark--dark"
          src="/wordmark-black.png"
          width={1600}
          height={500}
          alt=""
        />
      </a>
      <nav
        ref={navigation}
        className="main-nav"
        aria-label="Main navigation"
        data-active-index={activeIndex}
        data-scroll-hidden={navHidden || undefined}
      >
        {nav.map(({ label, icon: Icon }, index) => (
          <button
            key={label}
            type="button"
            className={activeIndex === index ? 'nav-item active' : 'nav-item'}
            aria-label={label}
            aria-pressed={activeIndex === index}
            onClick={() => setActiveIndex(index)}
          >
            <Icon size={16} aria-hidden="true" />
            <span className="nav-label">{label}</span>
          </button>
        ))}
      </nav>
      <div className="header-actions">
        <button
          className="icon-button theme-button"
          aria-label="Toggle color theme"
          aria-pressed={dark}
          onClick={toggleTheme}
        >
          <Sun className="theme-icon--light" size={20} aria-hidden="true" />
          <Moon className="theme-icon--dark" size={20} aria-hidden="true" />
        </button>
        <Notifications />
        <span className="header-divider" />
        <ProfileMenu />
      </div>
    </header>
  )
}

function DialogActionCount({
  id,
  value,
  unit,
}: {
  id: string
  value: number | string
  unit: string
}) {
  return (
    <span id={id} className="dialog-action-count">
      {value}
      <span className="sr-only"> {unit}</span>
    </span>
  )
}

function AgentBookmark({
  title,
  saved,
  onSave,
  bookmarkTotal,
  showLabel,
}: {
  title: string
  saved: boolean
  onSave: () => void
  bookmarkTotal?: number
  showLabel?: boolean
}) {
  const countId = useId()
  return (
    <button
      type="button"
      className={saved ? 'save-button saved' : 'save-button'}
      onClick={onSave}
      aria-label={saved ? `Remove ${title} from saved agents` : `Save ${title}`}
      aria-describedby={bookmarkTotal === undefined ? undefined : countId}
      aria-pressed={saved}
    >
      <Bookmark size={20} fill={saved ? 'currentColor' : 'none'} />
      {showLabel && <span>Save</span>}
      {bookmarkTotal !== undefined && (
        <DialogActionCount
          id={countId}
          value={bookmarkTotal + (saved ? 1 : 0)}
          unit="bookmarks"
        />
      )}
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
        <span className="pricing-badge">{agent.pricing}</span>
        {listView && emblem}
      </div>
      {!listView && emblem}
      <div className="card-content">
        <h2 title={agent.title}>{agent.title}</h2>
        <p className="agent-description">{agent.description}</p>
        <div className="rating">
          <Star size={17} fill="currentColor" strokeWidth={1} />
          <span>
            {agent.rating} ({agent.reviews})
          </span>
        </div>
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
  liked,
  starred,
  onSave,
  onLike,
  onStar,
  onClose,
}: {
  agent: Agent
  saved: boolean
  liked: boolean
  starred: boolean
  onSave: () => void
  onLike: () => void
  onStar: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  const countId = useId()
  // Use the existing sample review count as the starting star total.
  const stars = reviewCount(agent.reviews) + (starred ? 1 : 0)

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
        // the dialog has already reopened for the active preview.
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
        Built by <strong>{agent.author}</strong>
      </div>
      <p className="dialog-preview-note">
        Sample listing and statistics. Agent launches and Pi checkout are not
        connected yet.
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          className="go-button dialog-launch"
          aria-label="Hire"
          aria-describedby={`${countId}-hires`}
        >
          <Send size={15} fill="currentColor" />
          <span className="dialog-launch-label">
            <span>Hire</span>
            <DialogActionCount
              id={`${countId}-hires`}
              value={agent.stats.hires}
              unit="hires"
            />
          </span>
        </button>
        <button
          type="button"
          className="save-button"
          onClick={onLike}
          aria-label="Like agent"
          aria-pressed={liked}
          aria-describedby={`${countId}-likes`}
        >
          <Heart
            className="dialog-like-icon"
            size={20}
            fill={liked ? 'currentColor' : 'none'}
          />
          <DialogActionCount
            id={`${countId}-likes`}
            value={agent.stats.likes + (liked ? 1 : 0)}
            unit="likes"
          />
        </button>
        <button
          type="button"
          className="save-button"
          onClick={onStar}
          aria-label="Star agent"
          aria-pressed={starred}
          aria-describedby={`${countId}-stars`}
        >
          <Star
            className="dialog-star-icon"
            size={20}
            fill={starred ? 'currentColor' : 'none'}
          />
          <DialogActionCount
            id={`${countId}-stars`}
            value={stars.toLocaleString('en-US')}
            unit="stars"
          />
        </button>
        <AgentBookmark
          title={agent.title}
          saved={saved}
          onSave={onSave}
          bookmarkTotal={agent.stats.bookmarks}
        />
      </div>
    </dialog>
  )
}

const reviewCount = (value: string) =>
  parseFloat(value) * (value.endsWith('K') ? 1000 : 1)

function toggleValue(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value]
}

export default function Marketplace() {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [sort, setSort] = useState<AgentSort>('Relevance')
  const [saved, setSaved] = useState<string[]>([])
  const [liked, setLiked] = useState<string[]>([])
  const [starred, setStarred] = useState<string[]>([])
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
  const [openedAgent, setOpenedAgent] = useState<Agent | null>(null)
  const toggle = (value: string) =>
    setSelected((current) => toggleValue(current, value))
  const visibleAgents = useMemo(() => {
    const term = query.trim().toLowerCase()
    const filtered = agents.filter((agent) => {
      const matchesQuery =
        !term ||
        `${agent.title} ${agent.description} ${agent.category} ${agent.author}`
          .toLowerCase()
          .includes(term)
      const matchesCategory =
        !selected.some((value) =>
          categories.some(([category]) => category === value),
        ) || selected.includes(agent.category)
      const matchesPricing =
        !selected.some((value) =>
          ['Free', 'Paid', 'Premium'].includes(value),
        ) || selected.includes(agent.pricing)
      const savedFilter = !showSaved || saved.includes(agent.title)
      return matchesQuery && matchesCategory && matchesPricing && savedFilter
    })
    if (sort === 'Top rated')
      return filtered.sort((a, b) => Number(b.rating) - Number(a.rating))
    if (sort === 'Most popular')
      return filtered.sort(
        (a, b) => reviewCount(b.reviews) - reviewCount(a.reviews),
      )
    return filtered
  }, [query, selected, sort, showSaved, saved])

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

  const toggleSave = (title: string) =>
    setSaved((current) => toggleValue(current, title))
  const clearAll = () => {
    setQuery('')
    setSelected([])
    setShowSaved(false)
    setSort('Relevance')
  }
  const agentView = listView ? 'list' : 'grid'
  const renderAgentCards = (inListView: boolean) =>
    visibleAgents.map((agent) => (
      <AgentCard
        key={agent.title}
        agent={agent}
        saved={saved.includes(agent.title)}
        listView={inListView}
        onSave={() => toggleSave(agent.title)}
        onOpen={() => setOpenedAgent(agent)}
      />
    ))

  return (
    <div className="app-shell" id="top">
      <Header />
      <main className="workspace">
        <div className="search-row">
          <AgentSearch
            query={query}
            onQueryChange={setQuery}
            suggestions={visibleAgents}
          />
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
        </div>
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
              <Heart size={15} aria-hidden="true" /> Saved agents
            </button>
            <button
              type="button"
              aria-pressed={sort === 'Top rated'}
              onClick={() => {
                setSort('Top rated')
                filters.close()
              }}
            >
              <Star size={15} aria-hidden="true" /> Top rated
            </button>
          </div>
          <CheckGroup
            title="Category"
            options={categories}
            selected={selected}
            onToggle={toggle}
            defaultOpen
          />
          <div className="compact-filters">
            {sections.slice(0, 3).map((section) => (
              <CheckGroup
                key={section}
                title={section}
                options={
                  section === 'Agent Type'
                    ? [
                        ['Autonomous', '842'],
                        ['Assistant', '786'],
                        ['Workflow', '531'],
                      ]
                    : section === 'Integrations'
                      ? [
                          ['HubSpot', '124'],
                          ['Slack', '98'],
                          ['Notion', '76'],
                        ]
                      : [
                          ['Individual', '1,094'],
                          ['Team', '884'],
                          ['Enterprise', '471'],
                        ]
                }
                selected={selected}
                onToggle={toggle}
                disabled
              />
            ))}
          </div>
          <CheckGroup
            title="Pricing"
            options={[
              [
                'Free',
                String(
                  agents.filter((agent) => agent.pricing === 'Free').length,
                ),
              ],
              [
                'Paid',
                String(
                  agents.filter((agent) => agent.pricing === 'Paid').length,
                ),
              ],
              [
                'Premium',
                String(
                  agents.filter((agent) => agent.pricing === 'Premium').length,
                ),
              ],
            ]}
            selected={selected}
            onToggle={toggle}
            defaultOpen
          />
          <div className="compact-filters">
            {sections.slice(3).map((section) => (
              <CheckGroup
                key={section}
                title={section}
                options={
                  section === 'Rating'
                    ? [
                        ['4+ stars', '1,028'],
                        ['3+ stars', '1,604'],
                      ]
                    : section === 'Publish Date'
                      ? [
                          ['This week', '84'],
                          ['This month', '305'],
                        ]
                      : [
                          ['Featured authors', '226'],
                          ['Verified builders', '814'],
                        ]
                }
                selected={selected}
                onToggle={toggle}
                disabled
              />
            ))}
          </div>
          <button className="clear-button" onClick={clearAll}>
            Clear All Filters
          </button>
        </section>
        <section className="content-area">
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
            {visibleAgents.length ? (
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
            ) : (
              <div className="empty-state">
                <Search size={28} />
                <strong>No agents found</strong>
                <span>Try another search or clear your filters.</span>
                <button onClick={clearAll}>Clear filters</button>
              </div>
            )}
          </section>{' '}
        </section>
      </main>
      {openedAgent && (
        <AgentDetails
          agent={openedAgent}
          saved={saved.includes(openedAgent.title)}
          liked={liked.includes(openedAgent.title)}
          starred={starred.includes(openedAgent.title)}
          onSave={() => toggleSave(openedAgent.title)}
          onLike={() =>
            setLiked((current) => toggleValue(current, openedAgent.title))
          }
          onStar={() =>
            setStarred((current) => toggleValue(current, openedAgent.title))
          }
          onClose={() => setOpenedAgent(null)}
        />
      )}
    </div>
  )
}
