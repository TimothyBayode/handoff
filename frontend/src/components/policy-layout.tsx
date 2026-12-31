import type { ReactNode } from 'react'
import BackToTopButton from './back-to-top-button'
import LandingHeader from './landing-header'
import SiteFooter from './site-footer'

export default function PolicyLayout({
  title,
  updated,
  lede,
  children,
}: {
  title: string
  updated: string
  lede: string
  children: ReactNode
}) {
  return (
    <div className="landing policy">
      <LandingHeader />

      <main className="landing-container policy-content">
        <header className="policy-header">
          <h1>{title}</h1>
          <p className="policy-updated">Last updated: {updated}</p>
          <p className="policy-lede">{lede}</p>
        </header>
        <div className="policy-sections">{children}</div>
      </main>

      <SiteFooter />
      <BackToTopButton />
    </div>
  )
}
