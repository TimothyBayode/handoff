import { useEffect, useState } from 'react'
import { ArrowRight, LockKeyhole, ShieldCheck } from 'lucide-react'
import {
  fetchCommerceConfig,
  fetchCommerceSession,
  signInMessage,
  signInWithPi,
  type CommerceAccount,
  type CommerceConfig,
} from '../pi-auth'

type LoadState = 'checking' | 'ready' | 'unavailable'

export default function AuthPage() {
  const [config, setConfig] = useState<CommerceConfig | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('checking')
  const [account, setAccount] = useState<CommerceAccount | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    ;(async () => {
      try {
        const nextConfig = await fetchCommerceConfig(controller.signal)
        if (controller.signal.aborted) return
        setConfig(nextConfig)
        if (!nextConfig.authEnabled) {
          setLoadState('unavailable')
          return
        }
        const session = await fetchCommerceSession(controller.signal)
        if (controller.signal.aborted) return
        setAccount(session)
        setLoadState('ready')
      } catch {
        if (!controller.signal.aborted) setLoadState('unavailable')
      }
    })()
    return () => controller.abort()
  }, [])

  async function connect() {
    if (!config?.authEnabled || busy) return
    setBusy(true)
    setError('')
    try {
      await signInWithPi(config)
      window.location.assign('/agents/')
    } catch (reason) {
      setError(signInMessage(reason))
      setBusy(false)
    }
  }

  const status =
    loadState === 'checking'
      ? 'Checking Pi sign-in…'
      : loadState === 'unavailable'
        ? 'Pi sign-in is not available on this deployment yet.'
        : account
          ? `You are signed in as ${account.username}.`
          : 'Sign in with your Pi profile to continue.'

  return (
    <main className="auth-page">
      <a className="privacy-back" href="/agents/">
        ← Back to the marketplace
      </a>
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-mark" aria-hidden="true">
          <ShieldCheck size={26} />
        </div>
        <p className="privacy-kicker">Handoff account</p>
        <h1 id="auth-title">Sign in with Pi</h1>
        <p className="auth-intro">
          Use your Pi profile to keep your hires, saved agents, and purchases with you across
          devices.
        </p>

        <p className="auth-status" role="status" aria-live="polite">
          {loadState === 'ready' && config ? (
            <>
              <span className={`auth-network${config.sandbox ? ' auth-network--testnet' : ''}`}>
                {config.network}
                {config.sandbox ? ' · Sandbox' : ''}
              </span>
              {status}
            </>
          ) : (
            status
          )}
        </p>

        {error ? (
          <p className="auth-error" role="alert">
            {error}
          </p>
        ) : null}

        {account ? (
          <a className="auth-button" href="/agents/">
            Continue to agents
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        ) : (
          <button
            className="auth-button"
            type="button"
            onClick={connect}
            disabled={loadState !== 'ready' || busy || !config?.authEnabled}
          >
            {busy ? 'Waiting for Pi…' : 'Continue with Pi'}
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        )}

        <ul className="auth-facts">
          <li>
            <LockKeyhole size={15} aria-hidden="true" />
            Your Pi password never reaches Handoff.
          </li>
          <li>
            <ShieldCheck size={15} aria-hidden="true" />
            The session is stored in a secure, browser-only cookie.
          </li>
        </ul>

        <p className="auth-legal">
          By continuing you allow Handoff to read your Pi username. You can sign out from your
          profile at any time.
        </p>
      </section>
    </main>
  )
}
