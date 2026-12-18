import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, X } from 'lucide-react'
import { formatDate, formatDateAndTime, relativeStart } from '../hires/data'
import { useAccountData } from '../purchases'
import { usePopover } from './use-popover'

type AccountNotification = {
  id: string
  title: string
  message: string
  time: string
  dateTime: string
}

function buildNotifications(
  hires: ReturnType<typeof useAccountData>['hires'],
  devices: ReturnType<typeof useAccountData>['devices'],
): AccountNotification[] {
  const agentTitles = new Map(hires.map((hire) => [hire.agentId, hire.agent]))
  const updates: AccountNotification[] = []

  for (const hire of hires) {
    if (hire.kind === 'access') {
      updates.push({
        id: `access-${hire.id}`,
        title: 'Access active',
        message: `${hire.agent} access is active until ${hire.expiresAt ? formatDate(hire.expiresAt) : 'its expiry date'}.`,
        time: relativeStart(hire.startedAt),
        dateTime: hire.startedAt,
      })
    } else {
      updates.push({
        id: `checkout-${hire.id}`,
        title: hire.status === 'Payment Pending' ? 'Payment pending' : 'Checkout awaiting payment',
        message: `${hire.agent} checkout is ${hire.status.toLowerCase()}. Complete the Pi payment to unlock 30-day access.`,
        time: relativeStart(hire.startedAt),
        dateTime: hire.startedAt,
      })
    }
  }

  for (const device of devices) {
    const agent = device.agent ? agentTitles.get(device.agent) ?? device.agent : 'a hosted bot'
    if (device.revoked_at) {
      updates.push({
        id: `device-revoked-${device.id}`,
        title: 'Device access revoked',
        message: `${device.name} can no longer use ${agent}.`,
        time: relativeStart(new Date(device.revoked_at).toISOString()),
        dateTime: new Date(device.revoked_at).toISOString(),
      })
    } else {
      updates.push({
        id: `device-active-${device.id}`,
        title: 'Device paired',
        message: `${device.name} is paired with ${agent}. Last seen ${formatDateAndTime(device.last_seen_at)}.`,
        time: relativeStart(new Date(device.last_seen_at).toISOString()),
        dateTime: new Date(device.last_seen_at).toISOString(),
      })
    }
  }

  return updates.sort((left, right) => Date.parse(right.dateTime) - Date.parse(left.dateTime))
}

export default function Notifications() {
  const { id, trigger, panel, open, style, toggle, close } = usePopover({ animate: true })
  const { account, hires, devices, loading, signedOut, error } = useAccountData()
  const [readAll, setReadAll] = useState(false)
  const notifications = useMemo(
    () => (account ? buildNotifications(hires, devices) : []),
    [account, hires, devices],
  )
  const unreadCount = readAll ? 0 : notifications.length
  const hasUpdates = notifications.length > 0
  const status = loading
    ? 'Checking account updates'
    : !account || signedOut
      ? 'Sign in to see account updates'
      : error
        ? 'Account updates unavailable'
        : hasUpdates
          ? `${notifications.length} ${notifications.length === 1 ? 'update' : 'updates'} · ${readAll ? 'All read' : `${unreadCount} unread`}`
          : 'No account updates yet'

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="icon-button notification"
        aria-label={open ? 'Close notifications' : 'Notifications'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={style ? id : undefined}
        onClick={toggle}
      >
        <Bell className="notification-bell" size={20} aria-hidden="true" />
        <X className="notification-close" size={20} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {unreadCount}
          </span>
        )}
      </button>
      {style &&
        createPortal(
          <section
            ref={panel}
            id={id}
            className="popover notification-panel"
            role="dialog"
            aria-labelledby={`${id}-title`}
            inert={!open}
            tabIndex={-1}
            style={style}
          >
            <div className="notification-panel-heading">
              <div>
                <h2 id={`${id}-title`}>Notifications</h2>
                <p aria-live="polite">{status}</p>
              </div>
              <div className="notification-actions">
                <button
                  type="button"
                  className="notification-read"
                  disabled={!hasUpdates || readAll}
                  onClick={() => {
                    panel.current?.focus({ preventScroll: true })
                    setReadAll(true)
                  }}
                >
                  Mark all as read
                </button>
                <button
                  type="button"
                  className="icon-button popover-close"
                  aria-label="Close notification panel"
                  onClick={close}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            {hasUpdates ? (
              <ul className="notification-list" role="list" tabIndex={0} aria-label="Account updates">
                {notifications.map((notification) => (
                  <li
                    key={notification.id}
                    className={`notification-item${readAll ? '' : ' unread'}`}
                  >
                    <h3>
                      {notification.title}
                      {!readAll && <span className="notification-dot" aria-hidden="true" />}
                    </h3>
                    <p>{notification.message}</p>
                    <span className="notification-time">
                      <time dateTime={notification.dateTime}>{notification.time}</time>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="notification-empty" role="status">
                {loading
                  ? 'Checking your Pi account for purchase and device updates.'
                  : !account || signedOut
                    ? 'Sign in with Pi to see your bot access, pending checkouts, and paired devices here.'
                    : error
                      ? error
                      : 'No account updates yet. Hire a hosted bot or pair a device to see updates here.'}
              </p>
            )}
          </section>,
          document.body,
        )}
    </>
  )
}
