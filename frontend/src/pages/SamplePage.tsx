import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, X } from 'lucide-react'
import SiteHeader from '../components/site-header'
import { useHydrated } from '../hydrated'
import { fetchSampleComparison, type SampleComparison } from '../commerce'
import { agentAvatarUrl } from '../agent-avatar'
import { agentHref, formatDelivery } from '../hires/data'

export default function SamplePage() {
  const hydrated = useHydrated()
  const [data, setData] = useState<SampleComparison | null>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!hydrated) return
    const controller = new AbortController()
    setLoading(true)
    void fetchSampleComparison(controller.signal).then((result) => {
      if (controller.signal.aborted) return
      setData(result)
      setLoading(false)
    })
    return () => controller.abort()
  }, [hydrated, version])

  return (
    <div className="app-shell sample-shell">
      <SiteHeader page="sample" />
      <main className="workspace sample-workspace">
        <section className="sample-header" aria-labelledby="sample-title">
          <p className="sample-kicker">Shared sample brief</p>
          <h1 id="sample-title">Compare hosted bots on the same brief</h1>
          <p className="sample-lead">
            Every hosted bot runs the same fixed public sample brief on Handoff&apos;s server.
            Compare each bot&apos;s Pi price, measured server processing time, and rubric-checked
            output quality before you hire.
          </p>
          {data && <p className="sample-basis">{data.basis}</p>}
          <div className="sample-actions">
            <a className="hire-button hire-primary" href="/agents/">Browse hosted bots</a>
            <a className="hire-button" href="/auth/">Sign in with Pi</a>
          </div>
        </section>

        {!hydrated ? (
          <section className="hires-panel sample-panel" aria-labelledby="sample-runtime-title">
            <h2 id="sample-runtime-title">Open with JavaScript to compare</h2>
            <p className="hire-muted">
              This page loads the fixed shared sample brief and each bot&apos;s rubric results
              from Handoff&apos;s catalogue API.
            </p>
            <a className="hire-button" href="/agents/">Browse hosted bots</a>
          </section>
        ) : loading ? (
          <section className="hires-panel sample-panel" role="status" aria-live="polite">
            <h2>Loading the shared sample comparison</h2>
            <p className="hire-muted">Running the public sample brief for each hosted bot.</p>
          </section>
        ) : !data ? (
          <section className="hires-panel sample-panel" role="alert">
            <h2>Sample comparison could not load</h2>
            <p className="hire-muted">Handoff&apos;s catalogue API did not return the shared sample results.</p>
            <button className="hire-button" type="button" onClick={() => setVersion((value) => value + 1)}>
              Try again
            </button>
          </section>
        ) : (
          <>
            <section className="hires-panel sample-panel" aria-labelledby="sample-table-title">
              <div className="hire-section-heading">
                <h2 id="sample-table-title">At a glance</h2>
                <span className="hire-count">{data.comparisons.length} hosted bots</span>
              </div>
              <p className="hire-muted">
                Sample brief: {data.title} ({data.today}). Delivery time is measured server
                processing for this sample run only; it excludes network time and Pi checkout.
              </p>
              <div className="sample-table-wrap">
                <table className="sample-table">
                  <thead>
                    <tr>
                      <th scope="col">Hosted bot</th>
                      <th scope="col">Cost</th>
                      <th scope="col">Delivery time</th>
                      <th scope="col">Output quality</th>
                      <th scope="col">Sample items</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.comparisons.map((item) => (
                      <tr key={item.id}>
                        <th scope="row">
                          <span className="hire-agent">
                            <img src={agentAvatarUrl(item.title)} alt="" width={38} height={38} />
                            <strong>{item.title}</strong>
                          </span>
                        </th>
                        <td>{item.price} Pi</td>
                        <td>{formatDelivery(item.delivery_ms)}</td>
                        <td>{item.quality.passed}/{item.quality.total} rubric checks passed</td>
                        <td>{item.itemCount} {item.itemCount === 1 ? 'item' : 'items'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="sample-grid" aria-label="Shared sample outputs">
              {data.comparisons.map((item) => (
                <article key={item.id} className="sample-card">
                  <header className="sample-card-head">
                    <img className="sample-emblem" src={agentAvatarUrl(item.title)} alt="" width={48} height={48} />
                    <div>
                      <h2>{item.title}</h2>
                      <p>{item.category} · by {item.author}</p>
                    </div>
                  </header>
                  <p className="sample-card-description">{item.description}</p>
                  <dl className="sample-metrics">
                    <div><dt>Cost</dt><dd>{item.price} Pi</dd></div>
                    <div><dt>Delivery time</dt><dd>{formatDelivery(item.delivery_ms)}</dd></div>
                    <div><dt>Output quality</dt><dd>{item.quality.passed}/{item.quality.total} checks</dd></div>
                  </dl>
                  <ul className="sample-checks" aria-label={`${item.title} sample rubric`}>
                    {item.quality.checks.map((check) => (
                      <li key={check.id} data-passed={check.passed}>
                        {check.passed
                          ? <Check size={15} aria-hidden="true" />
                          : <X size={15} aria-hidden="true" />}
                        <span>{check.passed ? check.label : `Not met: ${check.label}`}</span>
                      </li>
                    ))}
                  </ul>
                  <pre className="sample-output" aria-label={`${item.title} sample output`}>{item.content}</pre>
                  <div className="sample-card-actions">
                    <a className="hire-button hire-primary" href={agentHref(item.id)}>
                      Open {item.title} <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
