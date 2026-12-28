import { useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import {
  approveDesktopLogin,
  desktopLoginMessage,
  fetchCommerceConfig,
  fetchCommerceSession,
  signInMessage,
  signInWithPi,
  type CommerceAccount,
} from '../../pi-auth'

const CODE_PATTERN = /^[a-f0-9]{36}$/

type PageState = 'checking' | 'invalid' | 'signed-out' | 'ready' | 'approved'

export default function DesktopAuthPage() {
  const [code, setCode] = useState('')
  const [state, setState] = useState<PageState>('checking')
  const [account, setAccount] = useState<CommerceAccount | null>(null)
  const [signingIn, setSigningIn] = useState(false)
  const [approving, setApproving] = useState(false)
  const [error, setError] = useState('')
  const approveButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const candidate = new URLSearchParams(window.location.search).get('code') ?? ''
    if (!CODE_PATTERN.test(candidate)) {
      setState('invalid')
      return
    }
    setCode(candidate)
    let active = true
    void fetchCommerceSession()
      .then((existing) => {
        if (!active) return
        if (existing) {
          setAccount(existing)
          setState('ready')
        } else {
          setState('signed-out')
        }
      })
      .catch(() => {
        if (!active) return
        setState('signed-out')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (state === 'ready') approveButton.current?.focus({ preventScroll: true })
  }, [state])

  async function continueWithPi() {
    if (signingIn) return
    setSigningIn(true)
    setError('')
    try {
      const config = await fetchCommerceConfig()
      if (!config.authEnabled) {
        setError('Pi sign-in is not configured for this deployment.')
        return
      }
      if (!config.databaseReady) {
        setError('Handoff cannot reach its account database right now. Try again shortly.')
        return
      }
      const session = await signInWithPi(config)
      setAccount(session)
      setState('ready')
    } catch (failure) {
      setError(signInMessage(failure))
    } finally {
      setSigningIn(false)
    }
  }

  async function approve() {
    if (approving || !code) return
    setApproving(true)
    setError('')
    try {
      await approveDesktopLogin(code)
      setState('approved')
    } catch (failure) {
      const failureCode = (failure as { code?: string } | null)?.code
      if (
        failureCode === 'DESKTOP_LOGIN_INVALID' ||
        failureCode === 'DESKTOP_LOGIN_NOT_FOUND' ||
        failureCode === 'DESKTOP_LOGIN_EXPIRED'
      ) {
        setError(desktopLoginMessage(failure))
        setState('invalid')
      } else if (failureCode === 'SESSION_REQUIRED' || failureCode === 'CSRF_DENIED') {
        const existing = await fetchCommerceSession().catch(() => null)
        if (existing) {
          setAccount(existing)
          setError('Your Pi session needs a refresh. Approve the PC sign-in again.')
        } else {
          setAccount(null)
          setState('signed-out')
          setError('Sign in with Pi again, then approve this PC sign-in.')
        }
      } else {
        setError(desktopLoginMessage(failure))
      }
    } finally {
      setApproving(false)
    }
  }

  const heading = state === 'approved'
    ? 'Your computer is signed in'
    : state === 'invalid'
      ? 'This sign-in link is not valid'
      : 'Approve sign-in on your computer'
  const displayName = account?.username ? account.username : 'your Pi account'

  return (
    <main className="auth-page auth-desktop-page">
      <section
        className="auth-access-panel auth-desktop-panel"
        aria-labelledby="desktop-approval-title"
      >
        <a className="auth-brand" href="/" aria-label="Handoff home">
          <img src="/favicon.jpg" alt="" width={30} height={30} />
          <span>Handoff</span>
        </a>
        <p className="auth-desktop-kicker">PC sign-in</p>
        <h1 id="desktop-approval-title">{heading}</h1>

        {state === 'checking' && (
          <p className="auth-desktop-copy" role="status">Checking your phone session…</p>
        )}

        {state === 'invalid' && (
          <>
            <p className="auth-desktop-copy">
              {error || 'The link is incomplete or has expired. Refresh the QR code on your computer and scan the new code.'}
            </p>
            <div className="auth-desktop-actions">
              <a className="auth-button" href="/">Open Handoff</a>
            </div>
          </>
        )}

        {state === 'signed-out' && (
          <>
            <p className="auth-desktop-copy">
              Sign in with Pi on this phone to approve the sign-in request shown on your computer.
            </p>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="auth-desktop-actions">
              <button
                className="auth-button"
                type="button"
                disabled={signingIn}
                aria-busy={signingIn}
                onClick={() => void continueWithPi()}
              >
                <span className="auth-button-icon">
                  <img src="/auth/pi.png" alt="" width={128} height={128} />
                </span>
                <span>Continue with Pi</span>
              </button>
            </div>
          </>
        )}

        {state === 'ready' && (
          <>
            <p className="auth-desktop-copy">
              Approve the sign-in request shown on your computer for this Pi account.
            </p>
            <p className="auth-desktop-account">Signed in as {displayName}</p>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="auth-desktop-actions">
              <button
                ref={approveButton}
                className="auth-button auth-approve-button"
                type="button"
                disabled={approving}
                aria-busy={approving}
                onClick={() => void approve()}
              >
                <ShieldCheck size={20} aria-hidden="true" />
                <span>{approving ? 'Approving…' : 'Approve PC sign-in'}</span>
              </button>
            </div>
          </>
        )}

        {state === 'approved' && (
          <>
            <span className="auth-desktop-status-icon" aria-hidden="true">
              <ShieldCheck size={30} />
            </span>
            <p className="auth-desktop-copy">
              The sign-in request on your computer was approved. You can close this window and
              return to Handoff on your computer.
            </p>
            <div className="auth-desktop-actions">
              <a className="auth-button" href="/agents/">Continue to Handoff</a>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
