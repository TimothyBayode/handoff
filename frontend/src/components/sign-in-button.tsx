import { useState } from 'react'
import { createPortal } from 'react-dom'
import { fetchCommerceConfig, signInMessage, signInWithPi } from '../pi-auth'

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
      window.location.reload()
    } catch (error) {
      setFeedback(signInMessage(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="header-signin-button"
        disabled={pending}
        aria-busy={pending}
        onClick={() => void signIn()}
      >
        {pending ? 'Signing in…' : 'Sign In'}
      </button>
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
