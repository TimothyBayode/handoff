import type { ReactNode } from 'react'
import SiteHeader from '../site-header'

export default function AskGridShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell hires-shell ask-grid-shell" id="top">
      <SiteHeader page="ask-grid" />
      <main className="ask-grid-main">{children}</main>
    </div>
  )
}
