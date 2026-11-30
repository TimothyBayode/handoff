export const mobileViewportQuery = '(max-width: 640px)'

export function isMobileViewport() {
  return window.matchMedia(mobileViewportQuery).matches
}

export function subscribeToMobileViewport(onChange: () => void) {
  const viewport = window.matchMedia(mobileViewportQuery)
  viewport.addEventListener('change', onChange)
  return () => viewport.removeEventListener('change', onChange)
}
