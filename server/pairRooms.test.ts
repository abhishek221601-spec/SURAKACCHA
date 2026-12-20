import { expect, it } from 'vitest'
import { PairRooms } from './pairRooms'

it('shares a host brake and a confirmed warning with the follower on the same clock', () => {
  let now = 1000
  const rooms = new PairRooms(() => now)
  const pair = rooms.create()!
  const guest = rooms.read(pair.id)
  expect(guest?.state.vehicles.map(car => car.id)).toEqual(['Leader', 'Chaser'])
  expect(guest).toMatchObject({ followerOnline: true, phase: 'ready', warning: null })
  expect(rooms.act(pair.id, '', 'brake')).toBe('forbidden')
  const pending = rooms.act(pair.id, pair.hostKey, 'brake')
  expect(pending).toMatchObject({ state: { incidents: [{ status: 'pending' }] } })

  now += 100
  expect(rooms.read(pair.id)?.warning).toBeNull()
  now += 100
  expect(rooms.read(pair.id)).toMatchObject({
    state: { incidents: [{ status: 'confirmed' }] },
    warning: { vehicleId: 'Chaser', level: 'red', atMs: 200 },
  })
  now += 8000
  const finished = rooms.read(pair.id)!
  expect(finished.warning?.vehicleId).toBe('Chaser')
  expect(finished.state.vehicles.map(car => car.speedKmh)).toEqual([0, 0])
  expect(finished.state.vehicles[0].positionM - finished.state.vehicles[1].positionM).toBe(30)
  expect(rooms.act(pair.id, pair.hostKey, 'reset')).toMatchObject({ phase: 'ready', warning: null })
})

it('expires old rooms and isolates different invite links', () => {
  let now = 0
  const rooms = new PairRooms(() => now)
  const first = rooms.create()!
  const second = rooms.create()!
  rooms.act(first.id, first.hostKey, 'brake')
  expect(rooms.read(second.id)?.phase).toBe('ready')
  now = 30 * 60 * 1000
  expect(rooms.read(first.id)).toBeNull()
})
