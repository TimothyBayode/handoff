import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import App, { pageForPath, pageTitle } from './App'

// Local workspace pages are pre-rendered for the loopback runtime and excluded from the hosted deployment.
export const localPagePaths = ['/workspace/']

export const previewPagePaths = [
  '/agents/',
  '/auth/',
  '/hires/',
  '/hires/detail/',
  '/sample/',
  '/activity/',
  '/activity/detail/',
  '/transactions/',
  '/transactions/detail/',
  '/ask/',
]

export function render(pathname: string) {
  const markup = renderToString(
    <StrictMode>
      <App pathname={pathname} />
    </StrictMode>,
  )
  // React emits resource preload links before the page markup. Preserve the
  // existing image preload in the head without adding a second request.
  const preloads = markup.match(/^(?:<link\b[^>]*\/>)+/)?.[0] || ''
  const page = pageForPath(pathname)
  const notFound = page === 'not-found'
  return {
    appHtml: markup.slice(preloads.length),
    headHtml: `${notFound ? '<meta name="robots" content="noindex" />' : ''}${preloads}`,
    title: pageTitle(page),
    status: notFound ? 404 : 200,
  }
}
