import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { motionBurst, REQUIRED_DRIVERS, type ImpactStatus } from '../pair/impact'
import type { send as request } from './LiveDrive'
import type { Language } from './language'

type Access = { id: string; key: string; witnesses?: string[] }
type Props = { access: Access; language: Language; send: typeof request }
type Detection = { detected: number; fix: { lat: number; lon: number; speed: number; time: number; accuracy: number; heading: null } }

export function ImpactPhone({ access, language, send }: Props) {
  const tr = (en: string, hi: string) => language === 'hi' ? hi : en
  const [listening, setListening] = useState(false)
  const [candidate, setCandidate] = useState<Detection>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function enable() {
    try {
      if (!window.DeviceMotionEvent || !navigator.geolocation) throw new Error()
      const motion = DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }
      if (motion.requestPermission && await motion.requestPermission() !== 'granted') throw new Error()
      setMessage('')
      setListening(true)
    } catch { setMessage('unsupported') }
  }

  useEffect(() => {
    if (!listening) return
    let position: GeolocationPosition | undefined
    let captured = false
    const burst = motionBurst()
    const timeout = window.setTimeout(() => setMessage('unsupported'), 6000)
    const watch = navigator.geolocation.watchPosition(value => {
      position = value
      setMessage('')
    }, () => { position = undefined; setMessage('gps') },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 })
    function detect(event: DeviceMotionEvent) {
      if (captured || document.hidden || event.acceleration?.x == null) return
      window.clearTimeout(timeout)
      if (!burst(event)) return
      const detected = Date.now()
      const coords = position?.coords
      if (!position || !coords || coords.speed == null || coords.speed < 2 || coords.accuracy > 20 ||
          Math.abs(detected - position.timestamp) > 3500) {
        setMessage('gps')
        return
      }
      captured = true
      setCandidate({ detected, fix: {
        lat: coords.latitude, lon: coords.longitude, heading: null, speed: coords.speed,
        accuracy: coords.accuracy, time: position.timestamp,
      } })
      setMessage('')
      setListening(false)
    }
    window.addEventListener('devicemotion', detect)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('devicemotion', detect)
      navigator.geolocation.clearWatch(watch)
    }
  }, [listening])

  async function confirm() {
    if (!candidate) return
    setBusy(true)
    try {
      const device = localStorage.getItem('road-voter') || crypto.randomUUID()
      localStorage.setItem('road-voter', device)
      const result = await send<{ error?: string; count: number }>({
        action: 'impact', id: access.id, key: access.key, device, ...candidate,
      })
      setMessage(result.error ?? 'confirmed')
      setCandidate(undefined)
    } catch (error) {
      setMessage(error instanceof Error && ['400', '403'].includes(error.message) ? 'expired' : 'network')
    } finally { setBusy(false) }
  }

  const messages: Record<string, string> = {
    unsupported: tr('Motion data unavailable. Check sensor permissions.', 'मोशन सेंसर की अनुमति जाँचें।'),
    gps: tr('Requires fresh, precise GPS while moving.', 'चलते समय सटीक GPS चाहिए।'),
    confirmed: tr('Confirmation recorded for preview.', 'पुष्टि दर्ज हुई।'),
    duplicate: tr('This phone or invitation already counted.', 'इस फ़ोन या लिंक की पुष्टि दर्ज है।'),
    outside: tr('Outside the first impact’s 200 m radius.', 'पहले झटके से 200 मीटर से बाहर।'),
    expired: tr('Reading or session expired.', 'माप या सत्र समाप्त हुआ।'),
    network: tr('Could not confirm. Check connection and browser storage.', 'कनेक्शन और स्टोरेज जाँचें।'),
  }
  return <section className="impact panel">
    <h3>{tr('Road impact detection', 'सड़क पर झटके की पहचान')}</h3>
    <p>{tr('Uses motion and GPS. Confirm while parked within five minutes to share the impact location and time with the computer. Email preview only.',
      'मोशन और GPS का उपयोग होगा। पाँच मिनट में गाड़ी खड़ी करके पुष्टि करने पर स्थान और समय कंप्यूटर को मिलेंगे। केवल ईमेल पूर्वावलोकन।')}</p>
    {candidate ? <>
      <strong>{tr('Strong jolt detected', 'तेज़ झटका मिला')}</strong>
      <button className="primary" disabled={busy} onClick={confirm}>{tr('Confirm road impact', 'सड़क के झटके की पुष्टि करें')}</button>
      <button disabled={busy} onClick={() => { setCandidate(undefined); setMessage('') }}>{tr('Discard', 'हटाएँ')}</button>
    </> : <button aria-pressed={listening} onClick={() => listening ? setListening(false) : void enable()}>
      {listening ? tr('Stop monitoring', 'निगरानी रोकें') : tr('Enable motion sensor', 'मोशन सेंसर चालू करें')}
    </button>}
    {message && <p role="status">{messages[message]}</p>}
  </section>
}

export function ImpactHost({ access, language, send, demo, report }: Props & { demo: boolean; report?: ImpactStatus }) {
  const tr = (en: string, hi: string) => language === 'hi' ? hi : en
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function simulate() {
    setBusy(true)
    setError(false)
    try { await send({ action: 'demoImpact', id: access.id, key: access.key }) }
    catch { setError(true) }
    finally { setBusy(false) }
  }
  return <section className="impact panel">
    <h3>{tr('Road impact report', 'सड़क पर झटके की रिपोर्ट')} · {report?.count ?? 0}/{REQUIRED_DRIVERS}</h3>
    <progress value={report?.count ?? 0} max={REQUIRED_DRIVERS} />
    <p>{tr('Email preview only · Five confirmations within 200 m and five minutes.', 'केवल ईमेल पूर्वावलोकन · 200 मीटर और पाँच मिनट में पाँच पुष्टियाँ।')}</p>
    {report?.preview ? <pre>{report.preview}</pre> : demo ?
      <button disabled={busy} onClick={simulate}>{tr('Simulate one driver confirmation', 'एक चालक की पुष्टि का सिमुलेशन')}</button> :
      <details>
        <summary>{tr('Invite three more drivers', 'तीन और चालकों को जोड़ें')}</summary>
        <div className="witnesses">{access.witnesses?.map((key, index) => {
          const url = location.origin + location.pathname + '?live&impact#' + access.id + '.' + key
          return <div key={key}>
            <QRCodeSVG value={url} size={172} marginSize={4} />
            <button onClick={() => navigator.clipboard.writeText(url).catch(() => window.prompt('Copy link', url))}>
              {tr('Copy link for driver', 'चालक लिंक कॉपी करें')} {index + 3}
            </button>
          </div>
        })}</div>
      </details>}
    {error && <p role="alert">{tr('Could not record confirmation', 'पुष्टि दर्ज नहीं हुई')}</p>}
  </section>
}
