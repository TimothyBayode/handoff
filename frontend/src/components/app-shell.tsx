import type { ReactNode } from 'react'
import SiteHeader from './site-header'

export default function AppShell({
  page = 'discover',
  onAskHandoff,
  search,
  after,
  children,
}: {
  page?: 'discover' | 'hires'
  onAskHandoff?: () => void
  search?: ReactNode
  after?: ReactNode
  children: ReactNode
}) {
  const workspace = search || page !== 'hires'
  return (
    <div className={`app-shell${page === 'hires' ? ' hires-shell' : ''}`} id="top">
      <SiteHeader page={page} onAskHandoff={onAskHandoff} />
      <main className={workspace ? 'workspace' : 'hires-workspace'}>
        {search}
        {search ? <div className="content-area">{children}</div> : children}
      </main>
      {after}
    </div>
  )
}
