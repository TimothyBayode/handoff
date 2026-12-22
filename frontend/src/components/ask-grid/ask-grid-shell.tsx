import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import {
  Activity,
  BotMessageSquare,
  BriefcaseBusiness,
  Compass,
  Menu,
  Moon,
  ReceiptText,
  Sun,
} from 'lucide-react'
import { navigate } from '../../navigate'
import { useCommerceAccountState } from '../../pi-auth'
import { toggleTheme, useTheme } from '../../theme'
import Notifications from '../notifications'
import ProfileMenu from '../profile-menu'
import SignInButton from '../sign-in-button'

const primaryLinks = [
  { label: 'Discover', href: '/agents/', icon: Compass },
  { label: 'My Hires', href: '/hires/', icon: BriefcaseBusiness },
  { label: 'Activity', href: '/activity/', icon: Activity },
  { label: 'Transactions', href: '/transactions/', icon: ReceiptText },
]

export default function AskGridShell({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const dark = useTheme() === 'dark'
  const { account } = useCommerceAccountState()
  const signedOut = !account

  useEffect(() => {
    if (!mobileNavOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileNavOpen])

  function toggleNavigation() {
    if (window.matchMedia('(max-width: 900px)').matches) {
      setMobileNavOpen(open => !open)
      return
    }
    setSidebarCollapsed(collapsed => !collapsed)
  }

  // Keep signed-in visits in this document; a full load drops the Pi Browser session.
  function handleLink(event: MouseEvent<HTMLAnchorElement>) {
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
    const href = event.currentTarget.getAttribute('href')
    if (!href || href.startsWith('#')) return
    event.preventDefault()
    setMobileNavOpen(false)
    navigate(href)
  }

  return (
    <div
      className={`app-shell hires-shell ask-grid-shell${sidebarCollapsed ? ' is-nav-collapsed' : ''}${mobileNavOpen ? ' is-mobile-nav-open' : ''}`}
      id="top"
    >
      <header className={`topbar ask-grid-topbar${dark ? ' dark-mode' : ''}`}>
        <button
          type="button"
          className="icon-button ask-nav-toggle"
          aria-label="Toggle navigation"
          aria-controls="ask-grid-nav"
          aria-expanded={mobileNavOpen || !sidebarCollapsed}
          onClick={toggleNavigation}
        >
          <Menu size={20} aria-hidden="true" />
        </button>
        <a className="brand" href="/" aria-label="Handoff home" onClick={handleLink}>
          <img className="brand-mark" src="/favicon.jpg" alt="" width={30} height={30} />
          <span className="brand-wordmark">Handoff</span>
        </a>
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
          {signedOut ? (
            <SignInButton />
          ) : (
            <>
              <Notifications />
              <span className="header-divider" />
              <ProfileMenu />
            </>
          )}
        </div>
      </header>

      <div className="ask-grid-body">
        <button
          type="button"
          className="ask-nav-backdrop"
          aria-label="Close navigation"
          tabIndex={mobileNavOpen ? 0 : -1}
          onClick={() => setMobileNavOpen(false)}
        />
        <aside id="ask-grid-nav" className="ask-nav" aria-label="Navigation">
          <nav className="ask-nav-group" aria-label="Primary navigation">
            {primaryLinks.map(({ label, href, icon: Icon }) => (
              <a
                key={href}
                className="ask-nav-item"
                href={href}
                aria-label={label}
                title={sidebarCollapsed ? label : undefined}
                onClick={handleLink}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </a>
            ))}
          </nav>
          <div className="ask-nav-group ask-nav-tools">
            <p className="ask-nav-heading">Tools</p>
            <nav aria-label="Tools">
              <a
                className="ask-nav-item is-active"
                href="/ask-grid/"
                aria-label="Ask Grid"
                aria-current="page"
                title={sidebarCollapsed ? 'Ask Grid' : undefined}
                onClick={handleLink}
              >
                <BotMessageSquare size={18} aria-hidden="true" />
                <span>Ask Grid</span>
              </a>
            </nav>
          </div>
        </aside>

        <main className="ask-grid-main">{children}</main>
      </div>
    </div>
  )
}
