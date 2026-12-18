export type Direction = 'up' | 'down'
export type Vehicle = {
  id: string
  direction: Direction
  positionM: number
  speedKmh: number
  updatedAt: number
}

export type HazardReport = {
  id: string
  reporterId: string
  positionM: number
  direction: Direction
  reportedAt: number
}

export type Alert = {
  vehicleId: string
  distanceM: number
  timeToHazardS: number
  level: 'green' | 'amber' | 'red'
}

export type HazardLocation = Pick<HazardReport, 'positionM' | 'direction'>
export type ConfirmedHazard = HazardLocation & { confirmedAt: number }
export type ExclusionZone = {
  fromM: number
  toM: number
  direction?: Direction
}
