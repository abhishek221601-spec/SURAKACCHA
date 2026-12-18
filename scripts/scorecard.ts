import { mkdir, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import {
  createLatencyFixtures, LOCAL_RUNS, LOCAL_WARMUPS, MAX_CLOUD_REQUESTS, measureCloud, measureLocal, openCloudEndpoint,
} from './scorecard/latency'
import { renderMarkdown, type Scorecard } from './scorecard/report'
import { createTrials, RUNS_PER_SCENARIO } from './scorecard/scenarios'
import { runScorecardTrials, summarizeTrust } from './scorecard/trustComparison'

const DEFAULT_SEED = 207

async function main() {
  const { values } = parseArgs({ options: {
    seed: { type: 'string', default: String(DEFAULT_SEED) },
    device: { type: 'string' },
    network: { type: 'string' },
    cloud: { type: 'boolean' },
    help: { type: 'boolean' },
  } })
  if (values.help) {
    console.log('npm run scorecard -- [--seed NUMBER] [--device LABEL] [--network LABEL] [--cloud]')
    return
  }
  const seed = Number(values.seed)
  if (!/^\d+$/.test(values.seed) || seed > 0xffff_ffff) {
    throw new Error('Seed must be an unsigned 32-bit decimal integer.')
  }
  const date = new Date().toISOString()
  const { scenarios, stopEvents } = runScorecardTrials(createTrials(seed))
  const fixtures = createLatencyFixtures(seed)
  const localLatency = measureLocal(fixtures)
  let cloudLatency: Scorecard['cloudLatency'] = { status: 'skipped', attempts: 0, error: null, batches: [] }
  if (values.cloud) {
    console.warn(`AppSync and Lambda requests can incur charges. Cloud opt-in allows at most ${MAX_CLOUD_REQUESTS} sequential requests with zero table writes.`)
    try {
      const invoke = await openCloudEndpoint()
      const sample = await measureCloud(fixtures, invoke)
      cloudLatency = { ...sample, status: sample.error ? 'failed' : 'completed' }
    } catch {
      cloudLatency = {
        ...cloudLatency, status: 'failed',
        error: 'Could not open the deployed AppSync configuration. Check amplify_outputs.json and the demo key.',
      }
    }
  }

  const report: Scorecard = {
    metadata: {
      date, seed, device: values.device?.trim() || null, network: values.network?.trim() || null,
      runtime: `${process.version} (${process.platform} ${process.arch})`,
      runs: {
        perScenario: RUNS_PER_SCENARIO, scenarioTotal: scenarios.length, pairedStopEvents: stopEvents.length,
        localPerSize: LOCAL_RUNS, localWarmupsPerSize: LOCAL_WARMUPS,
        cloudAttempts: cloudLatency.attempts, cloudRequestCap: MAX_CLOUD_REQUESTS,
      },
    },
    scenarios, stopEvents, trustSummary: summarizeTrust(stopEvents), localLatency, cloudLatency,
  }
  const raw = {
    ...report,
    scenarios: scenarios.map(({ trial, ...result }) => {
      const { id, name, vehicles, events } = trial.scenario
      return { ...result, trial: { ...trial, scenario: { id, name, vehicles, events } } }
    }),
  }
  await mkdir('results', { recursive: true })
  await Promise.all([
    writeFile('results/scorecard.md', renderMarkdown(report), 'utf8'),
    writeFile('results/scorecard.json', JSON.stringify(raw, null, 2) + '\n', 'utf8'),
  ])
  const failures = scenarios.filter(result => result.failures.length)
  console.log(`Wrote results/scorecard.md and results/scorecard.json. ${failures.length} of ${scenarios.length} scenario runs failed.`)
  if (failures.length || cloudLatency.status === 'failed') process.exitCode = 1
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Scorecard failed.')
  process.exitCode = 1
})
