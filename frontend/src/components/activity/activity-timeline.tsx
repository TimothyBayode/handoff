import { ArrowUpRight } from 'lucide-react'
import {
  activityHref,
  explorerTxHref,
  type ActivityEvent,
} from '../../activity/data'
import { hireHref } from '../../hires/data'
import ActivityIcon from './activity-icon'

function eventLink(event: ActivityEvent) {
  if (event.transactionHash) {
    return (
      <a
        className="activity-link"
        href={explorerTxHref(event.transactionHash, event.network)}
        target="_blank"
        rel="noreferrer"
      >
        View Transaction <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    )
  }
  if (event.hireId) {
    return (
      <a className="activity-link" href={hireHref(event.hireId)}>
        View Hire <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    )
  }
  return (
    <a className="activity-link" href={activityHref(event.id)}>
      {event.conversation ? 'View Conversation' : 'View Details'}{' '}
      <ArrowUpRight size={14} aria-hidden="true" />
    </a>
  )
}

export default function ActivityTimeline({ events }: { events: ActivityEvent[] }) {
  if (!events.length) {
    return (
      <p className="activity-empty" role="status">
        No activity matches your filters.
      </p>
    )
  }

  const groups = events.reduce<Array<{ group: string; items: ActivityEvent[] }>>(
    (result, event) => {
      const current = result[result.length - 1]
      if (current?.group === event.dateGroup) current.items.push(event)
      else result.push({ group: event.dateGroup, items: [event] })
      return result
    },
    [],
  )

  return (
    <div className="activity-timeline">
      {groups.map(({ group, items }) => (
        <section key={group} className="activity-group">
          <h2>{group}</h2>
          <div className="activity-group-list">
            {items.map(event => (
              <article key={event.id} className="activity-event">
                <span
                  className="activity-icon"
                  data-category={event.category.toLowerCase()}
                >
                  <ActivityIcon type={event.type} />
                </span>
                <div className="activity-event-card">
                  <div className="activity-event-head">
                    <div>
                      <p className="activity-event-type">{event.type}</p>
                      <p className="activity-event-title">{event.title}</p>
                    </div>
                    <time dateTime={event.timestamp}>{event.time}</time>
                  </div>
                  <p className="activity-event-description">{event.description}</p>
                  <div className="activity-event-foot">
                    <span className="activity-event-category">{event.category}</span>
                    {eventLink(event)}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
