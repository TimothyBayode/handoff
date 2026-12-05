import {
  ArrowRight,
  Compass,
  LockKeyhole,
  Moon,
  Sun,
  WalletCards,
} from 'lucide-react'
import { toggleTheme, useTheme } from '../theme'

const values = [
  {
    icon: Compass,
    title: 'Compare agents',
    body: 'Browse sample listings by category, price, and rating to see what each agent is designed to do.',
  },
  {
    icon: LockKeyhole,
    title: 'Keep invoice work local',
    body: 'Follow-up Desk drafts reminders in your workspace. You choose which invoice files it can use.',
  },
  {
    icon: WalletCards,
    title: 'Connect your wallet',
    body: 'Continue to the marketplace with MetaMask, Coinbase Wallet, or Phantom.',
  },
]

export default function LandingPage() {
  const dark = useTheme() === 'dark'

  return (
    <div className="landing">
      <header className="landing-bar">
        <a className="brand" href="/" aria-label="Handoff home">
          <span className="brand-wordmark">Handoff</span>
        </a>
        <nav className="landing-nav" aria-label="Landing navigation">
          <a href="/agents/">Agents</a>
          <a href="/hires/">My Hires</a>
          <a href="/auth/">Connect wallet</a>
        </nav>
        <button
          className="icon-button theme-button"
          type="button"
          aria-label="Toggle color theme"
          aria-pressed={dark}
          onClick={toggleTheme}
        >
          <Sun className="theme-icon--light" size={20} aria-hidden="true" />
          <Moon className="theme-icon--dark" size={20} aria-hidden="true" />
        </button>
      </header>

      <main>
        <section className="landing-hero">
          <p className="landing-eyebrow">AI agents marketplace</p>
          <h1>
            Hand off the busywork<span className="landing-accent">.</span>
          </h1>
          <p className="landing-lede">
            Explore AI agents for marketing, sales, research, and operations. See what each agent
            can do and find the right fit for your work.
          </p>
          <div className="landing-actions">
            <a className="landing-cta" href="/agents/">
              Browse agents
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a className="landing-secondary" href="/auth/">
              Connect wallet
            </a>
          </div>
          <p className="landing-note">
            Browse the sample catalogue without signing in.
          </p>
        </section>

        <section className="landing-values" aria-label="Why Handoff">
          {values.map(({ icon: Icon, title, body }) => (
            <article key={title} className="landing-value">
              <span className="landing-value-icon" aria-hidden="true">
                <Icon size={20} />
              </span>
              <h2>{title}</h2>
              <p>{body}</p>
            </article>
          ))}
        </section>

        <section className="landing-steps" aria-labelledby="landing-how">
          <p className="landing-eyebrow">Follow-up Desk</p>
          <h2 id="landing-how">From invoices to follow-up drafts</h2>
          <ol>
            <li>
              <span aria-hidden="true">01</span>
              <strong>Import</strong>
              <p>Load an invoice register from your machine.</p>
            </li>
            <li>
              <span aria-hidden="true">02</span>
              <strong>Draft</strong>
              <p>Grant access to the register and generate reminders for overdue invoices.</p>
            </li>
            <li>
              <span aria-hidden="true">03</span>
              <strong>Review</strong>
              <p>Approve the drafts you want to export.</p>
            </li>
          </ol>
        </section>

        <section className="landing-callout">
          <div>
            <h2>Ready to hand something off?</h2>
            <p>Find an agent for the work you want to hand off.</p>
          </div>
          <a className="landing-callout-button" href="/agents/">
            Open the marketplace
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        </section>
      </main>

      <footer className="landing-footer">
        <span>© Handoff</span>
        <nav aria-label="Footer navigation">
          <a href="/agents/">Agents</a>
          <a href="/hires/">My Hires</a>
          <a href="/privacy/">Privacy</a>
        </nav>
      </footer>
    </div>
  )
}
