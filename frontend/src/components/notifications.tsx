import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, X } from 'lucide-react'
import { relativeStart } from '../hires/data'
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
): AccountNotification[] {
  const updates: AccountNotification[] = []

  for (const hire of hires) {
    if (hire.kind === 'credit') {
      if ((hire.remaining ?? 0) > 0) {
        updates.push({
          id: `credit-ready-${hire.id}`,
          title: 'Job credit ready',
          message: `${hire.agent} has ${hire.remaining} job ${hire.remaining === 1 ? 'credit' : 'credits'} ready. Open its desk to assign work.`,
          time: relativeStart(hire.startedAt),
          dateTime: hire.startedAt,
        })
      }
    } else if (hire.kind === 'job') {
      if (hire.status === 'Running') {
        updates.push({
          id: `job-running-${hire.id}`,
          title: 'Hosted job running',
          message: `${hire.agent} is working on ${hire.task}.`,
          time: relativeStart(hire.startedAt),
          dateTime: hire.startedAt,
        })
      } else if (hire.status === 'Failed') {
        updates.push({
          id: `job-failed-${hire.id}`,
          title: 'Hosted job failed',
          message: `${hire.agent} could not finish ${hire.task}. Any reserved credit was refunded.`,
          time: relativeStart(hire.completedAt ?? hire.startedAt),
          dateTime: hire.completedAt ?? hire.startedAt,
        })
      } else {
        const drafts = hire.draftCount ?? 0
        updates.push({
          id: `job-completed-${hire.id}`,
          title: 'Drafts ready for review',
          message: `${hire.agent} finished ${hire.task} with ${drafts} ${drafts === 1 ? 'draft' : 'drafts'} ready to review.`,
          time: relativeStart(hire.completedAt ?? hire.startedAt),
          dateTime: hire.completedAt ?? hire.startedAt,
        })
      }
    } else {
      updates.push({
        id: `checkout-${hire.id}`,
        title: hire.status === 'Payment Pending' ? 'Payment pending' : 'Checkout awaiting payment',
        message: `${hire.agent} checkout is ${hire.status.toLowerCase()}. Complete the Pi payment to add one job credit.`,
        time: relativeStart(hire.startedAt),
        dateTime: hire.startedAt,
      })
    }
  }

  return updates.sort((left, right) => Date.parse(right.dateTime) - Date.parse(left.dateTime))
}

export default function Notifications() {
  const { id, trigger, panel, open, style, toggle, close } = usePopover({ animate: true })
  const { account, hires, loading, signedOut, error } = useAccountData()
  const [readAll, setReadAll] = useState(false)
  const notifications = useMemo(
    () => (account ? buildNotifications(hires) : []),
    [account, hires],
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
                  ? 'Checking your Pi account for credit and job updates.'
                  : !account || signedOut
                    ? 'Sign in with Pi to see your job credits, hosted jobs, and pending checkouts here.'
                    : error
                      ? error
                      : 'No account updates yet. Buy a job credit from a hosted bot or run a hosted job to see updates here.'}
              </p>
            )}
          </section>,
          document.body,
        )}
    </>
  )
}
