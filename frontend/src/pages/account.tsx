import { personAvatarUrl } from '../person-avatar'
import { useCommerceAccountState } from '../pi-auth'
import { toggleTheme, useTheme } from '../theme'

function AppearanceSetting() {
  const dark = useTheme() === 'dark'

  return (
    <section>
      <h2>Appearance</h2>
      <label className="appearance-option">
        <input type="checkbox" checked={dark} onChange={toggleTheme} />
        Dark mode
      </label>
    </section>
  )
}

function AccountProfile() {
  const { account, loading } = useCommerceAccountState()

  if (loading) {
    return (
      <section className="guest-profile" role="status" aria-live="polite">
        <div>
          <h2>Checking your Pi account…</h2>
          <p>Loading your profile.</p>
        </div>
      </section>
    )
  }

  if (!account) {
    return (
      <section className="guest-profile">
        <div>
          <h2>Sign in to view your profile</h2>
          <p>
            Connect your Pi account to see your Pi profile here.{' '}
            <a href="/auth/">Sign in with Pi</a>
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="guest-profile">
      <img
        className="user-avatar"
        src={personAvatarUrl(account.id)}
        alt=""
        width={64}
        height={64}
      />
      <div>
        <h2>{account.username || 'Pi account'}</h2>
        <p>You’re signed in to Handoff with Pi.</p>
      </div>
    </section>
  )
}

export default function AccountPage({ page }: { page: 'profile' | 'settings' }) {
  return (
    <main className="privacy-page">
      <a className="privacy-back" href="/agents/">
        ← Back to the marketplace
      </a>
      <h1>{page === 'profile' ? 'Profile' : 'Setting'}</h1>
      {page === 'profile' ? <AccountProfile /> : <AppearanceSetting />}
    </main>
  )
}
