import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { RefreshCw } from 'lucide-react'
import {
  desktopLoginMessage,
  pollDesktopLogin,
  startDesktopLogin,
  type DesktopLoginStart,
} from '../pi-auth'

type Phase = 'starting' | 'ready' | 'expired' | 'approved' | 'error'

const POLL_INTERVAL_MS = 1500
const QR_OPTIONS = {
  errorCorrectionLevel: 'M' as const,
  margin: 2,
  width: 320,
  color: { dark: '#151515', light: '#ffffff' },
}

export default function DesktopQrLogin({ onApproved }: { onApproved: () => void }) {
  const [attempt, setAttempt] = useState(0)
  const [phase, setPhase] = useState<Phase>('starting')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    let pollTimer: ReturnType<typeof setInterval> | undefined
    let expiryTimer: ReturnType<typeof setTimeout> | undefined
    let polling = false
    let pollFailures = 0

    const stopTimers = () => {
      if (pollTimer !== undefined) {
        clearInterval(pollTimer)
        pollTimer = undefined
      }
      if (expiryTimer !== undefined) {
        clearTimeout(expiryTimer)
        expiryTimer = undefined
      }
    }
    const markExpired = () => {
      if (cancelled) return
      stopTimers()
      setPhase('expired')
    }
    const showFailure = (failure: unknown) => {
      if (cancelled) return
      stopTimers()
      setError(desktopLoginMessage(failure))
      setPhase('error')
    }

    setPhase('starting')
    setQrDataUrl('')
    setError('')

    void (async () => {
      let started: DesktopLoginStart
      try {
        started = await startDesktopLogin(controller.signal)
      } catch (failure) {
        if (!cancelled) showFailure(failure)
        return
      }
      if (cancelled) return

      let dataUrl = ''
      try {
        dataUrl = await QRCode.toDataURL(started.approvalUrl, QR_OPTIONS)
      } catch {
        if (!cancelled) {
          stopTimers()
          setError('Handoff could not render the QR code. Try a new one.')
          setPhase('error')
        }
        return
      }
      if (cancelled) return
      setQrDataUrl(dataUrl)
      setPhase('ready')

      // The server checks expiry on every status call. Only use the local clock
      // for the hint timer when it agrees the code is still live.
      const remaining = started.expiresAt - Date.now()
      if (remaining > 0) expiryTimer = setTimeout(markExpired, remaining)

      const checkStatus = async () => {
        if (cancelled || polling) return
        polling = true
        try {
          const result = await pollDesktopLogin(started.pollToken, controller.signal)
          if (cancelled) return
          pollFailures = 0
          if (result.state === 'approved') {
            stopTimers()
            setPhase('approved')
            onApproved()
          } else if (result.state === 'expired') {
            markExpired()
          }
        } catch (failure) {
          if (cancelled) return
          const code = (failure as { code?: string } | null)?.code
          if (code === 'DESKTOP_LOGIN_NOT_FOUND' || code === 'DESKTOP_LOGIN_EXPIRED') {
            markExpired()
          } else if (
            code === 'DESKTOP_LOGIN_INVALID' ||
            code === 'RATE_LIMITED' ||
            code === 'AUTH_DISABLED' ||
            code === 'SESSION_NOT_CONFIRMED'
          ) {
            showFailure(failure)
          } else {
            // A brief network failure should not discard a live QR code.
            pollFailures += 1
            if (pollFailures >= 3) showFailure(failure)
          }
        } finally {
          polling = false
        }
      }
      pollTimer = setInterval(() => void checkStatus(), POLL_INTERVAL_MS)
      void checkStatus()
    })()

    return () => {
      cancelled = true
      controller.abort()
      stopTimers()
    }
  }, [attempt, onApproved])

  const showRefresh = phase === 'expired' || phase === 'error'
  const placeholder = phase === 'approved'
    ? 'Approved'
    : phase === 'expired'
      ? 'QR code expired'
      : phase === 'error'
        ? 'QR code unavailable'
        : 'Preparing QR code…'

  return (
    <section className="auth-desktop-login" aria-labelledby="auth-qr-title">
      <p className="auth-qr-title" id="auth-qr-title">Sign in with your phone</p>
      <p className="auth-qr-hint">
        Open Pi Browser on your phone and scan this QR code to sign in on this computer.
      </p>
      <div className="auth-qr-frame" data-phase={phase}>
        {phase === 'ready' && qrDataUrl ? (
          <img
            className="auth-qr-image"
            src={qrDataUrl}
            alt="QR code to approve Handoff sign-in on your phone"
            width={320}
            height={320}
          />
        ) : (
          <span className="auth-qr-placeholder" role="status">{placeholder}</span>
        )}
      </div>
      {phase === 'ready' && (
        <p className="auth-qr-expiry">This code expires after five minutes and works once.</p>
      )}
      {phase === 'approved' && (
        <p className="auth-qr-status" role="status">Approved. Signing you in…</p>
      )}
      {phase === 'expired' && (
        <p className="auth-qr-status" role="status">This QR code expired. Get a new one to try again.</p>
      )}
      {phase === 'error' && <p className="auth-qr-error" role="alert">{error}</p>}
      {showRefresh && (
        <button
          type="button"
          className="auth-qr-refresh"
          onClick={() => setAttempt(value => value + 1)}
        >
          <RefreshCw size={14} aria-hidden="true" /> New QR code
        </button>
      )}
    </section>
  )
}
