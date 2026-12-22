import type { ReactNode } from 'react'
import SiteHeader from './site-header'

export default function AppShell({
  page = 'discover',
  onAskHandoff,
  search,
  after,
  children,
}: {
  page?: 'discover' | 'hires' | 'activity' | 'transactions'
  onAskHandoff?: () => void
  search?: ReactNode
  after?: ReactNode
  children: ReactNode
}) {
  const workspace = Boolean(search) || page === 'discover'
  const pageClass = page === 'discover' ? '' : ` ${page}-shell`
  return (
    <div className={`app-shell${pageClass}`} id="top">
      <SiteHeader page={page} onAskHandoff={onAskHandoff} />
      <main className={workspace ? 'workspace' : 'hires-workspace'}>
        {search}
        {search ? <div className="content-area">{children}</div> : children}
      </main>
      {after}
    </div>
  )
}
