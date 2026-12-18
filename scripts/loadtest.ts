import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { connectData, queryAlerts } from '../src/cloud/client'
import type { AlertRequest } from '../src/cloud/alertContract'
import { makeVehicle } from '../src/sim/simulator'

const sizes = [100, 500, 1000]
const samplesPerSize = 6

function batch(size: number): AlertRequest {
  const now = 1200
  return {
    now,
    vehicles: Array.from({ length: size }, (_, index) =>
      makeVehicle(`Vehicle-${index}`, index * 2, 90)),
    reports: [0, 1].map(index => ({
      id: `Report-${index}`, reporterId: `Vehicle-${index}`,
      direction: 'up', positionM: 2500, reportedAt: now,
    })),
    incidents: [],
  }
}

function stats(times: number[]) {
  const sorted = [...times].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
  return {
    'min ms': sorted[0].toFixed(1),
    'median ms': median.toFixed(1),
    'p95 ms': sorted[Math.ceil(0.95 * sorted.length) - 1].toFixed(1),
    'max ms': sorted.at(-1)!.toFixed(1),
  }
}

async function main() {
  console.log('AWS requests can incur AppSync and Lambda charges. Check the sandbox and AWS Budget before running.')
  console.log('This check sends 6 sequential queries per batch size (18 total), with zero table writes.')
  if (process.argv.slice(2).join(' ') !== '--run') {
    console.log('No requests sent. Run npm run loadtest -- --run to opt in.')
    return
  }

  const config = JSON.parse(await readFile('amplify_outputs.json', 'utf8'))
  const client = connectData(config)
  const rows: Record<string, number | string>[] = []
  for (const size of sizes) {
    const input = batch(size)
    const times: number[] = []
    for (let i = 0; i < samplesPerSize; i++) {
      const start = performance.now()
      const response = await queryAlerts(client, input)
      times.push(performance.now() - start)
      if (response.alerts.length !== size) throw new Error(`Unexpected result for ${size} simulated vehicles.`)
      await delay(300)
    }
    rows.push({ vehicles: size, samples: times.length, ...stats(times) })
  }
  console.table(rows)
  console.log('Nearest-rank p95 equals max with six samples. Use the numbers as a latency smoke check.')
}

main().catch(error => {
  const message = error instanceof Error ? error.message : 'Unexpected request failure.'
  console.error(`Latency check stopped on the first error. ${message}`)
  process.exitCode = 1
})
