import { useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { fetchCommerceConfig, refreshCommerceSession, signInMessage, signInWithPi } from '../pi-auth'

export default function SignInButton() {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')

  async function signIn() {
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
      refreshCommerceSession()
    } catch (error) {
      setFeedback(signInMessage(error))
    } finally {
      setPending(false)
    }
  }

  // Without JavaScript the same control stays a plain link to the sign-in page.
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    event.preventDefault()
    void signIn()
  }

  return (
    <>
      <a
        className="header-signin-button"
        href="/auth/"
        aria-busy={pending || undefined}
        aria-disabled={pending || undefined}
        onClick={handleClick}
      >
        {pending ? 'Signing in…' : 'Sign In'}
      </a>
      {feedback &&
        createPortal(
          <p className="header-signin-feedback" role="status">
            {feedback}
          </p>,
          document.body,
        )}
    </>
  )
}
