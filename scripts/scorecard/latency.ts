import { readFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { MAX_REQUEST_BYTES, type AlertRequest } from '../../src/cloud/alertContract'
import { makeVehicle, nearestAlerts, TOLL_ZONE } from '../../src/sim/simulator'
import { seededRandom } from './scenarios'

export const BATCH_SIZES = [100, 500, 1000] as const
export const LOCAL_RUNS = 100
export const LOCAL_WARMUPS = 10
export const MAX_CLOUD_REQUESTS = 15

export function distribution(values: readonly number[]) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return {
    count: sorted.length,
    min: sorted[0],
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    p95: sorted[Math.ceil(0.95 * sorted.length) - 1],
    max: sorted[sorted.length - 1],
  }
}

export function createLatencyFixtures(seed: number) {
  const pick = seededRandom(seed ^ 0xa56d_092b)
  return BATCH_SIZES.map(size => {
    const input: AlertRequest = {
      now: 1200,
      vehicles: Array.from({ length: size }, (_, index) =>
        makeVehicle(`Vehicle-${index}`, pick(0, 1800), pick(40, 100)),
      ),
      reports: [],
      incidents: [{
        direction: 'up', positionM: 1900, confirmedAt: 1200, status: 'confirmed',
        stoppedSince: 0, stoppedVehicleId: 'Stopped', passerIds: [],
      }],
    }
    return { size, input }
  })
}

type Fixture = ReturnType<typeof createLatencyFixtures>[number]

export function measureLocal(fixtures: readonly Fixture[]) {
  return fixtures.map(({ size, input }) => {
    const state = { ...input, zones: [TOLL_ZONE] }
    for (let i = 0; i < LOCAL_WARMUPS; i++) nearestAlerts(state)
    const samplesMs = Array.from({ length: LOCAL_RUNS }, () => {
      const before = performance.now()
      const result = nearestAlerts(state)
      const elapsed = performance.now() - before
      if (result.length !== size) throw new Error('Local latency fixture returned an unexpected alert count.')
      return elapsed
    })
    return { size, samplesMs, statsMs: distribution(samplesMs) }
  })
}

type CloudSample = { roundTripMs: number; calculationMs: number }
type CloudInvoke = (input: AlertRequest) => Promise<CloudSample>

export async function openCloudEndpoint(): Promise<CloudInvoke> {
  const outputs = JSON.parse(await readFile('amplify_outputs.json', 'utf8'))
  const { url, api_key: apiKey } = outputs?.data ?? {}
  if (typeof url !== 'string' || typeof apiKey !== 'string' || !apiKey) {
    throw new Error('A deployed API key and endpoint are required in amplify_outputs.json.')
  }
  const endpoint = new URL(url)
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password ||
      endpoint.search || endpoint.hash || endpoint.pathname !== '/graphql' ||
      !/^[a-z0-9]+\.appsync-api\.[a-z0-9-]+\.amazonaws\.com(?:\.cn)?$/.test(endpoint.hostname)) {
    throw new Error('Use the generated HTTPS AppSync endpoint for this demo.')
  }
  const query = 'query CalculateAlerts($request: String!) { calculateAlerts(request: $request) { calculationMs alerts { vehicleId distanceM timeToHazardS level } } }'

  return async input => {
    const request = JSON.stringify(input)
    if (Buffer.byteLength(request, 'utf8') > MAX_REQUEST_BYTES) throw new Error('Cloud fixture exceeds the request cap.')
    const body = JSON.stringify({ query, variables: { request } })
    const before = performance.now()
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`AppSync returned HTTP ${response.status}.`)
    const result = await response.json()
    const roundTripMs = performance.now() - before
    const payload = result?.data?.calculateAlerts
    if (result?.errors?.length || payload?.alerts?.length !== input.vehicles.length ||
        typeof payload.calculationMs !== 'number' || !Number.isFinite(payload.calculationMs)) {
      throw new Error('AppSync returned GraphQL errors or an unexpected alert result.')
    }
    return { roundTripMs, calculationMs: payload.calculationMs }
  }
}

export async function measureCloud(
  fixtures: readonly Fixture[],
  invoke: CloudInvoke,
  pause: () => Promise<void> = () => wait(200),
) {
  let attempts = 0
  let error: string | null = null
  const batches = fixtures.map(({ size }) => ({ size, samples: [] as CloudSample[] }))
  const perSize = fixtures.length ? Math.floor(MAX_CLOUD_REQUESTS / fixtures.length) : 0
  for (const [index, fixture] of fixtures.entries()) {
    for (let sample = 0; sample < perSize && attempts < MAX_CLOUD_REQUESTS; sample++) {
      attempts++
      try {
        batches[index].samples.push(await invoke(fixture.input))
      } catch (failure) {
        error = failure instanceof Error ? failure.message : 'Cloud request failed.'
        break
      }
      if (attempts < MAX_CLOUD_REQUESTS) await pause()
    }
    if (error !== null) break
  }
  return {
    attempts,
    error,
    batches: batches.map(batch => ({
      ...batch,
      statsMs: distribution(batch.samples.map(sample => sample.roundTripMs)),
    })),
  }
}
