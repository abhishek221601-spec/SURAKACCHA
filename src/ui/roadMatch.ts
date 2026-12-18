import { MAX_LANES, type RoadLayout } from './roadLayout'

type Coordinate = { lat: number; lon: number }
type Road = { tags?: Record<string, string>; geometry?: Coordinate[] }
export type RoadMatch = { layout: RoadLayout; estimated: boolean }

function count(value: string | undefined) {
  return value && /^[1-9]\d*$/.test(value) ? Number(value) : undefined
}

export function readLaneLayout(tags: Record<string, string>): RoadMatch | null {
  const total = count(tags.lanes)
  const forward = count(tags['lanes:forward'])
  const backward = count(tags['lanes:backward'])
  const oneway = tags.oneway ?? (tags.highway === 'motorway' || tags.junction === 'roundabout' ? 'yes' : 'no')
  if (count(tags['lanes:both_ways'])) return null

  let layout: RoadLayout
  let estimated = false
  if (['yes', 'true', '1'].includes(oneway) && (total ?? forward)) {
    if (backward || (total && forward && total !== forward)) return null
    layout = { up: (total ?? forward)!, down: 0 }
  } else if (oneway === '-1' && (total ?? backward)) {
    if (forward || (total && backward && total !== backward)) return null
    layout = { up: 0, down: (total ?? backward)! }
  } else if (['no', 'false', '0'].includes(oneway)) {
    if (forward && backward) {
      if (total && forward + backward !== total) return null
      layout = { up: forward, down: backward }
    } else if (total && forward && total > forward) {
      layout = { up: forward, down: total - forward }
    } else if (total && backward && total > backward) {
      layout = { up: total - backward, down: backward }
    } else if (total && total >= 2 && !forward && !backward) {
      layout = { up: Math.ceil(total / 2), down: Math.floor(total / 2) }
      estimated = true
    } else return null
  } else return null
  return Object.values(layout).every(value => value <= MAX_LANES) ? { layout, estimated } : null
}

function roadDistance(point: Coordinate, geometry: readonly Coordinate[]): number {
  const longitudeScale = 111_320 * Math.cos(point.lat * Math.PI / 180)
  let nearest = Infinity
  for (let i = 1; i < geometry.length; i++) {
    const a = geometry[i - 1]
    const b = geometry[i]
    const x = (a.lon - point.lon) * longitudeScale
    const y = (a.lat - point.lat) * 111_320
    const dx = (b.lon - a.lon) * longitudeScale
    const dy = (b.lat - a.lat) * 111_320
    const square = dx * dx + dy * dy
    const fraction = square ? Math.min(1, Math.max(0, -(x * dx + y * dy) / square)) : 0
    nearest = Math.min(nearest, Math.hypot(x + fraction * dx, y + fraction * dy))
  }
  return nearest
}

export function matchRoad(point: Coordinate, roads: readonly Road[]): RoadMatch | null {
  const ranked = roads.map(road => ({ road, distance: roadDistance(point, road.geometry ?? []) }))
    .filter(item => item.distance <= 45)
    .sort((a, b) => a.distance - b.distance)
  const nearest = ranked[0]
  if (!nearest) return null
  const match = readLaneLayout(nearest.road.tags ?? {})
  if (!match) return null
  for (const candidate of ranked.slice(1)) {
    if (candidate.distance - nearest.distance > 7) break
    const other = readLaneLayout(candidate.road.tags ?? {})
    if (other?.layout.up !== match.layout.up || other?.layout.down !== match.layout.down) return null
  }
  return match
}

export async function lookupRoadAtDevice(): Promise<RoadMatch | null> {
  if (!navigator.geolocation) throw new Error('location')
  const coords = await new Promise<GeolocationCoordinates>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(position => resolve(position.coords), () => reject(new Error('location')),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 })
  })
  if (coords.accuracy > 50) return null
  // Approximate the search centre. Exact coordinates are used only for ranking in the browser.
  const lat = coords.latitude.toFixed(4)
  const lon = coords.longitude.toFixed(4)
  const highways = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link'
  const query = `[out:json][timeout:8];way(around:70,${lat},${lon})["highway"~"^(${highways})$"];out geom;`
  const response = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', body: new URLSearchParams({ data: query }), credentials: 'omit', cache: 'no-store',
    referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new Error('service')
  const { elements } = await response.json() as { elements: Road[] }
  return matchRoad({ lat: coords.latitude, lon: coords.longitude }, elements)
}
