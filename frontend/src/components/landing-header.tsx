import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Menu } from 'lucide-react'
import { useCommerceAccount } from '../pi-auth'
import { navigate } from '../navigate'

// Keep the signed-in dashboard click inside this document so Pi Browser keeps the session.
export function openDashboard(event: MouseEvent<HTMLAnchorElement>) {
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

export default function LandingHeader() {
  const signedIn = Boolean(useCommerceAccount())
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
