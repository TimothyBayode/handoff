import { useCallback, useEffect, useState } from 'react'
import { agentAvatarUrl } from '../../agent-avatar'
import DesktopQrLogin from '../../components/desktop-qr-login'
import { navigate } from '../../navigate'
import { fetchCommerceConfig, fetchCommerceSession, signInMessage, signInWithPi } from '../../pi-auth'

const scrollerSeeds = [
  'Follow-up Desk',
  'Recap Desk',
  'Support Reply Desk',
  'Prospect Brief Desk',
  'Invoice follow-ups',
  'Meeting recaps',
  'Support replies',
  'Prospect briefs',
  'Source-linked drafts',
  'Review queues',
  'CSV exports',
  'Pi checkout',
]

const scrollerAvatars = scrollerSeeds.map(agentAvatarUrl)

export default function AuthPage() {
  const [feedback, setFeedback] = useState('')
  const [pending, setPending] = useState(false)
  const [desktopSignIn, setDesktopSignIn] = useState(false)
  const handleDesktopApproved = useCallback(() => navigate('/agents/'), [])

  // A confirmed session never needs the sign-in screen again.
  useEffect(() => {
    const controller = new AbortController()
    void fetchCommerceSession(controller.signal)
      .then(async account => {
        if (controller.signal.aborted) return
        if (account) {
          navigate('/agents/')
          return
        }
        try {
          const config = await fetchCommerceConfig(controller.signal)
          if (controller.signal.aborted) return
          setDesktopSignIn(config.authEnabled && config.databaseReady)
        } catch {
          // The Pi button reports configuration problems if the visitor continues there.
        }
      })
      .catch(() => {
        // A failed lookup leaves the sign-in control in place.
      })
    return () => controller.abort()
  }, [])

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
      // Stay in this document: Pi Browser drops the session on a full page load.
      navigate('/agents/')
    } catch (error) {
      setFeedback(signInMessage(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="auth-page">
      <div
        className="auth-avatar-marquee auth-avatar-marquee--reverse"
        aria-label="Hosted bot avatars"
      >
        <div className="auth-avatar-track">
          {[...scrollerAvatars, ...scrollerAvatars].reverse().map((src, index) => (
            <img key={index} src={src} alt="" width={128} height={128} />
          ))}
        </div>
      </div>

      <section className="auth-access-panel" aria-labelledby="auth-title">
        <a className="auth-brand" href="/" aria-label="Handoff home">
          <img src="/favicon.jpg" alt="" width={30} height={30} />
          <span>Handoff</span>
        </a>
        <h1 id="auth-title">Sign In to Continue</h1>
        <p className="auth-agreement">
          By connecting your Pi profile, you agree to our<br className="auth-agreement-break" />{' '}
          <a href="/privacy/#hosted-bots">Terms of Service</a> and our{' '}
          <a href="/privacy/">Privacy Policy</a>
        </p>

        <div className={`auth-wallets${desktopSignIn ? ' has-desktop-login' : ''}`}>
          {desktopSignIn && (
            <>
              <DesktopQrLogin onApproved={handleDesktopApproved} />
              <p className="auth-divider">or continue if you opened Handoff in the Pi browser</p>
            </>
          )}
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

      <div className="auth-avatar-marquee" aria-label="Hosted bot avatars">
        <div className="auth-avatar-track">
          {[...scrollerAvatars, ...scrollerAvatars].map((src, index) => (
            <img key={index} src={src} alt="" width={128} height={128} />
          ))}
        </div>
      </div>
    </main>
  )
}
