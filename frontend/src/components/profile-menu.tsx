import { createPortal } from 'react-dom'
import { ChevronDown, LifeBuoy, LogIn, Settings } from 'lucide-react'
import { guestAvatarUrl } from '../person-avatar'
import { usePopover } from './use-popover'

const links = [
  { label: 'Setting', href: '/settings/', icon: Settings },
  { label: 'Help & Support', href: '/privacy/#contact', icon: LifeBuoy },
]

export default function ProfileMenu() {
  const { id, trigger, panel, open, style, toggle } = usePopover({ animate: true })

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
        <img className="user-avatar" src={guestAvatarUrl} alt="" />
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
            <nav aria-label="Account navigation">
              <a href="/auth/">
                <LogIn size={16} aria-hidden="true" />
                Sign in with Pi
              </a>
              <a href="/profile/">
                <img
                  className="user-avatar"
                  src={guestAvatarUrl}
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
