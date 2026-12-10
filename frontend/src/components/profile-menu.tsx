import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, LifeBuoy, LogIn, Settings } from 'lucide-react'
import { guestAvatarUrl, personAvatarUrl } from '../person-avatar'
import { useCommerceAccount } from '../pi-auth'
import { usePopover } from './use-popover'

const links = [
  { label: 'Setting', href: '/settings/', icon: Settings },
  { label: 'Help & Support', href: '/privacy/#contact', icon: LifeBuoy },
]

export default function ProfileMenu() {
  const { id, trigger, panel, open, style, toggle } = usePopover({ animate: true })
  const account = useCommerceAccount()
  const avatar = useMemo(() => account ? personAvatarUrl(account.id) : guestAvatarUrl, [account])

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="profile"
        aria-label={open ? 'Close profile menu' : 'Open profile menu'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={style ? id : undefined}
        onClick={toggle}
      >
        <img className="user-avatar" src={avatar} alt="" />
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {style &&
        createPortal(
          <section
            ref={panel}
            id={id}
            className="popover profile-menu"
            role="dialog"
            aria-label="Profile menu"
            inert={!open}
            tabIndex={-1}
            style={style}
          >
            {account && (
              <p className="profile-menu-account">Signed in as <strong>{account.username || 'Pi account'}</strong></p>
            )}
            <nav aria-label="Account navigation">
              {!account && (
                <a href="/auth/">
                  <LogIn size={16} aria-hidden="true" />
                  Connect wallet
                </a>
              )}
              <a href="/profile/">
                <img
                  className="user-avatar"
                  src={avatar}
                  alt=""
                  width={16}
                  height={16}
                />
                Profile
              </a>
              {links.map(({ label, href, icon: Icon }) => (
                <a key={href} href={href}>
                  <Icon size={16} aria-hidden="true" />
                  {label}
                </a>
              ))}
            </nav>
          </section>,
          document.body,
        )}
    </>
  )
}
