const NAVIGATION_EVENT = 'handoff:navigate'
const LAST_PATH_KEY = 'handoff.last-path'

const restoreTargets = ['/agents/', '/hires/', '/activity/', '/transactions/', '/ask/']

function storage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

function normalizePathname(pathname: string) {
  if (pathname === '/agents' || pathname === '/agents/index.html') return '/agents/'
  if (pathname === '/hires' || pathname === '/hires/index.html') return '/hires/'
  if (pathname === '/sample' || pathname === '/sample/index.html') return '/sample/'
  if (pathname === '/workspace' || pathname === '/workspace/index.html') return '/workspace/'
  if (pathname === '/activity' || pathname === '/activity/index.html') return '/activity/'
  if (pathname === '/transactions' || pathname === '/transactions/index.html')
    return '/transactions/'
  if (pathname === '/ask' || pathname === '/ask/index.html') return '/ask/'
  return pathname
}

/** In-document navigation, so Pi Browser keeps the signed-in frame alive. */
export function navigate(href: string) {
  const pathname = normalizePathname(new URL(href, window.location.href).pathname)
  if (pathname === window.location.pathname) return
  window.history.pushState({ handoff: true }, '', pathname)
  window.scrollTo?.({ top: 0, left: 0 })
  window.dispatchEvent(new Event(NAVIGATION_EVENT))
}

export function subscribeNavigation(listener: () => void) {
  const onNavigation = () => listener()
  window.addEventListener(NAVIGATION_EVENT, onNavigation)
  window.addEventListener('popstate', onNavigation)
  return () => {
    window.removeEventListener(NAVIGATION_EVENT, onNavigation)
    window.removeEventListener('popstate', onNavigation)
  }
}

export function rememberPath(pathname: string) {
  try {
    storage()?.setItem(LAST_PATH_KEY, normalizePathname(pathname))
  } catch {
    // Storage can be unavailable in a third-party frame; navigation still works.
  }
}

export function readLastPath(): string | null {
  try {
    const value = storage()?.getItem(LAST_PATH_KEY)
    return value && restoreTargets.includes(value) ? value : null
  } catch {
    return null
  }
}

export { NAVIGATION_EVENT }
