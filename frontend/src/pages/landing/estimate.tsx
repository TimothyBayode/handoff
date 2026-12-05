import { useState } from 'react'

const inputs = [
  { id: 'tasks', label: 'Tasks per week', min: 1, max: 40, step: 1, unit: '' },
  { id: 'manual', label: 'Time per task', min: 5, max: 120, step: 5, unit: ' min' },
  { id: 'review', label: 'Review time per task', min: 0, max: 120, step: 5, unit: ' min' },
] as const

const hours = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })

function formatHours(minutes: number) {
  return `${hours.format(minutes / 60)} h`
}

export default function TimeEstimate() {
  const [values, setValues] = useState({ tasks: 12, manual: 45, review: 15 })
  const manualMinutes = values.tasks * values.manual
  const reviewMinutes = values.tasks * values.review
  const difference = manualMinutes - reviewMinutes
  const reduction = Math.max(0, Math.round(difference / manualMinutes * 100))
  const change = difference < 0 ? 'added' : 'saved'

  return (
    <div className="landing-estimate">
      <div className="landing-estimate-controls">
        <h3>Time savings calculator</h3>
        {inputs.map(({ id, label, min, max, step, unit }) => (
          <label className="landing-estimate-input" key={id}>
            <span>{label}<strong aria-hidden="true">{values[id]}{unit}</strong></span>
            <input
              type="range" min={min} max={max} step={step} value={values[id]}
              aria-valuetext={`${values[id]}${unit ? ' minutes' : ' tasks'}`}
              onChange={event => {
                const value = event.currentTarget.valueAsNumber
                setValues(current => ({ ...current, [id]: value }))
              }}
            />
          </label>
        ))}
        <div className="landing-estimate-total">
          <span>Estimated time {change} per week</span>
          <output aria-live="polite">{formatHours(Math.abs(difference))}</output>
        </div>
      </div>
      <div className="landing-estimate-results">
        <div className="landing-estimate-summary">
          <h3>Your week with an agent</h3>
          <div className="landing-estimate-breakdown">
            <div className="landing-estimate-gauge">
              <svg viewBox="0 0 190 105" aria-hidden="true" focusable="false">
                <defs>
                  <linearGradient id="landing-gauge">
                    <stop stopColor="#663de8" />
                    <stop offset="1" stopColor="#a38cf9" />
                  </linearGradient>
                </defs>
                <path d="M14 95a81 81 0 0 1 162 0" className="landing-gauge-base" />
                {reduction > 0 && <path d="M14 95a81 81 0 0 1 162 0" pathLength={100} stroke="url(#landing-gauge)" strokeDasharray={`${reduction} 100`} />}
              </svg>
              <span><strong>{reduction}%</strong> less time</span>
            </div>
            <dl>
              <div><dt>Review each week</dt><dd>{formatHours(reviewMinutes)}</dd></div>
              <div><dt>Time {change} each week</dt><dd>{formatHours(Math.abs(difference))}</dd></div>
              <div><dt>Time {change} in 4 weeks</dt><dd>{formatHours(Math.abs(difference) * 4)}</dd></div>
              <div><dt>Time {change} in 52 weeks</dt><dd>{formatHours(Math.abs(difference) * 52)}</dd></div>
            </dl>
          </div>
        </div>
        <div className="landing-estimate-baseline">
          <h3>Your week without an agent</h3>
          <dl>
            <div><dt>Manual work per week</dt><dd>{formatHours(manualMinutes)}</dd></div>
            <div><dt>Manual work in 4 weeks</dt><dd>{formatHours(manualMinutes * 4)}</dd></div>
            <div><dt>Manual work in 52 weeks</dt><dd>{formatHours(manualMinutes * 52)}</dd></div>
          </dl>
        </div>
        <p className="landing-estimate-note">Illustrative estimate based on your inputs. It assumes the agent handles the task and you spend the review time shown.</p>
      </div>
    </div>
  )
}
