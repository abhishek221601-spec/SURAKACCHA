import { useEffect, useRef, useState } from 'react'
import type { Language } from './language'
import { useWarningSignals } from './useWarningSignals'
import { QRCodeSVG } from 'qrcode.react'
import { Station, GpsRoad } from './Station'
import { gpsSpeed } from './gpsRoad'
import { ALERT_RADIUS_M } from '../pair/types'
import './live.css'
import { ImpactPhone } from './Impact'
import type { ImpactStatus } from '../pair/impact'

type Session = { id: string; key: string; invite?: string }
export type Reading = {
  traffic?: import('../pair/traffic').Traffic
  trafficMs?: number
  guided?: boolean
  remainingMs?: number
  impact?: ImpactStatus
  phones: Record<'lead' | 'follower', 'waiting' | 'online' | 'offline'>
  accuracy: Record<'lead' | 'follower', number | null>
  estimated: Partial<Record<'lead' | 'follower', number>>
  synchronized?: boolean
  age: number
  now: number; oldest?: number; joined: boolean; lead: number | null; follower: number | null
  gap: number | null; aligned?: boolean; event?: { time: number; kind: 'slow' | 'stop' }
}
const endpoint = import.meta.env.VITE_LIVE_URL || '/api/live'
const feedback = { sound: true, vibration: true, voice: false }

export async function send<T>(body: object): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(4000), cache: 'no-store', keepalive: true,
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

export default function LiveDrive({ language }: { language: Language }) {
  if (import.meta.env.MODE === 'pages') {
    return <Station language={language} host send={sendLocal} standalone />
  }
  const params = new URLSearchParams(location.search)
  if (params.has('impact')) {
    const [id, key] = location.hash.slice(1).split('.')
    return <main className="drive">{id && key
      ? <ImpactPhone language={language} access={{ id, key }} send={send} />
      : <p>Open a driver invitation from the computer dashboard.</p>}</main>
  }
  if (params.has('host') || params.has('demo')) {
    return <Station language={language} host={params.has('host')} send={send} />
  }
  return <GpsPhone language={language} />
}

async function sendLocal<T>(body: object): Promise<T> {
  const { simulate } = await import('./browserDemo')
  return simulate<T>(body)
}

function GpsPhone({ language }: { language: Language }) {
  const tr = (en: string, hi: string) => language === 'hi' ? hi : en
  const [invitation] = useState(() => location.hash.slice(1))
  const following = !!invitation && new URLSearchParams(location.search).get('seat') !== 'lead'
  const [session, setSession] = useState<Session>()
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState<Reading>()
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  const [paired, setPaired] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const [retry, setRetry] = useState(0)
  const [ended, setEnded] = useState(false)
  const link = useRef<HTMLInputElement>(null)
  const event = following && !gpsError ? reading?.event : undefined
  const alerts = event ? [{
    vehicleId: 'paired', distanceM: reading?.gap ?? 0, timeToHazardS: 0,
    level: event.kind === 'stop' ? 'red' as const : 'amber' as const,
  }] : []
  const signals = useWarningSignals(alerts, !!session, feedback, language)
  const invite = session?.invite ? location.origin + location.pathname + '?live#' + session.id + '.' + session.invite : ''
  const leadUrl = location.origin + location.pathname + '?live'

  async function start() {
    if (!window.isSecureContext || !navigator.geolocation) return setProblem('gps')
    if (following) void signals.unlockSound()?.catch(() => {})
    setBusy(true)
    setProblem('')
    const [id, key] = invitation.split('.')
    try {
      const result = await send<Session>(invitation ? { action: 'join', id, key, seat: following ? 'follower' : 'lead' } : { action: 'create' })
      if (invitation) history.replaceState(null, '', location.pathname + '?live')
      setSession(result)
    } catch (error) {
      setProblem(error instanceof Error && error.message === '403' ? 'expired' : 'network')
    } finally { setBusy(false) }
  }

  useEffect(() => {
    if (!session) return
    const { id, key } = session
    let active = true
    let position: GeolocationPosition | undefined
    let timer = 0
    let stale = 0
    let offset: number | undefined
    let pending = false
    let denied = false
    function success(value: GeolocationPosition) {
      if (!active || document.hidden) return
      position = value
      setGpsError(value.coords.accuracy > 100 ? 'coarse' : '')
    }
    function failure(error: GeolocationPositionError) {
      if (!active) return
      denied = error.code === 1
      if (denied || !position || Date.now() - position.timestamp > 3500) {
        position = undefined
        setGpsError(denied ? 'denied' : 'waiting')
      }
    }
    const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 6000 }
    const watch = navigator.geolocation.watchPosition(success, failure, options)

    async function sync() {
      const coords = position?.coords
      const age = position ? Date.now() - position.timestamp : Infinity
      if (age > 2500 && !pending && !denied && !document.hidden) {
        pending = true
        navigator.geolocation.getCurrentPosition(value => {
          pending = false
          success(value)
        }, error => {
          pending = false
          failure(error)
        }, options)
      }
      const valid = coords && coords.accuracy <= 100 && age <= 15000 && !document.hidden
      const fix = valid && coords ? {
        lat: coords.latitude, lon: coords.longitude, speed: coords.speed ?? null,
        heading: coords.heading ?? null, accuracy: coords.accuracy, time: position!.timestamp + (offset ?? 0),
      } : null
      const sent = performance.now()
      try {
        const data = await send<Reading>({ action: 'sync', id, key, fix })
        if (!active) return
        const elapsed = performance.now() - sent
        if (offset === undefined && elapsed < 1500) offset = Math.round(data.now + elapsed / 2 - Date.now())
        if (data.joined) setPaired(true)
        const ageMs = elapsed + data.now - (data.oldest ?? data.now)
        const remaining = 3500 - ageMs
        window.clearTimeout(stale)
        if (document.hidden || ageMs > 15000) setReading(undefined)
        else {
          const delayed = { ...data, age: Math.ceil(ageMs / 1000), event: undefined, aligned: false }
          setReading(remaining > 0 ? { ...data, age: 0 } : delayed)
          stale = window.setTimeout(() => setReading(undefined), Math.min(4000, remaining > 0 ? remaining : 15000 - ageMs))
        }
        setProblem('')
      } catch (error) {
        if (!active) return
        setReading(undefined)
        if (error instanceof Error && error.message === '403') {
          setEnded(true)
          setSession(undefined)
          return
        }
        setProblem('network')
      }
      timer = window.setTimeout(sync, Math.max(200, 1000 - (performance.now() - sent)))
    }
    function hide() {
      setReading(undefined)
      position = undefined
    }
    document.addEventListener('visibilitychange', hide)
    void sync()
    return () => {
      active = false
      navigator.geolocation.clearWatch(watch)
      document.removeEventListener('visibilitychange', hide)
      window.clearTimeout(timer)
      window.clearTimeout(stale)
    }
  }, [session, retry])

  function end() {
    if (session) void send({ action: 'end', id: session.id, key: session.key }).catch(() => {})
    setSession(undefined)
    setReading(undefined)
    setEnded(true)
  }

  const status = !paired ? tr('Waiting for second phone', 'दूसरे फ़ोन की प्रतीक्षा है')
    : !reading ? tr('Updating readings…', 'माप अपडेट हो रहे हैं…')
    : reading.gap == null ? tr('Waiting for fresh readings from both phones', 'दोनों फ़ोन के नए माप की प्रतीक्षा है')
    : reading.age ? tr('Last readings · alerts paused', 'पिछला माप · चेतावनी रुकी है')
    : !reading.synchronized ? tr('GPS times differ · alerts paused', 'GPS समय अलग हैं · चेतावनी रुकी है')
    : reading.lead == null || reading.follower == null ? tr('GPS speed unavailable · alerts paused', 'GPS गति उपलब्ध नहीं · चेतावनी रुकी है')
    : Math.max(reading.accuracy?.lead ?? 0, reading.accuracy?.follower ?? 0) > 20 ? tr('Low GPS accuracy · alerts paused', 'GPS सटीकता कम · चेतावनी रुकी है')
    : !reading.aligned ? tr('Direction uncertain · alerts paused', 'दिशा अनिश्चित · चेतावनी रुकी है')
    : reading.gap > ALERT_RADIUS_M ? tr('Outside alert range', 'चेतावनी सीमा से बाहर')
    : tr('In range · monitoring speed', 'सीमा में · गति की निगरानी जारी')
  if (new URLSearchParams(location.search).has('connect') && !following) {
    return <main className="drive">
      <section className="panel">
        <h2>{tr('Connect both phones', 'दोनों फ़ोन जोड़ें')}</h2>
        <p>{tr('While parked, scan this code with the lead phone and tap Share GPS & create invite.',
          'गाड़ी खड़ी करके आगे वाले फ़ोन से यह कोड स्कैन करें और GPS साझा करें और लिंक बनाएँ दबाएँ।')}</p>
        <QRCodeSVG value={leadUrl} marginSize={4} size={248} />
        <a href={leadUrl}>{tr('Open on lead phone', 'आगे वाले फ़ोन पर खोलें')}</a>
        <p>{tr('Use the following phone to scan the new code on the lead phone. If the phones are apart, share the invitation privately.',
          'पीछे वाले फ़ोन से आगे वाले फ़ोन पर बना नया कोड स्कैन करें। दूर होने पर निजी लिंक भेजें।')}</p>
      </section>
    </main>
  }
  return <main className="drive">
    <section className="panel">
      <small>{tr('PRIVATE COURSE  /  PASSENGER DISPLAY', 'नियंत्रित परीक्षण क्षेत्र  /  यात्री स्क्रीन')}</small>
      <h2>{following ? tr('Chaser', 'पीछे की गाड़ी') : tr('Leader', 'आगे की गाड़ी')}</h2>
      {!session && !invitation && <a href="?live&host">{tr('Open computer dashboard', 'कंप्यूटर डैशबोर्ड खोलें')}</a>}
      {ended ? <a href="?live">{tr('Session ended · Start again', 'सत्र समाप्त · फिर से शुरू करें')}</a> :
        !session ? <>
          <p>{tr('While parked, allow precise location. Both phones share GPS position, speed and heading with the server for up to 15 minutes. Keep both screens awake and this page visible.',
            'खड़ी गाड़ी में सटीक स्थान की अनुमति दें। दोनों फ़ोन 15 मिनट तक सर्वर के साथ स्थान, गति और दिशा साझा करेंगे। दोनों स्क्रीन खुली रखें।')}</p>
          <button className="primary" disabled={busy} onClick={start}>{following
            ? tr('Join, share GPS & enable alerts', 'जुड़ें और GPS व चेतावनी चालू करें')
            : invitation ? tr('Join & share GPS', 'जुड़ें और GPS साझा करें') : tr('Share GPS & create invite', 'GPS साझा करें और लिंक बनाएँ')}</button>
        </> : <>
          {paired && <div className="pair-presence">{reading?.phones.lead === 'online' && reading.phones.follower === 'online'
            ? tr('Both phones connected', 'दोनों फ़ोन जुड़े हैं') : tr('Waiting for phone updates', 'फ़ोन से माप की प्रतीक्षा')}</div>}
          {gpsError && <p role="alert">{gpsError === 'denied'
            ? tr('Allow location in Chrome site settings, then retry.', 'Chrome में स्थान की अनुमति देकर फिर प्रयास करें।')
            : tr('Enable precise location and check GPS reception.', 'सटीक स्थान चालू करें और GPS जाँचें।')}</p>}
          {invite && !paired && <>
            <p>{tr('Scan with the following phone or send the one-use link privately.', 'पीछे वाले फ़ोन से स्कैन करें या निजी लिंक भेजें।')}</p>
            <QRCodeSVG value={invite} size={224} marginSize={4} />
            {typeof navigator.share === 'function' && <button className="primary" onClick={async () => {
              try { await navigator.share({ title: 'SURAKACCHA', url: invite }) }
              catch { link.current?.select() }
            }}>{tr('Share with following phone', 'पीछे वाले फ़ोन पर भेजें')}</button>}
            <input ref={link} className="pair-link" readOnly value={invite} onFocus={e => e.target.select()} />
            <button onClick={async () => {
              try { await navigator.clipboard.writeText(invite); setCopied(true) } catch { link.current?.select() }
            }}>{copied ? tr('Copied', 'कॉपी हुआ') : tr('Copy invite', 'लिंक कॉपी करें')}</button>
          </>}
          <GpsRoad data={reading} language={language} />
          <div role={event ? 'alert' : 'status'} className={'drive-status ' + (event?.kind ?? '')}>{event
            ? event.kind === 'stop' ? tr('Possible stop ahead', 'आगे गाड़ी रुकने का संकेत') : tr('Leader slowing quickly', 'आगे की गति तेज़ी से घटी')
            : status}</div>
          <div className="speeds">{(['lead', 'follower'] as const).map(role => <div key={role} data-car={role}>
            {role === 'lead' ? tr('Leader', 'आगे') : tr('Chaser', 'पीछे')}
            <strong>{gpsSpeed(reading, role)} <small>km/h</small></strong>
            <span>{reading?.accuracy?.[role] == null ? tr('Waiting for GPS', 'GPS की प्रतीक्षा') : 'GPS ±' + Math.ceil(reading.accuracy[role]) + ' m'}</span>
          </div>)}</div>
          {following && <button onClick={signals.testSignals}>{signals.canVibrate ? tr('Test sound & vibration', 'ध्वनि और कंपन जाँचें') : tr('Test sound · vibration unavailable', 'ध्वनि जाँचें · कंपन उपलब्ध नहीं')}</button>}
          <button onClick={() => { setGpsError(''); setReading(undefined); setRetry(value => value + 1) }}>
            {tr('Retry GPS', 'GPS फिर जाँचें')}
          </button>
          <button onClick={end}>{tr('End session', 'सत्र समाप्त करें')}</button>
          {invitation && <ImpactPhone access={session} language={language} send={send} />}
        </>}
      {problem && <p role="alert">{problem === 'gps' ? tr('HTTPS and location access required', 'HTTPS और स्थान की अनुमति चाहिए')
        : problem === 'expired' ? tr('Request a new invite', 'नया लिंक लें') : tr('Connection lost · alerts unavailable', 'कनेक्शन टूटा · चेतावनी उपलब्ध नहीं')}</p>}
      <p>{tr('Experimental GPS estimates can lag or miss events. Use a passenger to observe. Drivers must rely on the road and their own judgement.',
        'GPS माप में देरी या गलती हो सकती है। यात्री स्क्रीन देखें। चालक सड़क पर ध्यान दें और अपने विवेक से चलें।')}</p>
    </section>
  </main>
}
