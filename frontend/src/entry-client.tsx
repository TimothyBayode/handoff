import { StrictMode, useEffect, useState } from 'react'
import { hydrateRoot } from 'react-dom/client'
import App from './App'
import { hasCommerceSessionToken } from './pi-auth'
import { readLastPath, rememberPath, subscribeNavigation } from './navigate'
import { restoreTheme } from './theme'

const root = document.getElementById('root')
if (!root) throw new Error('The frontend root is missing.')

restoreTheme()
window.addEventListener('pageshow', (event) => {
  if (event.persisted) restoreTheme()
})

// Pi Browser reopens the PiNet wrapper at its entry URL. Signed-in visitors return
// to the page they were on instead of the landing page.
const lastPath = readLastPath()
if (window.location.pathname === '/' && lastPath && hasCommerceSessionToken()) {
  window.location.replace(lastPath)
}

function Root() {
  const [pathname, setPathname] = useState(window.location.pathname)

  useEffect(() => {
    rememberPath(pathname)
    return subscribeNavigation(() => setPathname(window.location.pathname))
  }, [pathname])

  return <App pathname={pathname} />
}

hydrateRoot(
  root,
  <StrictMode>
    <Root />
  </StrictMode>,
)
