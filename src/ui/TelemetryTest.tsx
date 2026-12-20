import { useEffect, useRef, useState } from 'react'
import {
  captureSpeed, compareSpeedRecordings, findSpeedDecreases, MAX_CAPTURE_MS, MAX_IMPORT_BYTES,
  MAX_SAMPLES, readSpeedRecording, type SpeedRecording, type SpeedSample, type VehicleRole,
} from '../telemetry/speedStudy'
import type { Translate } from './language'

function kmh(mps: number) {
  return (mps * 3.6).toFixed(1)
}

export default function TelemetryTest({ t }: { t: Translate }) {
  const [role, setRole] = useState<VehicleRole>('lead')
  const [recording, setRecording] = useState(false)
  const [finished, setFinished] = useState<SpeedRecording | null>(null)
  const [notice, setNotice] = useState('')
  const [imports, setImports] = useState<Partial<Record<VehicleRole, SpeedRecording>>>({})
  const [importError, setImportError] = useState('')
  const gpsWatch = useRef<number | null>(null)
  const capTimer = useRef<number | null>(null)
  const samples = useRef<SpeedSample[]>([])

  function clearWatch() {
    if (gpsWatch.current !== null) navigator.geolocation.clearWatch(gpsWatch.current)
    if (capTimer.current !== null) window.clearTimeout(capTimer.current)
    gpsWatch.current = null
    capTimer.current = null
  }

  useEffect(() => () => clearWatch(), [])

  function finish(endedFor?: string) {
    clearWatch()
    const result: SpeedRecording = { version: 1, role, samples: samples.current }
    setFinished(result)
    setRecording(false)
    setNotice(endedFor ?? '')
    if (result.samples.length) setImports(current => ({ ...current, [role]: result }))
  }

  function start() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setNotice('Recording needs HTTPS and browser location permission.')
      return
    }
    samples.current = []
    setNotice('')
    setFinished(null)
    setRecording(true)
    gpsWatch.current = navigator.geolocation.watchPosition(position => {
      if (gpsWatch.current === null) return
      const sample = captureSpeed(position, Date.now())
      const previous = samples.current.at(-1)
      if (!previous || sample.atMs > previous.atMs) samples.current.push(sample)
      setNotice('')
      if (samples.current.length >= MAX_SAMPLES) finish('Recording reached its sample limit.')
    }, failure => {
      if (gpsWatch.current === null) return
      if (failure.code === failure.PERMISSION_DENIED) finish('Location permission was denied.')
      else setNotice('Waiting for a location fix.')
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 })
    capTimer.current = window.setTimeout(() => finish('Recording reached its time limit.'), MAX_CAPTURE_MS)
  }

  function save(data: SpeedRecording) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const download = document.createElement('a')
    download.href = url
    download.download = `surakaccha-${data.role}-speed.json`
    download.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function load(expected: VehicleRole, file?: File) {
    if (!file) return
    setImportError('')
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error()
      const data = readSpeedRecording(JSON.parse(await file.text()))
      if (data.role !== expected) {
        setImportError('Choose the recording for this vehicle role.')
        return
      }
      setImports(current => ({ ...current, [expected]: data }))
    } catch {
      setImportError('Choose a valid SURAKACCHA speed recording.')
    }
  }

  const lead = imports.lead
  const follower = imports.follower
  const comparisons = lead && follower ? compareSpeedRecordings(lead, follower) : null
  const usable = finished?.samples.filter(sample => sample.quality === 'usable').length ?? 0

  return <main className="telemetry-study">
    <section className="panel instrument">
      <h2>{t('Vehicle telemetry test')}</h2>
      <p>{t('Controlled-course recording only. Start and stop while parked. The recorder does not send driving alerts.')}</p>
      {!recording && <label className="field">{t('Vehicle role')}
        <select value={role} onChange={event => setRole(event.target.value === 'follower' ? 'follower' : 'lead')}>
          <option value="lead">{t('Lead vehicle')}</option><option value="follower">{t('Following vehicle')}</option>
        </select>
      </label>}
      <button className="primary" onClick={recording ? () => finish() : start}>
        {t(recording ? 'Stop recording' : 'Start recording')}
      </button>
      {recording && <p role="status">{t('Recording speed samples')}</p>}
      {notice && <p role="status">{t(notice)}</p>}
      {!recording && finished && <div className="study-summary">
        <div><strong>{finished.samples.length}</strong><span>{t('Samples collected')}</span></div>
        <div><strong>{usable}</strong><span>{t('Usable speed samples')}</span></div>
        <div><strong>{findSpeedDecreases(finished.samples).length}</strong><span>{t('Speed decreases for review')}</span></div>
        <button className="wide" disabled={!finished.samples.length} onClick={() => save(finished)}>{t('Download recording')}</button>
      </div>}
      {!recording && <p className="assumptions">{t('Exports contain timestamps, speed, and fix quality. Coordinates stay out of the recording. Files stay on this device until you move them.')}</p>}
    </section>
    {!recording && <section className="panel instrument">
      <h2>{t('Compare two recordings')}</h2>
      <p>{t('Import the files from the same test. Align both phones’ clocks before recording.')}</p>
      <div className="study-imports">
        {(['lead', 'follower'] as const).map(item => <label className="field" key={item}>
          {t(item === 'lead' ? 'Lead vehicle' : 'Following vehicle')}
          <input type="file" accept=".json,application/json" onChange={event => void load(item, event.target.files?.[0])} />
          {imports[item] && <span>{t('Samples collected')} · {imports[item].samples.length}</span>}
        </label>)}
      </div>
      {importError && <p className="red" role="alert">{t(importError)}</p>}
      {comparisons?.length === 0 && <p>{t('No sustained speed decreases met the review filters.')}</p>}
      {comparisons && comparisons.length > 0 && <div className="study-results">
        <table>
          <caption>{t('Lead speed decreases and the nearest follower readings')}</caption>
          <thead><tr><th scope="col">{t('UTC time')}</th><th scope="col">{t('Lead speed')}</th><th scope="col">{t('Follower speed')}</th></tr></thead>
          <tbody>{comparisons.map(row => <tr key={row.atMs}>
            <td>{new Date(row.atMs).toISOString().slice(11, 23)}</td>
            <td>{kmh(row.fromMps)} → {kmh(row.toMps)} km/h</td>
            <td>{row.followerMps === null ? t('No close reading') : `${kmh(row.followerMps)} km/h`}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <p className="assumptions">{t('Speed changes alone do not establish braking, following distance, or which lane a car is in.')}</p>
    </section>}
  </main>
}
