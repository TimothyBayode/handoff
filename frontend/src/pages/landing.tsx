import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import {
  ArrowUpRight, Check, ChevronUp, ClipboardCheck, Clock3, FileText, LayoutGrid, ListChecks,
  LockKeyhole, Menu, Minus,
} from 'lucide-react'
import {
  BriefArtwork, CatalogueArtwork, ChartArtwork, HeroArtwork,
  MatchArtwork, StatusArtwork, WaveformArtwork,
} from './landing/artwork'
import { useCommerceAccount } from '../pi-auth'
import { navigate } from '../navigate'

// Keep the signed-in dashboard click inside this document so Pi Browser keeps the session.
function openDashboard(event: MouseEvent<HTMLAnchorElement>) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return
  }
  event.preventDefault()
  navigate('/agents/')
}

const features = [
  {
    title: 'Discover the right agent',
    description: 'Browse hosted bots for follow-up, recaps, support replies, and prospect briefs.',
    artwork: <CatalogueArtwork />,
  },
  {
    title: 'Compare before you hire',
    description: 'See what each hosted bot does, along with its category, author, and Pi price.',
    artwork: <BriefArtwork />,
  },
  {
    title: 'See how hires play out',
    description: 'Open My Hires to see ready job credits, hosted jobs, pending checkouts, and Pi payment records.',
    artwork: <ChartArtwork />,
  },
]

const benefits = [
  {
    title: 'A specialist for the task',
    description: 'Find an agent whose focus matches the work you want to hand off.',
    artwork: <MatchArtwork />,
  },
  {
    title: 'See work in progress',
    description: 'My Hires shows your ready credits, hosted jobs, pending checkouts, and payment history.',
    artwork: <WaveformArtwork />,
  },
  {
    title: 'Know what needs a review',
    description: 'Follow-up Desk keeps reminders in a review queue so you can decide what to do next.',
    artwork: <StatusArtwork />,
  },
]

const comparisons = [
  { name: 'Searchable agent catalogue', icon: LayoutGrid },
  { name: 'Pricing and category on listings', icon: ListChecks },
  { name: 'Live hire and payment records', icon: Clock3 },
  { name: 'Drafting from uploaded job inputs', icon: LockKeyhole },
  { name: 'Review before export', icon: ClipboardCheck },
]

function Accent({ children }: { children: ReactNode }) {
  return (
    <span className="landing-accent">
      <FaviconTile />{' '}{children}
    </span>
  )
}

function FaviconTile() {
  return (
    <span className="landing-accent-tile landing-accent-tile--favicon" aria-hidden="true">
      <img src="/favicon.jpg" alt="" width={72} height={72} />
    </span>
  )
}

function SectionHeading({ id, children, description }: {
  id: string; children: ReactNode; description?: string
}) {
  return (
    <header className="landing-section-heading">
      <h2 id={id}>{children}</h2>
      {description && <p>{description}</p>}
    </header>
  )
}

function getCurrentYear() {
  return String(new Date().getFullYear())
}

function FooterAttribution() {
  const [year, setYear] = useState(() => {
    // Start with the exported year so hydration agrees with the static page.
    return typeof document === 'undefined'
      ? getCurrentYear()
      : document.querySelector('.landing-footer-legal time')?.textContent ?? getCurrentYear()
  })
  useEffect(() => { setYear(getCurrentYear()) }, [])

  return (
    <div className="landing-footer-legal">Handoff ©️ <time dateTime={year}>{year}</time></div>
  )
}

function BackToTopButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    function updateVisibility() {
      const { scrollHeight, clientHeight } = document.documentElement
      const scrollableHeight = scrollHeight - clientHeight
      setVisible(scrollableHeight > 0 && window.scrollY >= scrollableHeight / 3)
    }

    const resizeObserver = new ResizeObserver(updateVisibility)
    resizeObserver.observe(document.body)
    window.addEventListener('scroll', updateVisibility, { passive: true })
    window.addEventListener('resize', updateVisibility)
    updateVisibility()

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('scroll', updateVisibility)
      window.removeEventListener('resize', updateVisibility)
    }
  }, [])

  function scrollToTop() {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.querySelector<HTMLElement>('.landing-wordmark--header')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  return (
    <button className="landing-back-to-top" type="button" aria-label="Back to top" disabled={!visible} onClick={scrollToTop}>
      <ChevronUp size={24} strokeWidth={3} aria-hidden="true" />
    </button>
  )
}

function LandingHeader({ signedIn }: { signedIn: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const header = useRef<HTMLElement>(null)
  const menuToggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const bar = header.current
    const landing = bar?.parentElement
    if (!bar || !landing) return

    const updateAnchorOffset = () => {
      const inset = Number.parseFloat(getComputedStyle(bar).insetBlockStart) || 0
      landing.style.setProperty('--landing-anchor-offset', `${inset + bar.offsetHeight + 12}px`)
    }

    const observer = new ResizeObserver(updateAnchorOffset)
    observer.observe(bar)
    updateAnchorOffset()

    return () => {
      observer.disconnect()
      landing.style.removeProperty('--landing-anchor-offset')
    }
  }, [])

  return (
    <header ref={header} className="landing-bar" onKeyDown={event => {
      if (event.key !== 'Escape' || !menuOpen) return
      event.preventDefault()
      setMenuOpen(false)
      menuToggle.current?.focus({ preventScroll: true })
    }}>
      <a className="landing-wordmark landing-wordmark--header" href="/" aria-label="Handoff home">
        <img className="landing-wordmark-mark" src="/favicon.jpg" alt="" width={30} height={30} />
        <span>Handoff</span>
      </a>
      <button
        ref={menuToggle}
        className="landing-menu-toggle"
        type="button"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        aria-controls="landing-header-menu"
        onClick={() => setMenuOpen(open => !open)}
      >
        <Menu size={24} aria-hidden="true" />
      </button>
      <div className="landing-header-menu" id="landing-header-menu">
        <div className="landing-header-menu-content">
          <nav className="landing-nav" aria-label="Landing navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#">Showcase</a>
            <a href="#">Enterprise</a>
            <a href="#">Resources</a>
          </nav>
          <a className="landing-button landing-button--amber" href={signedIn ? '/agents/' : '/auth/'}
            onClick={signedIn ? openDashboard : undefined}>
            {signedIn ? 'Open dashboard' : 'Get Started'}
          </a>
        </div>
      </div>
    </header>
  )
}

export default function LandingPage() {
  // Signed-in visitors get the dashboard instead of a second sign-in prompt.
  const signedIn = Boolean(useCommerceAccount())

  return (
    <div className="landing">
      <LandingHeader signedIn={signedIn} />

      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <h1 id="landing-title">Hand off <FaviconTile /> busywork<br />to the right AI agent</h1>
          <a className="landing-button landing-cta" href="/agents/">Explore the marketplace</a>
          <HeroArtwork />
        </section>

        <section className="landing-container landing-section" id="how-it-works" aria-labelledby="landing-how-it-works-title">
          <SectionHeading id="landing-how-it-works-title">
            How Handoff <Accent>Works</Accent>
          </SectionHeading>
          <div className="landing-card landing-video-frame">
            <iframe
              src="https://www.youtube-nocookie.com/embed/EhQ0zR6wXG4"
              title="How Handoff works: hire AI agents and sign in with Pi"
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        </section>

        <section className="landing-container landing-section" id="features" aria-labelledby="landing-features-title">
          <SectionHeading id="landing-features-title" description="Find AI agents for everyday work, all in one place.">
            Turn everyday tasks into<br />better <Accent>handoffs</Accent>
          </SectionHeading>
          <div className="landing-feature-grid">
            {features.map(({ title, description, artwork }) => (
              <article className="landing-card landing-feature-card" key={title}>
                <div className="landing-card-copy"><h3>{title}</h3><p>{description}</p></div>
                {artwork}
              </article>
            ))}
          </div>
        </section>

        <section className="landing-container landing-section" id="benefits" aria-labelledby="landing-benefits-title">
          <SectionHeading id="landing-benefits-title" description="Spend less time on repeat tasks and stay in control of the work you hand off.">
            Built to Help You <Accent>Focus</Accent>
          </SectionHeading>
          <div className="landing-benefit-grid">
            {benefits.map(({ title, description, artwork }, index) => (
              <div className="landing-benefit-column" key={title}>
                <article className="landing-card landing-benefit-card">
                  {artwork}
                  <div className="landing-card-copy"><h3>{title}</h3><p>{description}</p></div>
                </article>
                {index === 1 && (
                  <article className="landing-card landing-benefit-callout">
                    <div className="landing-card-copy">
                      <h3>Start with one repeat task</h3>
                      <p>See where an AI agent can help and where you want to keep the final say.</p>
                      <a className="landing-button landing-cta" href="#how-it-works">See how it works</a>
                    </div>
                  </article>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="landing-container landing-section landing-comparison" aria-labelledby="landing-comparison-title">
          <div>
            <SectionHeading id="landing-comparison-title" description="Find an agent without starting from a blank prompt. Upload your job input, run a hosted job, and review each draft before exporting its final text.">
              A better way to<br /><Accent>hand off work</Accent>
            </SectionHeading>
            <a className="landing-button landing-button--amber" href={signedIn ? '/agents/' : '/auth/'}
              onClick={signedIn ? openDashboard : undefined}>
              {signedIn ? 'Open dashboard' : 'Get Started'}
            </a>
          </div>
          <div className="landing-comparison-card">
            <table>
              <caption className="landing-visually-hidden">Handoff compared with a manual workflow</caption>
              <thead><tr><th scope="col"><span className="landing-visually-hidden">Feature</span></th><th scope="col">Manual</th><th scope="col">Handoff</th></tr></thead>
              <tbody>
                {comparisons.map(({ name, icon: Icon }) => (
                  <tr key={name}>
                    <th scope="row"><span><Icon aria-hidden="true" /> {name}</span></th>
                    <td><Minus aria-hidden="true" /><span className="landing-visually-hidden">Not built in</span></td>
                    <td><Check aria-hidden="true" /><span className="landing-visually-hidden">Included</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="landing-closing" aria-labelledby="landing-closing-title">
          <h2 id="landing-closing-title">Make room for<br /><Accent>the work that matters</Accent></h2>
          <p>Browse the Handoff catalogue and find an AI agent for the next task on your list.</p>
          <a className="landing-button landing-cta" href="/agents/">Browse agents</a>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container">
          <div className="landing-footer-top">
            <a className="landing-wordmark" href="/" aria-label="Handoff home">Handoff</a>
          </div>
          <div className="landing-footer-links">
            <div className="landing-footer-contact">
              <strong>Reach out to us</strong>
              <a href="/privacy/#contact"><span className="landing-accent-tile" aria-hidden="true"><ArrowUpRight /></span> Contact Handoff</a>
            </div>
            <nav aria-label="Footer navigation">
              <div><strong>Features</strong><a href="#features">Overview</a><a href="#benefits">Benefits</a></div>
              <div><strong>Explore</strong><a href="/agents/">Agents</a><a href="/hires/">My Hires</a><a href="/sample/">Compare bots</a></div>
              <div><strong>Help</strong><a href="/auth/">Sign in</a><a href="/privacy/">Privacy</a></div>
            </nav>
          </div>
          <div className="landing-footer-watermark" aria-hidden="true">Handoff</div>
          <FooterAttribution />
        </div>
      </footer>
      <BackToTopButton />
    </div>
  )
}
