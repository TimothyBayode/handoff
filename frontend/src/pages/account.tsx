import { guestAvatarUrl, personAvatarUrl } from '../person-avatar'
import { useCommerceAccount } from '../pi-auth'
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
  const account = useCommerceAccount()

  return (
    <section className="guest-profile">
      <img
        className="user-avatar"
        src={account ? personAvatarUrl(account.id) : guestAvatarUrl}
        alt=""
        width={64}
        height={64}
      />
      <div>
        <h2>{account ? account.username || 'Pi account' : 'Guest profile'}</h2>
        <p>{account ? 'You’re signed in to Handoff with Pi.' : 'You’re browsing Handoff as a guest.'}</p>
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
