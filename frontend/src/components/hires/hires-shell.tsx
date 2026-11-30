import type { ReactNode } from 'react'
import SiteHeader from '../site-header'

export default function HiresShell({
  children,
  searchRow,
  onAskRelay,
}: {
  children: ReactNode
  searchRow?: ReactNode
  onAskRelay?: () => void
}) {
  return (
    <div className="app-shell hires-shell">
      <SiteHeader page="hires" onAskRelay={onAskRelay} />
      <main className={searchRow ? 'workspace' : 'hires-workspace'}>
        {searchRow}
        {searchRow ? <div className="content-area">{children}</div> : children}
      </main>
    </div>
  )
}
