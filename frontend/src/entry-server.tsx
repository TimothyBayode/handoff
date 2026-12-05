import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import App, { pageForPath } from './App'
import { hireHref, previewHires } from './hires/data'

export const previewPagePaths = ['/agents/', '/auth/', '/hires/', ...previewHires.map(({ id }) => hireHref(id))]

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
    title: page === 'auth' ? 'Sign In — Handoff' : page === 'hires' ? 'My Hires — Handoff' : page === 'hire-detail' ? 'Hire Details — Handoff' : undefined,
    status: notFound ? 404 : 200,
  }
}
