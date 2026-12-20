import { useEffect, useRef, useState } from 'react'
import { PAIR_FOLLOWER, PAIR_LEAD, type NewPair, type PairAction, type PairSnapshot } from '../pair/types'
import { PairRoad } from './PairRoad'
import { QRCodeSVG } from 'qrcode.react'
import { useWarningSignals } from './useWarningSignals'
import type { Language, Translate } from './language'

const POLL_MS = 300

async function pairFetch<T>(path: string, action?: PairAction | 'create', hostKey?: string): Promise<T> {
  const headers: Record<string, string> = {}
  if (hostKey) headers.Authorization = `Bearer ${hostKey}`
  if (action) headers['Content-Type'] = 'application/json'
  const response = await fetch(path, {
    method: action ? 'POST' : 'GET', headers,
    body: action ? JSON.stringify(action === 'create' ? {} : { action }) : undefined,
    signal: AbortSignal.timeout(4500), cache: 'no-store',
  })
  if (response.status === 404) throw new Error('Room expired or unavailable.')
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Pairing server unavailable.')
  }
  return response.json() as Promise<T>
}

export default function PairDemo({ inviteId, language, t }: { inviteId: string | null; language: Language; t: Translate }) {
  const [host, setHost] = useState<NewPair | null>(null)
  const [snapshot, setSnapshot] = useState<PairSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')
  const [sound, setSound] = useState(false)
  const [vibration, setVibration] = useState(false)
  const inviteInput = useRef<HTMLInputElement>(null)
  const roomId = host?.id ?? inviteId
  const key = host?.hostKey
  const endpoint = roomId ? `/api/pair/${encodeURIComponent(roomId)}` : ''
  const followerAlerts = snapshot?.alerts.filter(alert => alert.vehicleId === PAIR_FOLLOWER) ?? []
  const warning = useWarningSignals(host ? [] : followerAlerts, !host, { sound, vibration, voice: false }, language)
  const liveWarning = followerAlerts.find(alert => alert.level !== 'green')
  const shownWarning = liveWarning ?? snapshot?.warning
  const chosenCar = host ? PAIR_LEAD : PAIR_FOLLOWER

  function accept(next: PairSnapshot) {
    setSnapshot(current => !current || next.revision > current.revision ? next : current)
  }

  useEffect(() => {
    if (!endpoint) return
    let stopped = false
    let timer: number
    async function poll() {
      try {
        const data = await pairFetch<PairSnapshot>(endpoint, undefined, key)
        if (stopped) return
        accept(data)
        setOffline(false)
      } catch (failure) {
        if (stopped) return
        if (failure instanceof Error && failure.message === 'Room expired or unavailable.') {
          setError(failure.message)
          return
        }
        setOffline(true)
      }
      timer = window.setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => { stopped = true; window.clearTimeout(timer) }
  }, [endpoint, key])

  async function newRoom() {
    setBusy(true)
    setError('')
    try {
      const room = await pairFetch<NewPair>('/api/pair', 'create')
      setSnapshot(room.snapshot)
      setHost(room)
    } catch {
      setError('Pairing server unavailable. Open SURAKACCHA from the pairing server.')
    } finally {
      setBusy(false)
    }
  }

  async function send(action: PairAction) {
    if (!host) return
    setBusy(true)
    try {
      accept(await pairFetch<PairSnapshot>(endpoint, action, host.hostKey))
      setError('')
      setOffline(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Pairing server unavailable.')
    } finally {
      setBusy(false)
    }
  }

  const invite = new URL(window.location.pathname, window.location.origin)
  if (host) invite.searchParams.set('pair', host.id)

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite.href)
      setCopyStatus('Link copied')
    } catch {
      inviteInput.current?.focus()
      inviteInput.current?.select()
      setCopyStatus('Link selected. Copy it to share.')
    }
  }

  function enableSound() {
    setSound(!sound)
    if (!sound) void warning.unlockSound(true)?.catch(() => {})
  }

  if (!roomId) return <main className="pair-start panel">
    <div className="pair-preview"><PairRoad language={language} elapsedMs={null} /></div>
    <section>
    <h2>{t('Leader')} &amp; {t('Chaser')}</h2>
    <p>{language === 'hi' ? 'कंप्यूटर पर दोनों फ़ोन के लिए अलग QR कोड खोलें।' : 'Open a QR code for each phone on this computer.'}</p>
    <a className="pair-host" href="?live&host">{language === 'hi' ? 'कंप्यूटर डैशबोर्ड' : 'Open computer dashboard'}</a>
    <p>{language === 'hi' ? 'दो फ़ोन के लिए आगे वाली गाड़ी पर सत्र बनाएँ।' : 'Using just two phones? Create the room on the Leader phone.'}</p>
    <button className="primary" disabled={busy} onClick={() => void newRoom()}>
      {t(busy ? 'Creating room…' : 'Create demo room')}
    </button>
    {error && <p className="red" role="alert">{t(error)}</p>}
    </section>
  </main>

  const position = snapshot?.state.vehicles.find(car => car.id === chosenCar)
  const hazard = snapshot?.state.incidents[0]
  return <main className="grid pair-grid">
    <section className="stage panel" aria-label={t('Paired simulation')}>
      <header className="pair-heading">
        <div><h2>{t(chosenCar)}</h2>
          <p>{t('Paired simulation')}</p>
        </div>
        <span className="run-state" data-running={Boolean(snapshot) && !offline && !error}><i />
          {t(error ? 'Room unavailable' : offline ? 'Reconnecting…' : snapshot ? 'Connected' : 'Joining room…')}
        </span>
      </header>
      <div className="road-field">
        {snapshot && <PairRoad language={language} active={!offline && !error}
          elapsedMs={snapshot.phase === 'ready' ? null : snapshot.state.now} />}
        {position && <div className="driver-hud">
          <span>{t(position.id)}</span>
          <strong>{position.speedKmh} <small>km/h</small></strong>
        </div>}
      </div>
    </section>
    <aside className="inspector panel">
      {host ? <section className="instrument pair-details">
        <h2>{t('Chaser')}</h2>
        {!snapshot?.followerOnline && <QRCodeSVG value={invite.href} marginSize={4} size={172} />}
        <p>{t('Open this link on the other phone. Both phones use the same simulated run.')}</p>
        <label className="field">{t('Follower link')}
          <input ref={inviteInput} className="pair-link" readOnly value={invite.href} />
        </label>
        <button className="wide" onClick={() => void copyInvite()}>{t('Copy link')}</button>
        {copyStatus && <p role="status">{t(copyStatus)}</p>}
        {['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
          <p>{t('For another phone, use the public or network address to create the room link.')}</p>}
        <p>{t(snapshot?.followerOnline ? 'Follower connected' : 'Waiting for follower')}</p>
        <button className="wide primary" onClick={() => void send('brake')}
          disabled={busy || offline || snapshot?.phase !== 'ready'}>{t('Simulate sudden brake')}</button>
        <button className="wide" onClick={() => void send('reset')} disabled={busy || offline}>{t('Reset')}</button>
        <p>{t(hazard?.status === 'confirmed' ? 'Hazard confirmed' :
          hazard ? 'Stop awaiting confirmation' : 'Road clear')}</p>
      </section> : <section className="instrument pair-details">
        <h2>{t('Follower alert')}</h2>
        <div className={'pair-warning ' + (shownWarning?.level ?? 'muted')}>
          <strong role="status">{t(liveWarning ? 'Stopped vehicle ahead' :
            shownWarning ? 'Last warning' : 'Waiting for a simulated stop')}</strong>
          {shownWarning && <div className="hazard-metrics">
            <span><small>{t('Time to hazard')}</small><b>{shownWarning.timeToHazardS.toFixed(1)}<em> s</em></b></span>
            <span><small>{t('Distance')}</small><b>{Math.round(shownWarning.distanceM)}<em> m</em></b></span>
          </div>}
        </div>
        <button className="wide" aria-pressed={sound} onClick={enableSound}>{t(sound ? 'Sound on' : 'Enable warning sound')}</button>
        {warning.canVibrate && <label className="pair-feedback">
          <input type="checkbox" checked={vibration} onChange={event => setVibration(event.target.checked)} /> {t('Vibration')}
        </label>}
      </section>}
      {error && <p role="alert" className="instrument red">{t(error)}</p>}
    </aside>
  </main>
}
