import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import type { Reading, send as request } from './LiveDrive'
import type { Language } from './language'
import { useWarningSignals } from './useWarningSignals'
import './station.css'
import { PairRoad } from './PairRoad'
import { gpsSpeed } from './gpsRoad'
import { ALERT_RADIUS_M } from '../pair/types'
import { ImpactHost } from './Impact'

type Access = { id: string; key: string; leadInvite?: string; invite?: string; witnesses?: string[] }
const roles = ['lead', 'follower'] as const
const feedback = { sound: true, vibration: true, voice: false }

export function GpsRoad({ data, language }: { data?: Reading; language: Language }) {
  const hi = language === 'hi'
  return <div className="road-strip pair-preview" data-warning={data?.event?.kind}>
    <PairRoad gps={data} language={language} />
    <div className="road-range">{hi ? 'चेतावनी' : 'Alert range'} · {ALERT_RADIUS_M} m</div>
    <div className="pair-gap gps-gap">
      <span>{data?.gap == null ? (hi ? 'GPS की प्रतीक्षा' : 'Awaiting GPS') : (hi ? 'सीधी दूरी' : 'GPS gap')}</span>
      <b>{data?.gap == null ? '—' : Math.round(data.gap)} m</b>
      {!!data?.age && <span>{data.age} s {hi ? 'पुराना' : 'old'}</span>}
    </div>
  </div>
}

export function Station({ language, host, send }: { language: Language; host: boolean; send: typeof request }) {
  const tr = (en: string, hi: string) => language === 'hi' ? hi : en
  const [token] = useState(() => location.hash.slice(1))
  const seat = new URLSearchParams(location.search).get('seat') === 'lead' ? 'lead' : 'follower'
  const [access, setAccess] = useState<Access>()
  const [demo, setDemo] = useState(!host)
  const [data, setData] = useState<Reading>()
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState('')
  const [ended, setEnded] = useState(false)
  const revision = useRef(0)
  const feedbackOn = !host && seat === 'follower'
  const signals = useWarningSignals(feedbackOn && data?.event ? [{
    vehicleId: 'demo', distanceM: data.gap ?? 0, timeToHazardS: 0, level: 'red',
  }] : [], !!access, feedback, language)

  async function connect(simulated: boolean) {
    if (feedbackOn) void signals.unlockSound()?.catch(() => {})
    setBusy(true)
    setProblem('')
    const [id, key] = token.split('.')
    try {
      const result = await send<Access>(host ? { action: 'host', demo: simulated }
        : { action: 'join', id, key, demo: true, seat })
      setDemo(simulated)
      setAccess(result)
      if (!host) history.replaceState(null, '', location.pathname + location.search)
    } catch (error) {
      setProblem(error instanceof Error && error.message === '403' ? 'expired' : 'network')
    } finally { setBusy(false) }
  }

  useEffect(() => {
    if (!access) return
    let active = true
    let timer = 0
    let expiry = 0
    async function refresh() {
      const version = revision.current
      const sent = performance.now()
      try {
        const state = await send<Reading>({ action: host ? 'observe' : 'sync', id: access!.id, key: access!.key })
        if (!active) return
        if (version === revision.current) {
          const age = state.now - (state.oldest ?? state.now) + performance.now() - sent
          if (age >= 3500) {
            state.event = undefined
            state.age = Math.ceil(age / 1000)
          }
          setData(state)
          setProblem('')
          window.clearTimeout(expiry)
          expiry = window.setTimeout(() => setData(undefined), age >= 3500 ? 3500 : 3500 - age)
        }
      } catch (error) {
        if (!active) return
        setData(undefined)
        if (error instanceof Error && error.message === '403') {
          setAccess(undefined)
          setEnded(true)
          return
        }
        setProblem('network')
      }
      timer = window.setTimeout(refresh, Math.max(300, 1000 - (performance.now() - sent)))
    }
    void refresh()
    return () => {
      active = false
      window.clearTimeout(timer)
      window.clearTimeout(expiry)
    }
  }, [access, host, send])

  async function control(action: 'reset' | 'stop' | 'end') {
    if (!access) return
    setBusy(true)
    try {
      const state = await send<Reading>({ action, id: access.id, key: access.key })
      revision.current++
      if (action === 'end') {
        setAccess(undefined)
        setEnded(true)
      } else setData(state)
    } catch { setProblem('network') }
    finally { setBusy(false) }
  }

  const names = { lead: tr('Leader', 'आगे की गाड़ी'), follower: tr('Chaser', 'पीछे की गाड़ी') }
  const labels = { waiting: tr('Waiting to join', 'जुड़ने की प्रतीक्षा'), online: tr('Connected', 'जुड़ा है'), offline: tr('Offline', 'ऑफ़लाइन') }
  return <main className="station">
    <header>
      <div><h2>{host ? tr('Computer dashboard', 'कंप्यूटर डैशबोर्ड') : names[seat]}</h2>
        {access && <p>{demo ? tr('Simulation · synthetic readings', 'सिमुलेशन · काल्पनिक माप') : tr('Private course · estimated GPS distance', 'निजी क्षेत्र · अनुमानित GPS दूरी')}</p>}
      </div>
      {host && access && <button disabled={busy} onClick={() => void control('end')}>{tr('End session', 'सत्र समाप्त करें')}</button>}
    </header>
    {problem && <p role="alert">{problem === 'expired' ? tr('Invite expired or already used', 'लिंक समाप्त या इस्तेमाल हुआ') : tr('Server unavailable · retrying requires a connection', 'सर्वर उपलब्ध नहीं है')}</p>}
    {ended ? <p>{tr('Session ended', 'सत्र समाप्त हुआ')} {host && <a href="?live&host">{tr('Start again', 'फिर शुरू करें')}</a>}</p>
      : !access ? <div className="station-choice panel">
        <div className="station-preview">
          <PairRoad language={language} elapsedMs={null} />
          <span>{tr('Simulation preview', 'सिमुलेशन का पूर्वावलोकन')}</span>
        </div>
        <div className="station-actions">
        {host ? <>
          <p>{tr('Choose a session. Each phone gets its own QR code and private link.', 'सत्र चुनें। दोनों फ़ोन को अलग QR कोड और निजी लिंक मिलेंगे।')}</p>
          <button className="primary" disabled={busy} onClick={() => void connect(true)}>{tr('Start simulation', 'सिमुलेशन शुरू करें')}</button>
          <button disabled={busy} onClick={() => void connect(false)}>{tr('Connect phone GPS', 'फ़ोन GPS जोड़ें')}</button>
        </> : <>
          <p>{tr('Parked demo · Follow the computer simulation. GPS stays off.', 'खड़ी गाड़ी का डेमो · कंप्यूटर सिमुलेशन देखें। GPS बंद रहेगा।')}</p>
          <button className="primary" disabled={busy || !token} onClick={() => void connect(true)}>{tr('Join simulation', 'सिमुलेशन से जुड़ें')}</button>
        </>}
        </div>
      </div> : <>
        <div className="station-layout">
          {demo ? <div className="road-strip pair-preview" data-warning={data?.event?.kind}>
            <PairRoad language={language} active={!!data} elapsedMs={data?.event ? data.now - data.event.time : null} />
            <div className="road-range">{tr('Alert range', 'चेतावनी')} · {ALERT_RADIUS_M} m</div>
            <div className="pair-gap">{data?.gap == null ? '—' : Math.round(data.gap)} m</div>
          </div> : <GpsRoad data={data} language={language} />}
          {roles.map(role => {
            const status = data?.phones[role]
            const invite = role === 'lead' ? access.leadInvite : access.invite
            const url = location.origin + location.pathname + '?live&seat=' + role + (demo ? '&demo' : '') + '#' + access.id + '.' + invite
            return <section key={role} className="panel station-card" data-car={role}>
              <h3>{names[role]}</h3>
              <span className={status}>{status ? labels[status] : '…'}</span>
              {(demo || status === 'online') && <strong className="station-speed">{gpsSpeed(data, role)} <small>km/h</small></strong>}
              {host && status === 'waiting' && invite && <>
                <QRCodeSVG value={url} marginSize={4} size={218} />
                <button onClick={async () => {
                  try { await navigator.clipboard.writeText(url); setCopied(role) }
                  catch { window.prompt(tr('Copy invitation', 'लिंक कॉपी करें'), url) }
                }}>{copied === role ? tr('Copied', 'कॉपी हुआ') : tr('Copy phone link', 'फ़ोन लिंक कॉपी करें')}</button>
              </>}
              {!demo && status === 'online' && <p>{data?.accuracy[role] == null ? tr('Waiting for GPS', 'GPS की प्रतीक्षा') : 'GPS ±' + Math.ceil(data.accuracy[role]!) + ' m'}</p>}
            </section>
          })}
        </div>
        <div role="status" className={'drive-status ' + (data?.event?.kind ?? '')}>
          {!data ? tr('Connecting…', 'जुड़ रहे हैं…') : data.event ? demo ? tr('Simulated stop ahead', 'आगे रुकने का सिमुलेशन') :
            data.event.kind === 'stop' ? tr('Possible stop ahead', 'आगे रुकने का संकेत') : tr('Lead slowing quickly', 'आगे गति तेज़ी से घटी')
            : data.age ? tr('Older GPS readings · alerts paused', 'पुराने GPS माप · चेतावनी रुकी है')
            : !demo && data.gap == null ? tr('Waiting for GPS from both phones', 'दोनों फ़ोन के GPS की प्रतीक्षा')
            : !demo && !data.synchronized ? tr('GPS times differ · motion paused', 'GPS समय अलग हैं · दृश्य रुका है')
            : !demo && !data.aligned ? tr('Waiting for aligned GPS readings', 'समान दिशा के GPS माप की प्रतीक्षा')
            : tr('Shared road view · illustrative spacing', 'साझा सड़क दृश्य · सांकेतिक दूरी')}
        </div>
        <footer>
          {host && demo && <>
            <button className="brake" disabled={busy || !data || !!data.event} onClick={() => void control('stop')}>{tr('Simulate sudden stop', 'अचानक रोकें')}</button>
            <button disabled={busy} onClick={() => void control('reset')}>{tr('Reset traffic', 'यातायात रीसेट करें')}</button>
          </>}
          {feedbackOn && <button onClick={signals.testSignals}>{signals.canVibrate ? tr('Test sound & vibration', 'ध्वनि और कंपन जाँचें') : tr('Test sound · vibration unavailable', 'ध्वनि जाँचें · कंपन उपलब्ध नहीं')}</button>}
        </footer>
        {host && <ImpactHost access={access} language={language} send={send} demo={demo} report={data?.impact} />}
      </>}
  </main>
}
