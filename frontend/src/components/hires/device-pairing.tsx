import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { HireAgent } from './hire-list'
import { createDevicePairing, revokeDevice, type CatalogueAgent, type Device } from '../../commerce'
import { formatDateAndTime, isLiveHire, type Hire } from '../../hires/data'

type ActiveBot = { id: string; title: string }
type ActiveCode = { code: string; expiresAt: number; title: string }

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

export default function DevicePairing({
  hires,
  devices,
  catalogue,
  onChanged,
}: {
  hires: Hire[]
  devices: Device[]
  catalogue: CatalogueAgent[]
  onChanged: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [pairingError, setPairingError] = useState('')
  const [deviceError, setDeviceError] = useState('')
  const [pairing, setPairing] = useState<ActiveCode | null>(null)
  const titles = new Map(catalogue.map(agent => [agent.id, agent.title]))
  const bots: ActiveBot[] = [...new Map(
    hires.filter(isLiveHire).map(hire => [hire.agentId, { id: hire.agentId, title: hire.agent }]),
  ).values()]

  async function createCode(bot: ActiveBot) {
    if (busy) return
    setBusy(`pair:${bot.id}`)
    setPairingError('')
    setPairing(null)
    try {
      const result = await createDevicePairing(bot.id)
      setPairing({ code: result.code, expiresAt: result.expiresAt, title: bot.title })
    } catch (failure) {
      setPairingError(errorMessage(failure, 'The pairing code could not be created. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  async function revoke(device: Device) {
    if (busy) return
    setBusy(`revoke:${device.id}`)
    setDeviceError('')
    try {
      await revokeDevice(device.id)
      onChanged()
    } catch (failure) {
      setDeviceError(errorMessage(failure, 'The device could not be revoked. Try again.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <section className="hires-panel hire-section device-pairing-panel" aria-labelledby="device-pairing-title">
        <div className="hire-section-heading device-pairing-heading">
          <h2 id="device-pairing-title">Device activation</h2>
          <button
            className="hire-button device-pairing-refresh"
            type="button"
            disabled={busy !== null}
            aria-label="Refresh device activation"
            title="Refresh device activation"
            onClick={onChanged}
          >
            <RefreshCw className="device-pairing-refresh-icon" size={16} aria-hidden="true" />
            <span className="device-pairing-refresh-label">Refresh</span>
          </button>
          <p className="hire-muted">
            Create a one-time code, enter it in the local Handoff workspace, and the signed device can run local AI for that bot.
          </p>
        </div>
        {bots.length === 0 ? (
          <p className="hire-empty">Hire a hosted bot before pairing a device.</p>
        ) : (
          <div className="device-pairing-grid">
            {bots.map(bot => (
              <article key={bot.id} className="hire-live-card device-pairing-card">
                <div className="hire-live-heading">
                  <HireAgent agent={bot.title} />
                </div>
                <p className="hire-current-step">Pair this device for {bot.title}.</p>
                <button
                  className="hire-button hire-primary"
                  type="button"
                  aria-label={`Create pairing code for ${bot.title}`}
                  disabled={busy !== null}
                  onClick={() => void createCode(bot)}
                >
                  {busy === `pair:${bot.id}` ? 'Creating code...' : 'Create pairing code'}
                </button>
              </article>
            ))}
          </div>
        )}
        {pairing && (
          <div className="device-pairing-code-panel">
            <div className="device-pairing-code-copy" role="status" aria-live="polite">
              <p className="hire-muted">
                Enter this one-time code in your local Handoff workspace for {pairing.title}. It expires {formatDateAndTime(pairing.expiresAt)}.
              </p>
              <code className="device-pairing-code">{pairing.code}</code>
              <p className="hire-muted">The code works once. Creating a new code invalidates any unused code.</p>
            </div>
            <button className="hire-button" type="button" onClick={() => setPairing(null)}>
              Hide code
            </button>
          </div>
        )}
        {pairingError && <p className="device-error" role="alert">{pairingError}</p>}
      </section>
      <section className="hires-panel hire-section device-list-panel" aria-labelledby="paired-devices-title">
        <div className="device-list-heading">
          <h2 id="paired-devices-title">Paired devices</h2>
          <span className="hire-count">{devices.length} {devices.length === 1 ? 'device' : 'devices'}</span>
        </div>
        {devices.length === 0 ? (
          <p className="hire-empty">No devices are paired yet.</p>
        ) : (
          <ul className="device-list" aria-label="Paired devices">
            {devices.map(device => (
              <li key={device.id} className="device-item">
                <div className="device-item-copy">
                  <strong>{device.name}</strong>
                  <p className="device-meta">
                    <span>{titles.get(device.agent ?? '') ?? device.agent ?? 'Hosted bot'}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {device.revoked_at === null
                        ? `Last seen ${formatDateAndTime(device.last_seen_at)}`
                        : `Revoked ${formatDateAndTime(device.revoked_at)}`}
                    </span>
                  </p>
                </div>
                {device.revoked_at === null && (
                  <button
                    className="hire-button"
                    type="button"
                    aria-label={`Revoke ${device.name}`}
                    disabled={busy !== null}
                    onClick={() => void revoke(device)}
                  >
                    {busy === `revoke:${device.id}` ? 'Revoking...' : 'Revoke'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {deviceError && <p className="device-error" role="alert">{deviceError}</p>}
      </section>
    </>
  )
}
