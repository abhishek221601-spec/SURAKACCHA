import { useEffect, useRef, useState } from 'react'
import type { CloudSample, createCloudSession } from '../cloud/cloudSession'
import type { Simulation } from '../sim/simulator'

const CLOUD_ENABLED = import.meta.env.VITE_STORE === 'cloud'
const POLL_MS = 2_500
const OFFLINE_TIMEOUT_MS = 5_000

type CloudStatus =
  | { mode: 'local' }
  | { mode: 'connecting' }
  | { mode: 'offline' }
  | { mode: 'cloud'; sample: CloudSample }

export function useCloudAlerts(state: Simulation, running: boolean): CloudStatus {
  const [status, setStatus] = useState<CloudStatus>(CLOUD_ENABLED ? { mode: 'connecting' } : { mode: 'local' })
  const snapshot = useRef(state)
  snapshot.current = state
  const runId = useRef<string | undefined>(undefined)
  const session = useRef<ReturnType<typeof createCloudSession> | undefined>(undefined)
  const pending = useRef(false)

  useEffect(() => {
    if (!CLOUD_ENABLED || !running) return
    let cancelled = false
    const poll = async () => {
      if (pending.current) return
      pending.current = true
      const offlineTimer = window.setTimeout(() => {
        if (!cancelled) setStatus({ mode: 'offline' })
      }, OFFLINE_TIMEOUT_MS)
      try {
        const input = snapshot.current
        const id = runId.current ??= crypto.randomUUID()
        session.current ??= import('../cloud/cloudSession').then(module => module.createCloudSession(id))
        const sync = await session.current
        if (cancelled) return
        const sample = await sync(input)
        if (!cancelled) setStatus({ mode: 'cloud', sample })
      } catch {
        // A configuration failure can retry after reload. A failed request keeps the same run.
        if (!cancelled) setStatus({ mode: 'offline' })
      } finally {
        window.clearTimeout(offlineTimer)
        pending.current = false
      }
    }
    void poll()
    const timer = window.setInterval(poll, POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [running])

  return status
}
