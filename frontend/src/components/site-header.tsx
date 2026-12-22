import { useEffect, useRef, useState, type MouseEvent } from 'react'
import {
  Activity,
  BotMessageSquare,
  BriefcaseBusiness,
  Compass,
  Moon,
  ReceiptText,
  Sun,
} from 'lucide-react'
import { toggleTheme, useTheme } from '../theme'
import { navigate } from '../navigate'
import { useCommerceAccountState } from '../pi-auth'
import { mobileViewportQuery } from '../viewport'
import Notifications from './notifications'
import ProfileMenu from './profile-menu'
import SignInButton from './sign-in-button'

const navigationItems = [
  { label: 'Discover', icon: Compass, href: '/agents/' },
  { label: 'My Hires', icon: BriefcaseBusiness, href: '/hires/' },
  { label: 'Activity', icon: Activity, href: '/activity/' },
  { label: 'Transactions', icon: ReceiptText, href: '/transactions/' },
  { label: 'Ask Handoff', icon: BotMessageSquare },
]

export default function SiteHeader({
  page = 'discover',
  onAskHandoff,
}: {
  page?: 'discover' | 'hires' | 'activity' | 'transactions'
  onAskHandoff?: () => void
}) {
  const currentIndex = page === 'transactions' ? 3 : page === 'activity' ? 2 : page === 'hires' ? 1 : 0
  const [activeIndex, setActiveIndex] = useState(currentIndex)
  const [navHidden, setNavHidden] = useState(false)
  const navigation = useRef<HTMLElement>(null)
  const dark = useTheme() === 'dark'
  const { account } = useCommerceAccountState()
  // Keep account controls hidden until a Pi session exists on every page.
  const signedOut = !account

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
    navigate(href)
  }

  useEffect(() => {
    setActiveIndex(currentIndex)
  }, [currentIndex])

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
    <header className={`topbar${dark ? ' dark-mode' : ''}`}>
      <a className="brand" href="/" aria-label="Handoff home" onClick={handleLink}>
        <img className="brand-mark" src="/favicon.jpg" alt="" width={30} height={30} />
        <span className="brand-wordmark">Handoff</span>
      </a>
      <nav
        ref={navigation}
        className="main-nav"
        aria-label="Main navigation"
        data-active-index={activeIndex}
        data-scroll-hidden={navHidden || undefined}
      >
        {navigationItems.map(({ label, icon: Icon, href }, index) => {
          const className = activeIndex === index ? 'nav-item active' : 'nav-item'
          const content = (
            <>
              <Icon size={16} aria-hidden="true" />
              <span className="nav-label">{label}</span>
            </>
          )
          if (href && (index !== 0 || page !== 'discover')) {
            return (
              <a
                key={label}
                className={className}
                href={href}
                aria-label={label}
                aria-current={index === currentIndex ? 'page' : undefined}
                onClick={handleLink}
              >
                {content}
              </a>
            )
          }
          const openHelper = label === 'Ask Handoff' ? onAskHandoff : undefined
          return (
            <button
              key={label}
              type="button"
              className={className}
              aria-label={label}
              aria-haspopup={openHelper ? 'dialog' : undefined}
              aria-pressed={openHelper ? undefined : activeIndex === index}
              onClick={openHelper ?? (() => setActiveIndex(index))}
            >
              {content}
            </button>
          )
        })}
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
  )
}
