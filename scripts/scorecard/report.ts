import { ADVISOR } from '../../src/core/config'
import { distribution, type measureCloud, type measureLocal } from './latency'
import type { ScenarioResult } from './scenarios'
import type { runScorecardTrials, summarizeTrust } from './trustComparison'

export type Scorecard = {
  metadata: {
    date: string
    seed: number
    device: string | null
    network: string | null
    runtime: string
    runs: {
      perScenario: number
      scenarioTotal: number
      pairedStopEvents: number
      localPerSize: number
      localWarmupsPerSize: number
      cloudAttempts: number
      cloudRequestCap: number
    }
  }
  scenarios: ScenarioResult[]
  stopEvents: ReturnType<typeof runScorecardTrials>['stopEvents']
  trustSummary: ReturnType<typeof summarizeTrust>
  localLatency: ReturnType<typeof measureLocal>
  cloudLatency: Awaited<ReturnType<typeof measureCloud>> & {
    status: 'skipped' | 'completed' | 'failed'
  }
}

const show = (value: number | null | undefined, digits = 3) =>
  value == null ? '—' : value.toFixed(digits)

function median(values: (number | null | undefined)[]) {
  return distribution(values.filter((value): value is number => value != null))?.median
}

function field(value: string | null) {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' }
  return value ? value.replace(/[\r\n]+/g, ' ').replace(/[&<>]/g, char =>
    entities[char]) : 'Fill in when generating the report'
}

function latencyRow(size: number, stats: ReturnType<typeof distribution>) {
  return `| ${size} | ${stats?.count ?? 0} | ${show(stats?.min)} | ${show(stats?.median)} | ${show(stats?.p95)} | ${show(stats?.max)} |`
}

export function renderMarkdown(report: Scorecard): string {
  const { metadata, scenarios, trustSummary, localLatency, cloudLatency } = report
  const groups = new Map<string, ScenarioResult[]>()
  for (const result of scenarios) {
    const name = result.trial.scenario.name
    const rows = groups.get(name)
    if (rows) rows.push(result)
    else groups.set(name, [result])
  }
  const scenarioRows = [...groups].map(([name, rows]) => {
    const expected = rows.filter(row => row.trial.expectedAlert).length
    const raised = rows.filter(row => row.raisedAlert).length
    const incorrect = rows.filter(row => row.unexpectedAlerts.length).length
    const failed = rows.filter(row => row.failures.length).length
    return `| ${name} | ${rows.length} | ${expected} | ${raised} | ${incorrect} | ${failed} |`
  })
  const leadRows = [...groups].map(([name, rows]) =>
    `| ${name} | ${show(median(rows.map(row => row.firstAlert?.calculationMs)))} | ${show(median(rows.map(row => row.firstAlert?.sinceStopS)))} | ${show(median(rows.map(row => row.firstWarning?.observedLeadS)))} | ${show(median(rows.map(row => row.firstWarning?.distanceM)))} |`,
  )
  const failures = [...groups].filter(([, rows]) => rows.some(row => row.failures.length))
    .map(([name, rows]) => `- ${name}: ${rows.filter(row => row.failures.length).length} failed runs. See their \`failures\` fields in the JSON.`)
  const fog = scenarios.flatMap(result => result.fog ? [result.fog] : [])
  const trustRows = trustSummary.map(row =>
    `| ${row.policy === 'trust' ? 'Trust rules' : 'Naive stop'} | ${row.stopEvents} | ${row.falseEvents} | ${row.missedEvents} | ${show(row.falsePer100, 2)} | ${show(row.missedPer100, 2)} |`,
  )
  const latencyHeader = [
    '| Simulated vehicles | Samples | Min ms | Median ms | p95 ms | Max ms |',
    '| ---: | ---: | ---: | ---: | ---: | ---: |',
  ]

  return [
    '# Rukaa Aage scorecard',
    '',
    `- Date (UTC): ${metadata.date}`,
    `- Random seed: ${metadata.seed}`,
    `- Device: ${field(metadata.device)}`,
    `- Network conditions: ${field(metadata.network)}`,
    `- Runtime: ${metadata.runtime}`,
    `- Runs: ${metadata.runs.perScenario} per scenario, ${metadata.runs.scenarioTotal} scenario runs total, ${metadata.runs.pairedStopEvents} stop events replayed under each rule, and ${metadata.runs.localPerSize} local latency samples per batch size.`,
    `- Cloud requests attempted: ${metadata.runs.cloudAttempts} of a maximum of ${metadata.runs.cloudRequestCap}.`,
    '',
    '## Scenario outcomes',
    '',
    '| Scenario | Runs | Alert expected | Alert raised | Runs with unexpected alerts | Failed runs |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...scenarioRows,
    '',
    '| Scenario | Median first alert calculation (ms) | Median delay since stop (sim s) | Median observed red/amber lead (sim s) | Median red/amber distance (m) |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...leadRows,
    '',
    'Alert calculation time measures the local alert computation on the tick that first raised an alert. Delay since stop includes waiting for confirmation in simulated time. Lead is measured for the first red or amber recipient, using its subsequent simulated crossing of the marker and linear interpolation between ticks. A dash means no applicable measurement.',
    '',
    `Heavy fog used a median visibility of ${show(median(fog.map(run => run.visibilityM)))} m and a median advisory speed of ${show(median(fog.map(run => run.safeSpeedKmh)))} km/h. The advisor assumes a ${ADVISOR.reactionS} s reaction time and a friction coefficient of ${ADVISOR.friction}. Visibility affects the advisor and leaves the time-to-hazard rules unchanged.`,
    '',
    ...(failures.length ? ['### Failed scenarios', '', ...failures] : ['No scenarios failed.']),
    '',
    '## Trust-rule comparison',
    '',
    '| Policy | Stop events | Events with false alerts | Missed events | False events per 100 stops | Missed events per 100 stops |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...trustRows,
    '',
    'Both policies replay the same seeded stops with the same direction and behind-vehicle filter. The naive policy warns on any stop and keeps warning after all-clear. A false event has at least one unwarranted warning. A missed event has eligible traffic during a fixture-defined obstruction but never warns an eligible recipient. The denominator for both rates is all stop events. An event can count in both categories.',
    '',
    'The fixtures treat toll-plaza stops as controlled, exclude opposite-direction traffic, and mark the all-clear road as passable after the prescribed crossings. A single uncorroborated through-lane stop is a genuine obstruction for this comparison, even when withholding the alert passes the confirmation-policy test. An early valid alert prevents a whole-event miss even if warnings later expire.',
    '',
    '## Local calculation latency',
    '',
    ...latencyHeader,
    ...localLatency.map(row => latencyRow(row.size, row.statsMs)),
    '',
    `Measurement encloses only the alert function after ${metadata.runs.localWarmupsPerSize} untimed calls per size. p95 uses nearest rank.`,
    '',
    '## Cloud round-trip latency',
    '',
    ...(cloudLatency.status === 'skipped' ? ['Skipped. Cloud measurement requires explicit opt-in.'] : [
      ...latencyHeader,
      ...cloudLatency.batches.map(row => latencyRow(row.size, row.statsMs)),
      '',
      'Round-trip time includes the AppSync request, Lambda execution, and response decoding. DynamoDB writes and the UI poll interval are outside this measurement. The small sample makes p95 a coarse estimate.',
      ...(cloudLatency.error ? ['', `Cloud sampling stopped: ${field(cloudLatency.error)}`] : []),
    ]),
    '',
    '## What this does NOT show',
    '',
    'These fixtures measure behavior under a simplified traffic model and chosen labels. They say nothing about real-world alert accuracy, driver response, crash prevention, or a safe legal driving speed. Lead time is measured for a simulated vehicle that holds its script speed. Latency is specific to this execution and its recorded conditions. Reusing the seed reproduces inputs and simulation outcomes, while wall-clock timings vary.',
    '',
  ].join('\n')
}
