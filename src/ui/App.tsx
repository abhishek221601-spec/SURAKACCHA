import { useEffect, useMemo, useRef, useState } from 'react'
import { ADVISOR, ALERT_THRESHOLDS_S } from '../core/config'
import { safeSpeedKmh } from '../core/safeSpeed'
import type { Alert } from '../core/types'
import { SCENARIOS, type Scenario } from '../sim/scenarios'
import { createSimulation, makeVehicle, nearestAlerts, STEP_MS, type Action, type Simulation } from '../sim/simulator'
import { SimulationSession } from '../store/session'
import { InMemoryStore } from '../store/store'
import { RoadCanvas } from './RoadCanvas'
import { useCloudAlerts } from './useCloudAlerts'
import './style.css'

function measureAlerts(state: Simulation) {
  const start = performance.now()
  const alerts = nearestAlerts(state)
  return { alerts, duration: performance.now() - start }
}

function App() {
  const [scenario, setScenario] = useState(SCENARIOS[0])
  const [run, setRun] = useState(0)
  const [visibility, setVisibility] = useState(120)
  const [voice, setVoice] = useState(true)

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand"><span className="sign" aria-hidden="true">!</span> Rukaa Aage</div>
        <span className="event">Winter Hacks <span>·</span> WeMakeDevs × AWS</span>
      </header>
      <main>
        <div className="intro">
          <div>
            <h1>Stopped ahead.</h1>
            <p>Explore how simulated traffic responds to a stop and reduced visibility.</p>
          </div>
          <span className="mode"><i /> SIMULATION</span>
        </div>
        <SimulationView key={run} scenario={scenario} voice={voice} setVoice={setVoice}
          visibility={visibility} setVisibility={setVisibility}
          reset={() => setRun(value => value + 1)}
          choose={next => { setScenario(next); setRun(value => value + 1) }} />
      </main>
    </div>
  )
}

type ViewProps = {
  scenario: Scenario
  voice: boolean
  setVoice: (on: boolean) => void
  visibility: number
  setVisibility: (metres: number) => void
  reset: () => void
  choose: (scenario: Scenario) => void
}

function SimulationView({ scenario, voice, setVoice, visibility, setVisibility, reset, choose }: ViewProps) {
  const [session] = useState(() => new SimulationSession(new InMemoryStore(), scenario))
  const [state, setState] = useState(() => createSimulation(scenario.vehicles))
  const [running, setRunning] = useState(false)
  const cloud = useCloudAlerts(state, running)
  const [error, setError] = useState(false)
  const [selected, setSelected] = useState(scenario.vehicles[0].id)
  const nextId = useRef(1)
  const spoken = useRef<Alert['level'] | undefined>(undefined)
  const active = state.incidents.find(item => item.status === 'confirmed')
  const cloudSample = running && cloud.mode === 'cloud' ? cloud.sample : undefined
  const local = useMemo(() => cloudSample ? undefined : measureAlerts(state), [cloudSample, state])
  const alerts = cloudSample && active ? cloudSample.alerts : local?.alerts ?? []
  const latest = state.incidents.at(-1)
  const selectedVehicle = state.vehicles.find(car => car.id === selected)
  const strongest = alerts.reduce<Alert | undefined>((best, alert) =>
    !best || alert.timeToHazardS < best.timeToHazardS ? alert : best, undefined)
  const severity = strongest?.level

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

  useEffect(() => {
    const speech = window.speechSynthesis
    if (!speech || typeof SpeechSynthesisUtterance === 'undefined') return
    if (!severity || !voice) {
      spoken.current = undefined
      speech.cancel()
      return
    }
    const ranks = { green: 0, amber: 1, red: 2 }
    if (spoken.current && ranks[spoken.current] >= ranks[severity]) return
    spoken.current = severity
    const voices = speech.getVoices()
    const hindi = voices.find(item => item.lang.toLowerCase() === 'hi-in')
    if (!hindi) return
    const utterance = new SpeechSynthesisUtterance('सावधान। आगे एक रुका हुआ वाहन है।')
    utterance.lang = 'hi-IN'
    utterance.voice = hindi
    speech.cancel()
    speech.speak(utterance)
  }, [severity, voice])

  useEffect(() => () => { window.speechSynthesis?.cancel() }, [])

  async function send(action: Action) {
    try {
      const next = await session.update(action)
      setState(current => next.now < current.now ? current : next)
    } catch {
      setError(true)
      setRunning(false)
    }
  }

  function addVehicle() {
    const id = `Car +${nextId.current++}`
    setSelected(id)
    void send({ type: 'add', vehicle: makeVehicle(id, 0, 90) })
  }

  const status = active ? 'Stopped vehicle ahead' :
    latest?.status === 'pending' ? 'Stop awaiting confirmation' :
    latest?.status === 'cleared' ? 'All clear · 3 qualifying passes' :
    latest?.status === 'expired' ? 'Hazard expired' : 'No active hazard'

  return (
    <>
      <div className="grid">
        <section className="panel">
          <div className="panel-head">
            <div><h2>Highway simulator</h2><p>3 km · Two carriageways · 100 ms step</p></div>
            <label className="scenario">Scenario
              <select value={scenario.id} onChange={event => {
                const next = SCENARIOS.find(item => item.id === event.target.value)
                if (next) choose(next)
              }}>
                {SCENARIOS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          </div>
          <div className="readouts">
            <span role="status" className={active ? 'hazard' : ''}>{status}</span>
            <span className="clock">{(state.now / 1000).toFixed(1)} s simulation</span>
          </div>
          <div className="readouts cloud-readouts">
            <span role="status" className={cloud.mode === 'offline' ? 'amber' : undefined}>
              {cloud.mode === 'cloud' ? (running ? 'Cloud mode' : 'Cloud paused · Using local alerts') :
                cloud.mode === 'offline' ? 'Offline mode · AWS unavailable. Using local alerts.' :
                cloud.mode === 'connecting' ? (running ? 'Connecting to AWS · Using local alerts' : 'Cloud ready when running') :
                'Local mode'}
            </span>
            <span className="clock">
              {cloud.mode === 'cloud'
                ? `Server calc ${cloud.sample.calculationMs.toFixed(3)} ms · RTT ${cloud.sample.roundTripMs.toFixed(1)} ms · Sample ${(cloud.sample.simulationTime / 1000).toFixed(1)} s`
                : `Local calc ${(local?.duration ?? 0).toFixed(3)} ms`}
            </span>
          </div>
          <RoadCanvas state={state} alerts={alerts} selected={selected} />
          <div className="legend">
            <span className="red"><i /> Red ≤ {ALERT_THRESHOLDS_S.red} s</span>
            <span className="amber"><i /> Amber ≤ {ALERT_THRESHOLDS_S.amber} s</span>
            <span className="green"><i /> Green &gt; {ALERT_THRESHOLDS_S.amber} s</span>
            <span className="muted"><i /> No alert</span>
          </div>
          <div className="controls">
            <button className="primary" disabled={error} onClick={() => setRunning(value => !value)}>
              {running ? 'Pause' : state.now ? 'Resume' : 'Start'}
            </button>
            <button onClick={reset}>Reset</button>
            <button disabled={error} onClick={addVehicle}>Add vehicle</button>
            <label className="sr-only" htmlFor="vehicle-select">Selected vehicle</label>
            <select id="vehicle-select" value={selected} onChange={event => setSelected(event.target.value)}>
              {state.vehicles.map(car => <option key={car.id} value={car.id}>{car.id}</option>)}
            </select>
            <button disabled={error || !selectedVehicle?.speedKmh} onClick={() => void send({ type: 'stop', id: selected })}>Stop vehicle</button>
          </div>
          {error && <p role="alert" className="error">Simulation stopped after a storage error. Reset to start a new run.</p>}
        </section>
        <aside className="sidebar">
          <section className="panel advisor">
            <h2>Fog speed advisor</h2>
            <label className="visibility" htmlFor="visibility">Visibility <strong>{visibility} m</strong></label>
            <input id="visibility" type="range" min="20" max="500" value={visibility}
              onChange={event => setVisibility(Number(event.target.value))} />
            <div className="range-label"><span>20 m</span><span>500 m</span></div>
            <output className="speed" htmlFor="visibility">{safeSpeedKmh(visibility).toFixed(1)} <small>km/h</small></output>
            <p className="assumptions">Reaction time {ADVISOR.reactionS} s · friction {ADVISOR.friction}<br />
              assumptions, advisory only, not a legal speed limit</p>
          </section>
          <section className="panel brief">
            <h2>Scenario outcome</h2>
            <p>{scenario.expected}</p>
            <label className="voice"><input type="checkbox" checked={voice}
              onChange={event => setVoice(event.target.checked)} /> Spoken alerts when a Hindi voice is available</label>
          </section>
        </aside>
      </div>
      <section className="panel fleet">
        <div className="panel-head"><div><h2>Live vehicles</h2><p>{state.vehicles.length} on the highway</p></div></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Vehicle</th><th>Direction</th><th>Speed</th><th>Distance to hazard</th><th>Time to hazard</th><th>Alert</th></tr></thead>
            <tbody>{state.vehicles.map(car => {
              const alert = alerts.find(item => item.vehicleId === car.id)
              return <tr key={car.id}>
                <th scope="row"><button className="vehicle-name" aria-pressed={selected === car.id}
                  onClick={() => setSelected(car.id)}>{car.id}</button></th>
                <td>{car.direction === 'up' ? 'Upbound →' : '← Downbound'}</td>
                <td>{car.speedKmh} km/h</td>
                <td>{alert ? `${Math.round(alert.distanceM)} m` : '—'}</td>
                <td>{alert ? `${alert.timeToHazardS.toFixed(1)} s` : '—'}</td>
                <td className={alert?.level ?? 'muted'}>{alert ? `${alert.level} · Stopped ahead` : '—'}</td>
              </tr>
            })}</tbody>
          </table>
        </div>
      </section>
    </>
  )
}

export default App
