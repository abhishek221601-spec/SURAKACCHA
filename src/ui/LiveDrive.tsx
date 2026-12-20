import { useEffect, useRef, useState } from 'react'
import type { Language } from './language'
import { useWarningSignals } from './useWarningSignals'
import { QRCodeSVG } from 'qrcode.react'
import './live.css'

type Session = { id: string; key: string; invite?: string }
type Reading = {
  now: number; oldest?: number; joined: boolean; lead: number | null; follower: number | null
  gap: number | null; aligned?: boolean; event?: { time: number; kind: 'slow' | 'stop' }
}
const endpoint = import.meta.env.VITE_LIVE_URL || '/api/live'
const feedback = { sound: true, vibration: true, voice: false }

async function send<T>(body: object): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(4000), cache: 'no-store', keepalive: true,
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

export default function LiveDrive({ language }: { language: Language }) {
  const tr = (en: string, hi: string) => language === 'hi' ? hi : en
  const [invitation] = useState(() => location.hash.slice(1))
  const following = !!invitation
  const [session, setSession] = useState<Session>()
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState<Reading>()
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  const [gps, setGps] = useState(false)
  const [ended, setEnded] = useState(false)
  const link = useRef<HTMLInputElement>(null)
  const event = following && gps ? reading?.event : undefined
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
      const result = await send<Session>(following ? { action: 'join', id, key } : { action: 'create' })
      if (following) history.replaceState(null, '', location.pathname + '?live')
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
    const watch = navigator.geolocation.watchPosition(value => {
      position = value
    }, () => { position = undefined }, { enableHighAccuracy: true, maximumAge: 0, timeout: 6000 })

    async function sync() {
      const coords = position?.coords
      const valid = coords && coords.speed !== null && coords.accuracy <= 20 && position &&
        Date.now() - position.timestamp <= 3500 && !document.hidden
      setGps(!!valid)
      const fix = valid && coords ? {
        lat: coords.latitude, lon: coords.longitude, speed: coords.speed,
        heading: coords.heading, accuracy: coords.accuracy, time: position?.timestamp,
      } : null
      const sent = performance.now()
      try {
        const data = await send<Reading>({ action: 'sync', id, key, fix })
        if (!active) return
        const elapsed = performance.now() - sent
        const remaining = 3500 - elapsed - (data.now - (data.oldest ?? data.now))
        window.clearTimeout(stale)
        if (document.hidden || remaining <= 0) setReading(undefined)
        else {
          setReading(data)
          stale = window.setTimeout(() => setReading(undefined), remaining)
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
      setGps(false)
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
  }, [session])

  function end() {
    if (session) void send({ action: 'end', id: session.id, key: session.key }).catch(() => {})
    setSession(undefined)
    setReading(undefined)
    setEnded(true)
  }

  const speed = (value?: number | null) => value == null ? '—' : Math.round(value * 3.6)
  const status = !gps ? tr('Waiting for precise GPS and speed', 'सटीक GPS और गति की प्रतीक्षा है')
    : !reading?.joined ? tr('Waiting for second phone', 'दूसरे फ़ोन की प्रतीक्षा है')
    : reading.gap == null ? tr('Waiting for fresh readings from both phones', 'दोनों फ़ोन के नए माप की प्रतीक्षा है')
    : !reading.aligned ? tr('Direction uncertain · alerts paused', 'दिशा अनिश्चित · चेतावनी रुकी है')
    : tr('Both phones reporting', 'दोनों फ़ोन जुड़े हैं')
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
      <h2>{following ? tr('Following vehicle', 'पीछे की गाड़ी') : tr('Lead vehicle', 'आगे की गाड़ी')}</h2>
      {ended ? <a href="?live">{tr('Session ended · Start again', 'सत्र समाप्त · फिर से शुरू करें')}</a> :
        !session ? <>
          <p>{tr('While parked, allow precise location. Both phones share GPS position, speed and heading with the server for up to 15 minutes. Keep both screens awake and this page visible.',
            'खड़ी गाड़ी में सटीक स्थान की अनुमति दें। दोनों फ़ोन 15 मिनट तक सर्वर के साथ स्थान, गति और दिशा साझा करेंगे। दोनों स्क्रीन खुली रखें।')}</p>
          <button className="primary" disabled={busy} onClick={start}>{following
            ? tr('Join, share GPS & enable alerts', 'जुड़ें और GPS व चेतावनी चालू करें')
            : tr('Share GPS & create invite', 'GPS साझा करें और लिंक बनाएँ')}</button>
        </> : <>
          {invite && !reading?.joined && <>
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
          <div className="gap"><span>{tr('Estimated direct distance', 'अनुमानित सीधी दूरी')}</span>
            <strong>{reading?.gap == null ? '—' : Math.round(reading.gap)} <small>m</small></strong></div>
          <div className="speeds">{(['lead', 'follower'] as const).map(role => <div key={role}>
            {role === 'lead' ? tr('Lead', 'आगे') : tr('Following', 'पीछे')}
            <strong>{speed(reading?.[role])} <small>km/h</small></strong>
          </div>)}</div>
          <div role="status" className={'drive-status ' + (event?.kind ?? '')}>{event
            ? event.kind === 'stop' ? tr('Possible stop ahead', 'आगे गाड़ी रुकने का संकेत') : tr('Lead slowing quickly', 'आगे की गति तेज़ी से घटी')
            : status}</div>
          {following && <button onClick={signals.testSignals}>{tr('Test sound & vibration', 'ध्वनि और कंपन जाँचें')}</button>}
          <button onClick={end}>{tr('End session', 'सत्र समाप्त करें')}</button>
        </>}
      {problem && <p role="alert">{problem === 'gps' ? tr('HTTPS and location access required', 'HTTPS और स्थान की अनुमति चाहिए')
        : problem === 'expired' ? tr('Request a new invite', 'नया लिंक लें') : tr('Connection lost · alerts unavailable', 'कनेक्शन टूटा · चेतावनी उपलब्ध नहीं')}</p>}
      <p>{tr('Experimental GPS estimates can lag or miss events. Use a passenger to observe. Drivers must rely on the road and their own judgement.',
        'GPS माप में देरी या गलती हो सकती है। यात्री स्क्रीन देखें। चालक सड़क पर ध्यान दें और अपने विवेक से चलें।')}</p>
    </section>
  </main>
}
