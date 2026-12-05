import { guestAvatarUrl } from '../person-avatar'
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

export default function AccountPage({ page }: { page: 'profile' | 'settings' }) {
  return (
    <main className="privacy-page">
      <a className="privacy-back" href="/agents/">
        ← Back to the marketplace
      </a>
      <h1>{page === 'profile' ? 'Profile' : 'Setting'}</h1>
      {page === 'profile' ? (
        <section className="guest-profile">
          <img
            className="user-avatar"
            src={guestAvatarUrl}
            alt=""
            width={64}
            height={64}
          />
          <div>
            <h2>Guest profile</h2>
            <p>You&apos;re browsing Handoff as a guest.</p>
          </div>
        </section>
      ) : (
        <AppearanceSetting />
      )}
    </main>
  )
}
