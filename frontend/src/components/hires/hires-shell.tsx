import type { ReactNode } from 'react'
import SiteHeader from '../site-header'

export default function HiresShell({
  children,
  searchRow,
  onAskHandoff,
}: {
  children: ReactNode
  searchRow?: ReactNode
  onAskHandoff?: () => void
}) {
  return (
    <div className="app-shell hires-shell">
      <SiteHeader page="hires" onAskHandoff={onAskHandoff} />
      <main className={searchRow ? 'workspace' : 'hires-workspace'}>
        {searchRow}
        {searchRow ? <div className="content-area">{children}</div> : children}
      </main>
    </div>
  )
}
