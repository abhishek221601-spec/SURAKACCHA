import { expect, it, vi } from 'vitest'
import { createLatencyFixtures, distribution, MAX_CLOUD_REQUESTS, measureCloud, measureLocal } from './latency'

it('reports median and nearest-rank p95 from measured samples', () => {
  expect(distribution([])).toBeNull()
  expect(distribution([5, 1, 9, 3])).toEqual({ count: 4, min: 1, median: 4, p95: 9, max: 9 })
  expect(measureLocal(createLatencyFixtures(5)).map(batch => batch.samplesMs.length)).toEqual([100, 100, 100])
})

it('caps cloud calls and keeps partial measurements on the first failure', async () => {
  const fixtures = createLatencyFixtures(5)
  const sample = { roundTripMs: 12, calculationMs: 0.1 }
  const invoke = vi.fn().mockResolvedValue(sample)
  const cloud = await measureCloud(fixtures, invoke, async () => {})
  expect(invoke).toHaveBeenCalledTimes(MAX_CLOUD_REQUESTS)
  expect(cloud.batches.map(batch => batch.samples.length)).toEqual([5, 5, 5])

  const failing = vi.fn().mockResolvedValueOnce(sample).mockRejectedValue(new Error('offline'))
  const partial = await measureCloud(fixtures, failing, async () => {})
  expect(partial).toMatchObject({ attempts: 2, error: 'offline' })
  expect(partial.batches.map(batch => batch.samples.length)).toEqual([1, 0, 0])
})
