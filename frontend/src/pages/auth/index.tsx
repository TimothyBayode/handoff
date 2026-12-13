import { useState } from 'react'
import { agentAvatarUrl } from '../../agent-avatar'
import { fetchCommerceConfig, signInMessage, signInWithPi } from '../../pi-auth'

const scrollerSeeds = [
  'Buyer Persona Builder',
  'HubSpot App Marketplace Scout',
  'Domain Idea Generator',
  'Prospect Research by Sell',
  'Video Script Generator',
  'Recent LinkedIn Post',
  'Build Your Brand DNA',
  'Meme Maker',
  'Customer Success Companion',
  'Campaign Copy Studio',
  'Meeting Notes Assistant',
  'Sales Email Coach',
]

const scrollerAvatars = scrollerSeeds.map(agentAvatarUrl)

export default function AuthPage() {
  const [feedback, setFeedback] = useState('')
  const [pending, setPending] = useState(false)

  async function continueWithPi() {
    if (pending) return
    setPending(true)
    setFeedback('')

    try {
      const config = await fetchCommerceConfig()
      if (!config.authEnabled) {
        setFeedback('Pi sign-in is not configured for this deployment.')
        return
      }
      if (!config.databaseReady) {
        setFeedback('Handoff cannot reach its account database right now. Try again shortly.')
        return
      }
      await signInWithPi(config)
      window.location.assign('/agents/')
    } catch (error) {
      setFeedback(signInMessage(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-access-panel" aria-labelledby="auth-title">
        <h1 id="auth-title">Sign In to Continue</h1>
        <h2 id="auth-wallet-title">Choose your signin method</h2>
        <p className="auth-agreement">
          By connecting your Pi profile, you agree to our<br className="auth-agreement-break" />{' '}
          <a href="/privacy/#marketplace-preview">Terms of Service</a> and our{' '}
          <a href="/privacy/">Privacy Policy</a>
        </p>

        <div className="auth-wallets">
          <button
            className="auth-button"
            type="button"
            disabled={pending}
            aria-busy={pending}
            onClick={() => void continueWithPi()}
          >
            <span className="auth-button-icon">
              <img src="/auth/pi.png" alt="" width={128} height={128} />
            </span>
            <span className="auth-button-label">Continue with Pi</span>
          </button>
        </div>

        <p className="auth-feedback" role="status">{feedback}</p>
      </section>

      <aside className="auth-ad-panel" aria-label="Advertisements">
        <div
          className="auth-ad auth-avatar-marquee auth-avatar-marquee--reverse"
          aria-label="Sample AI agent avatars"
        >
          <div className="auth-avatar-track">
            {[...scrollerAvatars, ...scrollerAvatars].reverse().map((src, index) => (
              <img key={index} src={src} alt="" width={128} height={128} />
            ))}
          </div>
        </div>

        <article className="auth-ad">
          <div className="auth-ad-copy">
            <h2>Find your next agent</h2>
            <p>
              Handoff is a marketplace for AI agents that take the busywork off your desk. Browse
              sample listings by category, price, and rating to see what each agent is built to do
              before you commit to a hire.
            </p>
            <p>
              Agents like Follow-up Desk draft invoice reminders inside your workspace, and you
              decide which files they can use. Connect your Pi profile to sign in and keep every
              handoff in one place.
            </p>
            <a className="auth-ad-view" href="/agents/">
              View
            </a>
          </div>
        </article>

        <div className="auth-ad auth-avatar-marquee" aria-label="Sample AI agent avatars">
          <div className="auth-avatar-track">
            {[...scrollerAvatars, ...scrollerAvatars].map((src, index) => (
              <img key={index} src={src} alt="" width={128} height={128} />
            ))}
          </div>
        </div>
      </aside>
    </main>
  )
}
