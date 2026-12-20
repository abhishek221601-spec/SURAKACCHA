import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import type { Reading, send as request } from './LiveDrive'
import type { Language } from './language'
import { useWarningSignals } from './useWarningSignals'
import './station.css'
import { PairRoad } from './PairRoad'
import { gpsSpeed } from './gpsRoad'
import { ALERT_RADIUS_M, type pairMotion } from '../pair/types'
import { ImpactHost } from './Impact'
import { initialTraffic, speeds, type Traffic } from '../pair/traffic'
import { REQUIRED_DRIVERS } from '../pair/impact'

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

export function Station({ language, host, send, standalone = false }: { language: Language; host: boolean; send: typeof request; standalone?: boolean }) {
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
  const [latency, setLatency] = useState<number>()
  const [focus, setFocus] = useState(false)
  const [motion, setMotion] = useState<ReturnType<typeof pairMotion>>()
  const [replaceError, setReplaceError] = useState(false)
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
          const trip = performance.now() - sent
          setLatency(Math.round(trip))
          const age = state.now - (state.oldest ?? state.now) + trip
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

  async function replacePhone(role: typeof roles[number]) {
    if (!access) return
    setBusy(true)
    setReplaceError(false)
    try {
      const result = await send<{ invite: string }>({ action: 'reinvite', id: access.id, key: access.key, seat: role })
      setAccess({ ...access, [role === 'lead' ? 'leadInvite' : 'invite']: result.invite })
      setCopied('')
    } catch { setReplaceError(true) }
    finally { setBusy(false) }
  }

  async function control(action: 'reset' | 'stop' | 'end' | 'guide' | 'traffic', traffic?: Traffic) {
    if (!access) return
    setBusy(true)
    try {
      const state = await send<Reading>({ action, id: access.id, key: access.key, traffic })
      revision.current++
      if (action === 'end') {
        setAccess(undefined)
        setEnded(true)
      } else {
        if (action === 'guide') setFocus(true)
        if (action === 'reset' && data?.guided) setFocus(false)
        setData({ ...state, impact: action === 'stop' || action === 'traffic' ? data?.impact : undefined })
      }
    } catch { setProblem('network') }
    finally { setBusy(false) }
  }

  const names = { lead: tr('Leader', 'आगे की गाड़ी'), follower: tr('Chaser', 'पीछे की गाड़ी') }
  const labels = { waiting: tr('Waiting to join', 'जुड़ने की प्रतीक्षा'), online: tr('Connected', 'जुड़ा है'), offline: tr('Offline', 'ऑफ़लाइन') }
  const seconds = Math.ceil((data?.remainingMs ?? 0) / 1000)
  const online = roles.filter(role => data?.phones[role] === 'online').length
  const frame = demo && data?.event && motion?.lead === 0 ? motion : undefined
  const guide = host && demo && data?.guided
  const ready = !!data?.impact?.preview
  const count = data?.impact?.count ?? 0
  const step = ready ? 3 : count ? 2 : data?.event ? 1 : 0
  const shortSession = (data?.remainingMs ?? 0) < 22000
  const traffic = data?.traffic ?? initialTraffic
  const change = (patch: Partial<Traffic>) => void control('traffic', { ...traffic, ...patch })
  return <main className="station" data-focus={focus || undefined}>
    {(access || ended || !host) && <header>
      <div><h2>{host ? demo ? tr('Sudden stop demo', 'अचानक रुकने का सिमुलेशन') : tr('Live GPS', 'लाइव GPS') : names[seat]}</h2>
        {access && <p>{demo ? tr('Simulated traffic · GPS off', 'सिमुलेशन · GPS बंद') : tr('Private course · estimated GPS distance', 'निजी क्षेत्र · अनुमानित GPS दूरी')}</p>}
      </div>
      {host && access && <button className="focus-toggle" aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? tr('Show controls', 'नियंत्रण दिखाएँ') : tr('Focus view', 'बड़ा दृश्य')}</button>}
      {host && access && <button disabled={busy} onClick={() => void control('end')}>{tr('End session', 'सत्र समाप्त करें')}</button>}
    </header>}
    {access && host && !standalone && <div className="session-strip">
      <span><i data-ok={!!data && !problem} />{data && !problem ? tr('Server online', 'सर्वर जुड़ा है') : tr('Connecting…', 'जुड़ रहे हैं…')}</span>
      <span>{tr('Round trip', 'सर्वर समय')} <b>{data && latency != null ? latency + ' ms' : '—'}</b></span>
      <span>{tr('Phones', 'फ़ोन')} <b>{data ? online : '—'} / 2</b></span>
      <span>{tr('Time left', 'शेष समय')} <b>{data?.remainingMs == null ? '—' : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')}</b></span>
    </div>}
    {replaceError && <p role="alert">{tr('Could not replace phone. Check whether it reconnected.', 'फ़ोन नहीं बदला। कनेक्शन जाँचें।')}</p>}
    {access && demo && host && !guide && <fieldset className="traffic-setup" disabled={busy || !data}>
      <legend>{tr('Simulated traffic', 'सिमुलेटेड यातायात')}</legend>
      <label>{tr('Vehicles', 'वाहन')}
        <select value={traffic.count} onChange={e => change({ count: Number(e.target.value) })}>
          {Array.from({ length: 9 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>{tr('Traffic flow', 'यातायात दिशा')}
        <select value={traffic.flow} disabled={traffic.count === 2} onChange={e => change({ flow: e.target.value === 'mixed' ? 'mixed' : 'parallel' })}>
          <option value="mixed">{tr('Two-way', 'दोनों दिशाएँ')}</option>
          <option value="parallel">{tr('One-way', 'एक दिशा')}</option>
        </select>
      </label>
      <label>{tr('Extra cars', 'अन्य वाहन')}
        <select value={traffic.speed} disabled={traffic.count === 2} onChange={e => change({ speed: Number(e.target.value) })}>
          {speeds.map(speed => <option key={speed} value={speed}>{speed} km/h</option>)}
        </select>
      </label>
      <small>{tr('Includes Leader and Chaser. Extra cars are simulated on all screens.', 'आगे और पीछे की गाड़ी शामिल हैं। अन्य वाहन सभी स्क्रीन पर सिमुलेटेड हैं।')}</small>
    </fieldset>}
    {access && host && demo && <section className="showcase">
      <div>
        <strong role="status">{guide ? [
          tr('Both vehicles are cruising', 'दोनों गाड़ियाँ चल रही हैं'),
          tr('Leader stopped · Chaser alerted', 'आगे की गाड़ी रुकी · पीछे चेतावनी मिली'),
          tr('Simulated road impacts', 'सड़क के झटकों का सिमुलेशन') + ' · ' + count + '/' + REQUIRED_DRIVERS,
          tr('Report ready · No email sent', 'रिपोर्ट तैयार · ईमेल नहीं भेजा गया'),
        ][step] : tr('Guided demo · 20 seconds', 'निर्देशित डेमो · 20 सेकंड')}</strong>
        {guide ? <div className="steps" aria-hidden="true">{[0,1,2,3].map(i => <span key={i} data-done={i <= step} />)}</div>
          : <p>{shortSession && data ? tr('Start a new session to play.', 'नया सत्र शुरू करें।') :
            tr('Resets traffic and reports, then runs the stop and five simulated confirmations.', 'ट्रैफ़िक और रिपोर्ट रीसेट करके अचानक रोक और पाँच पुष्टियाँ दिखाता है।')}</p>}
      </div>
      {guide && !ready
        ? <button disabled={busy} onClick={() => void control('reset')}>{tr('Exit demo', 'डेमो से बाहर')}</button>
        : <button className="primary" disabled={busy || shortSession} onClick={() => void control('guide')}>
          {guide ? tr('Replay', 'दोहराएँ') : tr('Play demo', 'डेमो चलाएँ')}</button>}
    </section>}
    {guide && ready && <details className="showcase-report" open>
      <summary>{tr('Simulated email preview', 'सिमुलेटेड ईमेल पूर्वावलोकन')}</summary>
      <pre>{data?.impact?.preview}</pre>
    </details>}
    {problem && <p role="alert">{problem === 'expired' ? tr('Invite expired or already used', 'लिंक समाप्त या इस्तेमाल हुआ') : tr('Server unavailable · retrying requires a connection', 'सर्वर उपलब्ध नहीं है')}</p>}
    {ended ? <p>{tr('Session ended', 'सत्र समाप्त हुआ')} {host && <a href="?live&host">{tr('Start again', 'फिर शुरू करें')}</a>}</p>
      : !access ? <div className="station-choice panel">
        <div className="station-preview">
          <PairRoad language={language} elapsedMs={null} />
          <span>{tr('Simulation preview', 'सिमुलेशन का पूर्वावलोकन')}</span>
        </div>
        <div className="station-actions">
        {host ? <>
          <div className="eyebrow">{tr('Computer dashboard', 'कंप्यूटर डैशबोर्ड')}</div>
          <h2>{tr('See the stop ahead.', 'आगे रुकने का संकेत देखें।')}</h2>
          <p>{standalone ? tr('Choose Start simulation, then Play demo to see the stop warning and road-impact report. Everything runs in this tab.', 'सिमुलेशन शुरू करें और डेमो चलाएँ। सभी वाहन इसी टैब में चलते हैं।') : tr('Stop the Leader and watch the Chaser react. Pair two phones to experience the warning.', 'आगे की गाड़ी रोकें और पीछे की गाड़ी की प्रतिक्रिया देखें। चेतावनी के लिए दो फ़ोन जोड़ें।')}</p>
          <button className="launch-demo" disabled={busy} onClick={() => void connect(true)}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4v16l13-8Z" fill="currentColor"/></svg>
            <div>{tr('Start simulation', 'सिमुलेशन शुरू करें')}<small>{tr('Try it now · No phones required', 'फ़ोन के बिना आज़माएँ')}</small></div>
          </button>
          {standalone ? <a href={location.pathname}>{tr('Explore the highway simulator', 'हाईवे सिमुलेटर खोलें')}</a> : <button className="launch-gps" disabled={busy} onClick={() => void connect(false)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 0v4m0 16v4M0 12h4m16 0h4"/></svg>
            <div>{tr('Connect phone GPS', 'फ़ोन GPS जोड़ें')}<small>{tr('Two phones · Private course only', 'दो फ़ोन · केवल निजी क्षेत्र')}</small></div>
          </button>}
        </> : <>
          <p>{tr('Parked demo · Follow the computer simulation. GPS stays off.', 'खड़ी गाड़ी का डेमो · कंप्यूटर सिमुलेशन देखें। GPS बंद रहेगा।')}</p>
          <button className="primary" disabled={busy || !token} onClick={() => void connect(true)}>{tr('Join simulation', 'सिमुलेशन से जुड़ें')}</button>
        </>}
        </div>
      </div> : <>
        <div className="station-layout">
          {demo ? <div className="road-strip pair-preview" data-warning={data?.event?.kind}>
            <PairRoad language={language} traffic={data?.traffic} trafficMs={data?.trafficMs} active={!!data} onMotion={setMotion} elapsedMs={data?.event ? data.now - data.event.time : null} />
            <div className="road-range">{tr('Alert range', 'चेतावनी')} · {ALERT_RADIUS_M} m</div>
            <div className="pair-gap">{data?.gap == null ? '—' : Math.round(frame?.gap ?? data.gap)} m</div>
          </div> : <GpsRoad data={data} language={language} />}
          {roles.map(role => {
            const status = standalone ? undefined : data?.phones[role]
            const invite = role === 'lead' ? access.leadInvite : access.invite
            const url = location.origin + location.pathname + '?live&seat=' + role + (demo ? '&demo' : '') + '#' + access.id + '.' + invite
            return <section key={role} className="panel station-card" data-car={role}>
              <h3>{names[role]}</h3>
              {!standalone && <span className={status}>{status ? labels[status] : '…'}</span>}
              {(demo || status === 'online') && <strong className="station-speed">{frame ? Math.round(frame[role] * 3.6) : gpsSpeed(data, role)} <small>km/h</small></strong>}
              {host && !focus && status === 'offline' && <button disabled={busy} onClick={() => void replacePhone(role)}>{tr('Replace offline phone', 'ऑफ़लाइन फ़ोन बदलें')}</button>}
              {host && !focus && status === 'waiting' && invite && <>
                <QRCodeSVG value={url} title={names[role]} marginSize={4} size={194} />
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
          {host && demo && !guide && <>
            <button className="brake" disabled={busy || !data || !!data.event} onClick={() => void control('stop')}>{tr('Simulate sudden stop', 'अचानक रोकें')}</button>
            <button disabled={busy} onClick={() => void control('reset')}>{tr('Reset traffic', 'यातायात रीसेट करें')}</button>
          </>}
          {guide && ready && <button disabled={busy} onClick={() => void control('reset')}>{tr('Return to manual controls', 'मैनुअल नियंत्रण पर लौटें')}</button>}
          {feedbackOn && <button onClick={signals.testSignals}>{signals.canVibrate ? tr('Test sound & vibration', 'ध्वनि और कंपन जाँचें') : tr('Test sound · vibration unavailable', 'ध्वनि जाँचें · कंपन उपलब्ध नहीं')}</button>}
        </footer>
        {host && !focus && !guide && <ImpactHost access={access} language={language} send={send} demo={demo} report={data?.impact} />}
      </>}
  </main>
}
