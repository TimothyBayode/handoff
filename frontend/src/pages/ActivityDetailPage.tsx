import { useMemo } from 'react'
import { ArrowLeft, ArrowUpRight, Clock3 } from 'lucide-react'
import AppShell from '../components/app-shell'
import ActivityIcon from '../components/activity/activity-icon'
import {
  buildActivityEvents,
  explorerTxHref,
} from '../activity/data'
import { hireHref } from '../hires/data'
import { useAccountData } from '../purchases'

export default function ActivityDetailPage({ activityId }: { activityId: string | null }) {
  const { hires, devices, catalogue, loading, signedOut, error, hydrated, reload } = useAccountData()
  const events = useMemo(
    () => buildActivityEvents(hires, devices, catalogue),
    [hires, devices, catalogue],
  )
  const event = activityId ? events.find(item => item.id === activityId) ?? null : null

  return (
    <AppShell page="activity">
      <div className="activity-detail">
        <a className="hire-back" href="/activity/">
          <ArrowLeft size={17} aria-hidden="true" /> Activity
        </a>
        {!hydrated || signedOut ? (
          <section className="hire-state" aria-labelledby="activity-detail-signin-title">
            <h2 id="activity-detail-signin-title">Sign in to view this activity</h2>
            <p className="hire-muted">
              Sign in with Pi to see the account event recorded for this link.
            </p>
            <a className="hire-button hire-primary" href="/auth/">Sign in with Pi</a>
          </section>
        ) : loading ? (
          <section className="hire-state" role="status" aria-live="polite">
            <h2>Loading activity details…</h2>
            <p className="hire-muted">Checking your Pi account for this event.</p>
          </section>
        ) : error ? (
          <section className="hire-state" role="alert">
            <h2>Activity details could not load</h2>
            <p className="hire-muted">{error}</p>
            <button className="hire-button" type="button" onClick={reload}>Try again</button>
          </section>
        ) : !event ? (
          <section className="hire-state" aria-labelledby="activity-missing-title">
            <h2 id="activity-missing-title">Activity not found</h2>
            <p className="hire-muted">
              This activity event is not part of your account, or the link is out of date.
            </p>
            <a className="hire-button" href="/activity/">Back to Activity</a>
          </section>
        ) : (
          <>
            <header className="activity-detail-heading">
              <span
                className="activity-icon"
                data-category={event.category.toLowerCase()}
              >
                <ActivityIcon type={event.type} />
              </span>
              <div className="activity-detail-copy">
                <h1>{event.type}</h1>
                <p className="activity-detail-title">{event.title}</p>
                <p className="activity-detail-time">
                  <Clock3 size={14} aria-hidden="true" />
                  <time dateTime={event.timestamp}>{event.dateGroup} at {event.time}</time>
                  <span aria-hidden="true">·</span>
                  <span>{event.category}</span>
                </p>
              </div>
            </header>

            <div className="hires-panel activity-detail-panel">
              <section className="hire-detail-card" aria-labelledby="activity-event-details-title">
                <h2 id="activity-event-details-title">Event details</h2>
                <dl>
                  {event.metadata.map(item => (
                    <div key={item.label}>
                      <dt>{item.label}</dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {event.conversation && (
                <section className="hire-detail-card activity-response" aria-labelledby="activity-response-title">
                  <h2 id="activity-response-title">Handoff response</h2>
                  <p>{event.conversation}</p>
                </section>
              )}

              {(event.hireId || event.transactionHash) && (
                <div className="activity-detail-actions">
                  {event.hireId && (
                    <a className="hire-button hire-primary" href={hireHref(event.hireId)}>
                      View Hire
                    </a>
                  )}
                  {event.transactionHash && (
                    <a
                      className="hire-button"
                      href={explorerTxHref(event.transactionHash, event.network)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View on Explorer <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
