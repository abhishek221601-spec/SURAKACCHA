import { expect, it } from 'vitest'
import { matchRoad, readLaneLayout } from './roadMatch'

it('uses directional lane tags, recognizes reverse one-way roads, and identifies estimates', () => {
  expect(readLaneLayout({ lanes: '5', 'lanes:forward': '3', 'lanes:backward': '2' }))
    .toEqual({ layout: { up: 3, down: 2 }, estimated: false })
  expect(readLaneLayout({ lanes: '3', oneway: '-1' }))
    .toEqual({ layout: { up: 0, down: 3 }, estimated: false })
  expect(readLaneLayout({ lanes: '3' })).toEqual({ layout: { up: 2, down: 1 }, estimated: true })
  expect(readLaneLayout({ lanes: '3', 'lanes:both_ways': '1' })).toBeNull()
})

it('uses the nearest road and leaves ambiguous or untagged matches to manual controls', () => {
  const point = { lat: 0, lon: 0 }
  const road = (lat: number, tags: Record<string, string>) => ({
    geometry: [{ lat, lon: -.0002 }, { lat, lon: .0002 }], tags,
  })
  expect(matchRoad(point, [road(.0002, { lanes: '4' }), road(0, { lanes: '2' })])?.layout)
    .toEqual({ up: 1, down: 1 })
  expect(matchRoad(point, [road(.0002, { lanes: '4' }), road(0, {})])).toBeNull()
  expect(matchRoad(point, [road(.00003, { lanes: '4' }), road(0, { lanes: '2' })])).toBeNull()
})
