import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ADVISOR, ALERT_THRESHOLDS_S } from '../core/config'
import { safeSpeedKmh } from '../core/safeSpeed'
import type { Direction } from '../core/types'
import { SCENARIOS, type Scenario } from '../sim/scenarios'
import { createSimulation, makeVehicle, nearestAlerts, ROAD_M, STEP_MS, type Action, type Simulation } from '../sim/simulator'
import { SimulationSession } from '../store/session'
import { InMemoryStore } from '../store/store'
import { RoadCanvas } from './RoadCanvas'
import { useCloudAlerts } from './useCloudAlerts'
import { useWarningSignals, type SignalSettings } from './useWarningSignals'
import { translate, type Language } from './language'
import { CAR_COLORS, DEFAULT_LAYOUT, type CarColor, type RoadLayout } from './roadLayout'
import { RoadSettings } from './RoadSettings'
import { mapWindow } from './routeMap'
import { DemoPanel } from './DemoPanel'
import { collectDemoEvents, type DemoEvent } from './demoEvents'
import { nextTab } from './keyboardNavigation'
import './style.css'

const StreetMap = lazy(() => import('./StreetMap'))
const PairDemo = lazy(() => import('./PairDemo'))
const TelemetryTest = lazy(() => import('./TelemetryTest'))
const LiveDrive = lazy(() => import('./LiveDrive'))
const colorNames = ['Mint', 'Blue', 'Violet', 'Gold', 'Pink', 'Silver']
const panelNames = ['Demo', 'Controls', 'Traffic', 'Setup'] as const
type Panel = typeof panelNames[number]
type Camera = 'driver' | 'chase' | 'follow' | 'route' | 'street'
type ViewSettings = { camera: Camera; panel: Panel; viewRange: number; tilt: number }
type ReturnFocus = 'scenario' | 'play' | null

const views = [
  ['driver', 'Driver'], ['chase', 'Chase'], ['follow', 'Follow'], ['route', 'Route'], ['street', 'Map'],
] as const

function measureAlerts(state: Simulation) {
  const start = performance.now()
  const alerts = nearestAlerts(state)
  return { alerts, duration: performance.now() - start }
}

function App() {
  const [scenario, setScenario] = useState(SCENARIOS[0])
  const [run, setRun] = useState(0)
  const [visibility, setVisibility] = useState(120)
  const [signals, setSignals] = useState<SignalSettings>({ sound: true, vibration: false, voice: true })
  const [fullscreen, setFullscreen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [language, setLanguage] = useState<Language>(() => {
    try { return localStorage.getItem('rukaa-language') === 'hi' ? 'hi' : 'en' } catch { return 'en' }
  })
  const [layout, setLayout] = useState<RoadLayout>(DEFAULT_LAYOUT)
  const [view, setView] = useState<ViewSettings>({ camera: 'driver', panel: 'Demo', viewRange: 550, tilt: 6 })
  const [returnFocus, setReturnFocus] = useState<ReturnFocus>(null)
  const pages = import.meta.env.MODE === 'pages'
  const pair = pages ? null : new URLSearchParams(window.location.search).get('pair')
  const telemetry = new URLSearchParams(window.location.search).has('telemetry')
  const live = new URLSearchParams(window.location.search).has('live')
  const t = useMemo(() => translate(language), [language])
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.lang = language
    try { localStorage.setItem('rukaa-language', language) } catch { /* Storage can be unavailable. */ }
  }, [language])

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === root.current)
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false) }
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      window.removeEventListener('keydown', escape)
    }
  }, [])

  async function toggleFullscreen() {
    if (fullscreen) {
      await document.exitFullscreen()
    } else if (expanded) {
      setExpanded(false)
    } else {
      try {
        if (!document.fullscreenEnabled || !root.current?.requestFullscreen) throw new Error()
        await root.current.requestFullscreen()
      } catch {
        setExpanded(true)
      }
    }
  }

  return <div ref={root} data-live={live || undefined} className={expanded ? 'shell expanded' : 'shell'}>
    <header className="masthead">
      <h1 className="brand"><span className="sign" aria-hidden="true"><span /></span> <span>SURAKACCHA</span></h1>
      <span className="mode"><i /> {live ? (language === 'hi' ? 'वाहन लिंक' : 'Vehicle link') : t(telemetry ? 'Speed study' : 'Simulation')}</span>
      {pages ? <a className="pair-entry" href={live ? window.location.pathname : '?live&host'}>
        {live ? t('Simulator') : language === 'hi' ? 'डेमो' : 'Guided demo'}
      </a> : <>
      {!live && <a className="pair-entry" href="?live">{language === 'hi' ? 'लाइव ड्राइव' : 'Live drive'}</a>}
      <a className="pair-entry" href={pair === null && !telemetry && !live ? '?pair' : window.location.pathname}>
        {t(pair === null && !telemetry && !live ? 'Pair devices' : 'Simulator')}
      </a></>}
      <select className="language-select" aria-label={t('Language')} value={language}
        onChange={event => setLanguage(event.target.value === 'hi' ? 'hi' : 'en')}>
        <option lang="en" value="en">English</option><option lang="hi" value="hi">हिन्दी</option>
      </select>
      <button className="fullscreen" aria-pressed={fullscreen || expanded} onClick={() => void toggleFullscreen()}>
        <span aria-hidden="true">⛶</span> {t(fullscreen || expanded ? 'Exit full screen' : 'Full screen')}
      </button>
    </header>
    {live ? <Suspense fallback={<main>{t('Loading…')}</main>}><LiveDrive language={language} /></Suspense>
    : telemetry ? <Suspense fallback={<main className="pair-onboard panel">{t('Loading…')}</main>}>
      <TelemetryTest t={t} />
    </Suspense> : pair === null ? <SimulationView key={run} scenario={scenario} signals={signals} setSignals={setSignals}
      visibility={visibility} setVisibility={setVisibility} language={language} layout={layout} setLayout={setLayout}
      view={view} setView={update => setView(current => ({ ...current, ...update }))} returnFocus={returnFocus}
      reset={() => { setReturnFocus('play'); setRun(value => value + 1) }}
      choose={next => { setReturnFocus('scenario'); setScenario(next); setRun(value => value + 1) }} />
      : <Suspense fallback={<main className="pair-onboard panel">{t('Loading…')}</main>}>
        <PairDemo inviteId={pair || null} language={language} t={t} />
      </Suspense>}
  </div>
}

type ViewProps = {
  scenario: Scenario
  signals: SignalSettings
  setSignals: (options: SignalSettings) => void
  visibility: number
  setVisibility: (metres: number) => void
  language: Language
  layout: RoadLayout
  setLayout: (layout: RoadLayout) => void
  view: ViewSettings
  setView: (update: Partial<ViewSettings>) => void
  returnFocus: ReturnFocus
  reset: () => void
  choose: (scenario: Scenario) => void
}

function SimulationView({
  scenario, signals, setSignals, visibility, setVisibility, language, layout, setLayout, view, setView, returnFocus, reset, choose,
}: ViewProps) {
  const t = useMemo(() => translate(language), [language])
  const { camera, panel, viewRange, tilt } = view
  const inspectorId = useId()
  const tabButtons = useRef<Partial<Record<Panel, HTMLButtonElement>>>({})
  const scenarioButton = useRef<HTMLSelectElement>(null)
  const playButton = useRef<HTMLButtonElement>(null)
  const [session] = useState(() => new SimulationSession(new InMemoryStore(), scenario))
  const [state, setState] = useState(() => createSimulation(scenario.vehicles))
  const [running, setRunning] = useState(false)
  const cloud = useCloudAlerts(state, running)
  const [error, setError] = useState(false)
  const [selectedId, setSelected] = useState(() => scenario.vehicles[1]?.id ?? scenario.vehicles[0].id)
  const [history, setHistory] = useState<DemoEvent[]>([])
  const [paint, setPaint] = useState<Partial<Record<string, CarColor>>>({})
  const [mapZoom, setMapZoom] = useState(1)
  const [mapCenter, setMapCenter] = useState(ROAD_M / 2)
  const [spawnDirection, setSpawnDirection] = useState<Direction>('up')
  const [spawnSpeed, setSpawnSpeed] = useState(90)
  const nextId = useRef(1)
  const resumeSpeeds = useRef(new Map<string, number>())
  const visibleVehicles = useMemo(() => state.vehicles.filter(car => layout[car.direction]), [state.vehicles, layout])
  const selectedVehicle = visibleVehicles.find(car => car.id === selectedId) ?? visibleVehicles[0]
  const selected = selectedVehicle?.id ?? ''
  const shownDirection = layout[spawnDirection] ? spawnDirection : layout.up ? 'up' : 'down'
  const latest = [...state.incidents].reverse().find(item => layout[item.direction])
  const active = state.incidents.some(item => layout[item.direction] && item.status === 'confirmed')
  const cloudSample = running && cloud.mode === 'cloud' ? cloud.sample : undefined
  const local = useMemo(() => cloudSample ? undefined : measureAlerts(state), [cloudSample, state])
  const allAlerts = cloudSample?.alerts ?? local?.alerts
  const alerts = useMemo(() => active ? (allAlerts ?? []).filter(alert =>
    visibleVehicles.some(car => car.id === alert.vehicleId)) : [], [active, allAlerts, visibleVehicles])
  const selectedAlert = alerts.find(alert => alert.vehicleId === selected)
  const warning = useWarningSignals(alerts, running, signals, language)
  const perspective = camera === 'driver' || camera === 'chase'
  const { first: mapFirst, span: mapSpan } = mapWindow(mapZoom, mapCenter)

  useEffect(() => {
    if (returnFocus === 'scenario') scenarioButton.current?.focus({ preventScroll: true })
    if (returnFocus === 'play') playButton.current?.focus({ preventScroll: true })
  }, [returnFocus])

  useEffect(() => {
    function handleSpace(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.defaultPrevented || event.repeat ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      if (target instanceof Element && target.closest('button, input, select, textarea, a, summary, [contenteditable], .street-map')) return
      if (!playButton.current || playButton.current.disabled) return
      event.preventDefault()
      playButton.current.click()
    }
    window.addEventListener('keydown', handleSpace)
    return () => window.removeEventListener('keydown', handleSpace)
  }, [])

  useEffect(() => {
    setHistory(current => collectDemoEvents(current, state, alerts))
  }, [state, alerts])

  useEffect(() => {
    if (!running) return
    let cancelled = false
    let timer: number
    const tick = async () => {
      try {
        const next = await session.update()
        if (cancelled) return
        setState(current => next.now < current.now ? current : next)
        timer = window.setTimeout(tick, STEP_MS)
      } catch {
        if (!cancelled) { setError(true); setRunning(false) }
      }
    }
    timer = window.setTimeout(tick, STEP_MS)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [running, session])

  async function send(action: Action) {
    try {
      const next = await session.update(action)
      setState(current => next.now < current.now ? current : next)
    } catch {
      setError(true)
      setRunning(false)
    }
  }

  function changeSpeed(speedKmh: number) {
    if (!selectedVehicle) return
    if (speedKmh <= 0 && selectedVehicle.speedKmh > 0) resumeSpeeds.current.set(selected, selectedVehicle.speedKmh)
    void send({ type: 'set-speed', id: selected, speedKmh })
  }

  function addVehicle() {
    const id = `Car +${nextId.current++}`
    const edge = shownDirection === 'up' ? 0 : ROAD_M
    setSelected(id)
    void send({ type: 'add', vehicle: makeVehicle(id, edge, spawnSpeed, shownDirection) })
  }

  function toggleRun() {
    if (!running) void warning.unlockSound()?.catch(() => {})
    setRunning(!running)
  }

  const status = active ? 'Stopped vehicle ahead' :
    latest?.status === 'pending' ? 'Stop awaiting confirmation' :
    latest?.status === 'cleared' ? 'All clear' :
    latest?.status === 'expired' ? 'Hazard expired' : 'Road clear'
  const connection = cloud.mode === 'offline' ? 'Offline mode · local alerts' :
    cloud.mode === 'cloud' ? (running ? 'Cloud mode' : 'Cloud paused') :
    cloud.mode === 'connecting' ? (running ? 'Connecting to AWS' : 'Cloud ready') : 'Local mode'
  const runStatus = error ? 'Error' : running ? 'Running' : state.now ? 'Paused' : 'Ready'

  function panelAttributes(name: Panel) {
    return {
      id: `${inspectorId}-${name}`,
      'aria-labelledby': `${inspectorId}-tab-${name}`,
      role: 'tabpanel',
      hidden: panel !== name,
      tabIndex: 0,
    }
  }

  return (
    <main className="grid">
      <section className="stage panel" aria-label={t('Highway simulator')}>
        <div className="stage-head">
          <div className="stage-title">
            <h2>{t('Highway simulator')}</h2>
            <span className="run-state" data-running={running}><i />{t(runStatus)}</span>
          </div>
          <label className="scenario-picker">
            <span>{t('Scenario')}</span>
            <select ref={scenarioButton} aria-label={t('Scenario')} value={scenario.id} onChange={event => {
              const next = SCENARIOS.find(item => item.id === event.target.value)
              if (next) choose(next)
            }}>
              {SCENARIOS.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}
            </select>
          </label>
          <div className="stage-actions" aria-label={t('Session')}>
            <button className="reset-run" onClick={reset}><span aria-hidden="true">↺</span> {t('Reset')}</button>
            <button ref={playButton} className="primary" aria-keyshortcuts="Space"
              title={t('Start or pause with Space')} disabled={error} onClick={toggleRun}>
              <span aria-hidden="true">{running ? 'Ⅱ' : '▶'}</span> {t(running ? 'Pause' : state.now ? 'Resume' : 'Start')}
            </button>
          </div>
        </div>
        {error && <p role="alert" className="stage-error red">{t('Storage error. Reset to start a new run.')}</p>}
        <div className="road-field">
          {camera === 'street' ? <Suspense fallback={<p className="stage-error">{t('Loading street map…')}</p>}>
            <StreetMap t={t} openRoute={() => setView({ camera: 'route' })} />
          </Suspense> : <>
            <RoadCanvas state={state} alerts={alerts} selected={selected} running={running}
              driver={perspective} chase={camera === 'chase'} follow={camera === 'follow'} viewRange={viewRange} tilt={tilt}
              mapZoom={mapZoom} mapCenter={mapCenter}
              visibility={visibility} layout={layout} paint={paint} t={t} onSelect={setSelected} />
            {selectedVehicle && <div className="driver-hud">
              <span className="driver-name">{selected} <span className="muted">· {t(selectedVehicle.direction === 'down' ? 'Downbound' : 'Upbound')}</span></span>
              <strong>{selectedVehicle.speedKmh} <small>km/h</small></strong>
            </div>}
            {camera === 'follow' && <div className="lane-signs" aria-hidden="true">
              <span>{layout.up ? `↑ ${t('Upbound')}` : ''}</span><span>{layout.down ? `${t('Downbound')} ↓` : ''}</span>
            </div>}
            <div className={'hazard-hud ' + (selectedAlert?.level ?? '')}>
              <div className={'track-status ' + (active ? 'red' : latest?.status === 'pending' ? 'amber' : 'green')}>
                <i /><span role="status">{t(status)}</span>
              </div>
              {selectedAlert && <div className="hazard-metrics">
                <span><small>{t('Time to hazard')}</small><b>{selectedAlert.timeToHazardS.toFixed(1)}<em> s</em></b></span>
                <span><small>{t('Distance')}</small><b>{Math.round(selectedAlert.distanceM)}<em> m</em></b></span>
              </div>}
              {active && selectedVehicle && !selectedAlert && <small className="hazard-note">{t('No alert for this car')}</small>}
            </div>
            <div className="track-bottom">
              <span className="connection"><i />{t(connection)}</span>
              <span>{(state.now / 1000).toFixed(1)} s</span>
            </div>
          </>}
        </div>
        <div className="camera-deck">
          <div className="segmented" role="group" aria-label={t('View')}>
            {views.map(([value, label]) => <button key={value} aria-pressed={camera === value}
              onClick={() => setView({ camera: value })}>{t(label)}</button>)}
          </div>
          {perspective && <div className="camera-controls" aria-label={t('Driver camera adjustments')}>
            <label className="camera-setting">
              <span>{t('View range')} <strong>{viewRange} m</strong></span>
              <input type="range" min="250" max="1000" step="25" value={viewRange}
                onChange={event => setView({ viewRange: Number(event.target.value) })} />
            </label>
            <label className="camera-setting">
              <span>{t('Camera tilt')} <strong>{tilt}°</strong></span>
              <input type="range" min="-10" max="25" value={tilt}
                onChange={event => setView({ tilt: Number(event.target.value) })} />
            </label>
          </div>}
          {camera === 'route' && <div className="camera-controls" role="group" aria-label={t('Map controls')}>
            <label className="camera-setting">
              <span>{t('Zoom')} <strong>{mapZoom}×</strong></span>
              <input type="range" min="1" max="4" value={mapZoom} onChange={event => {
                if (mapZoom === 1 && selectedVehicle) setMapCenter(Math.round(selectedVehicle.positionM))
                setMapZoom(Number(event.target.value))
              }} />
            </label>
            <label className="camera-setting">
              <span>{t('Map center')} <strong>{Math.round(mapFirst + mapSpan / 2)} m</strong></span>
              <input type="range" min={mapSpan / 2} max={ROAD_M - mapSpan / 2} value={mapFirst + mapSpan / 2}
                disabled={mapZoom === 1} onChange={event => setMapCenter(Number(event.target.value))} />
            </label>
          </div>}
        </div>
        <div className="stage-foot">
          {camera === 'street' ? <span className="connection"><i />{t(connection)} · {(state.now / 1000).toFixed(1)} s</span>
          : <div className="legend" aria-label={t('Alert thresholds')}>
            <span className="red"><i /> {t('Red')} ≤ {ALERT_THRESHOLDS_S.red} s</span>
            <span className="amber"><i /> {t('Amber')} ≤ {ALERT_THRESHOLDS_S.amber} s</span>
            <span className="green"><i /> {t('Green')} &gt; {ALERT_THRESHOLDS_S.amber} s</span>
          </div>}
          <span className="clock" title={t('Alert calculation time')}>
            {cloudSample ? `${cloudSample.calculationMs.toFixed(3)} ms ${t('server')} · ${cloudSample.roundTripMs.toFixed(1)} ms ${t('RTT')}`
              : `${(local?.duration ?? 0).toFixed(3)} ms ${t('local')}`}
          </span>
          <button className="inspector-jump" onClick={() => tabButtons.current[panel]?.focus()}>{t('Inspector')} ↓</button>
        </div>
      </section>
      <aside className="inspector panel" aria-label={t('Simulator controls')}>
        <div className="inspector-tabs" role="tablist" aria-label={t('Simulator controls')}>
          {panelNames.map((tab, index) =>
            <button key={tab} ref={element => { if (element) tabButtons.current[tab] = element }}
              id={`${inspectorId}-tab-${tab}`} role="tab" aria-selected={panel === tab}
              aria-controls={`${inspectorId}-${tab}`} tabIndex={panel === tab ? 0 : -1}
              onClick={() => setView({ panel: tab })}
              onKeyDown={event => {
                const targetIndex = nextTab(index, panelNames.length, event.key)
                if (targetIndex === null) return
                event.preventDefault()
                const target = panelNames[targetIndex]
                setView({ panel: target })
                tabButtons.current[target]?.focus()
              }}>{t(tab)}</button>,
          )}
        </div>
        <div className="inspector-body" {...panelAttributes('Demo')}>
          <DemoPanel scenario={scenario} history={history} vehicleCount={visibleVehicles.length}
            alertCount={alerts.length} running={running} t={t} />
        </div>
        <div className="inspector-body" {...panelAttributes('Controls')}>
          <section className="instrument">
            <h2>{t('Vehicle controls')}</h2>
            <label className="field">{t('Selected vehicle')}
              <select value={selected} disabled={!selected} onChange={event => setSelected(event.target.value)}>
                {!selected && <option value="">{t('No vehicles in open lanes')}</option>}
                {visibleVehicles.map(car => <option key={car.id} value={car.id}>{car.id}</option>)}
              </select>
            </label>
            <div className="speed-control">
              <button aria-label={t('Decrease vehicle speed')} disabled={error || !selectedVehicle?.speedKmh}
                onClick={() => changeSpeed((selectedVehicle?.speedKmh ?? 0) - 10)}>−</button>
              <div className="vehicle-speed">{selectedVehicle?.speedKmh ?? 0} <small>km/h</small></div>
              <button aria-label={t('Increase vehicle speed')} disabled={error || !selectedVehicle || selectedVehicle.speedKmh >= 160}
                onClick={() => changeSpeed((selectedVehicle?.speedKmh ?? 0) + 10)}>+</button>
            </div>
            <button className={selectedVehicle?.speedKmh ? 'brake wide' : 'wide'} disabled={error || !selectedVehicle}
              onClick={() => changeSpeed(selectedVehicle?.speedKmh ? 0 : resumeSpeeds.current.get(selected) ?? 60)}>
              {t(selectedVehicle?.speedKmh ? 'Brake to stop' : 'Move vehicle')}
            </button>
            {selected && <fieldset className="paint">
              <legend>{t('Car paint')}</legend>
              {[undefined, ...CAR_COLORS].map((color, index) => <button key={color ?? 'default'}
                className="paint-chip" aria-pressed={paint[selected] === color}
                aria-label={t(index ? colorNames[index - 1] : 'Default paint')}
                title={t(index ? colorNames[index - 1] : 'Default paint')}
                style={{ background: color ?? '#485b54' }} onClick={() => setPaint(current => ({ ...current, [selected]: color }))}>
                {!color && <span aria-hidden="true">↺</span>}
              </button>)}
            </fieldset>}
            <div className="spawn">
              <label className="field">{t('New vehicle direction')}
                <select value={shownDirection} onChange={event => setSpawnDirection(event.target.value === 'up' ? 'up' : 'down')}>
                  <option value="up" disabled={!layout.up}>{t('Upbound')} ↑</option>
                  <option value="down" disabled={!layout.down}>{t('Downbound')} ↓</option>
                </select>
              </label>
              <label className="slider-label" htmlFor="spawn-speed">{t('Starting speed')} <strong>{spawnSpeed} km/h</strong></label>
              <input id="spawn-speed" type="range" min="20" max="160" step="5" value={spawnSpeed}
                onChange={event => setSpawnSpeed(Number(event.target.value))} />
              <button className="wide" disabled={error} onClick={addVehicle}>{t('Add vehicle')}</button>
            </div>
          </section>
        </div>
        <div className="inspector-body" {...panelAttributes('Setup')}>
          <section className="instrument">
            <h2>{t('Fog speed advisor')}</h2>
            <div className="advisor-speed">{safeSpeedKmh(visibility).toFixed(1)} <small>km/h</small></div>
            <label className="slider-label" htmlFor="visibility">{t('Visibility')} <strong>{visibility} m</strong></label>
            <input id="visibility" type="range" min="20" max="500" value={visibility}
              onChange={event => setVisibility(Number(event.target.value))} />
            <p className="assumptions">{t('Reaction')} {ADVISOR.reactionS} s · {t('friction')} {ADVISOR.friction}.<br />
              {t('Assumptions, advisory only, not a legal speed limit.')}</p>
          </section>
          <RoadSettings layout={layout} onLayout={setLayout} t={t} />
          <section className="instrument">
            <a className="map-credit" href="?telemetry">{t('Vehicle telemetry test')}</a>
          </section>
          <section className="instrument signals">
            <h2>{t('Alert feedback')}</h2>
            <label><input type="checkbox" checked={signals.sound} onChange={event => {
              if (event.target.checked) {
                setSignals({ ...signals, sound: true })
                void warning.unlockSound(true)?.catch(() => {})
              } else setSignals({ ...signals, sound: false })
            }} /> {t('Warning sound')}</label>
            <label><input type="checkbox" checked={signals.vibration} disabled={!warning.canVibrate}
              onChange={event => setSignals({ ...signals, vibration: event.target.checked })} />
              {t(warning.canVibrate ? 'Vibration' : 'Vibration unavailable')}</label>
            <label><input type="checkbox" checked={signals.voice}
              onChange={event => setSignals({ ...signals, voice: event.target.checked })} /> {t('Spoken alerts')}</label>
            <button disabled={!signals.sound && !signals.vibration} onClick={warning.testSignals}>{t('Test feedback')}</button>
          </section>
        </div>
        <div className="inspector-body" {...panelAttributes('Traffic')}>
          <section className="instrument fleet">
            <h2>{t('Live vehicles')} <span>{visibleVehicles.length}</span></h2>
            {!visibleVehicles.length && <p className="demo-empty">{t('No vehicles in open lanes')}</p>}
            <ul aria-label={t('Vehicle status')}>
              {visibleVehicles.map(car => {
                const alert = alerts.find(item => item.vehicleId === car.id)
                return <li key={car.id}>
                  <button className="vehicle-row" aria-pressed={car.id === selected} onClick={() => setSelected(car.id)}>
                    <span><b>{car.id}</b><small>{car.direction === 'up' ? '↑' : '↓'} {car.speedKmh} km/h</small></span>
                    <span className={alert?.level ?? 'muted'}>{alert ? <><b>{alert.timeToHazardS.toFixed(1)} s</b><small>{Math.round(alert.distanceM)} m</small></>
                      : car.speedKmh ? '—' : t('Stopped')}</span>
                  </button>
                </li>
              })}
            </ul>
          </section>
        </div>
      </aside>
    </main>
  )
}

export default App
