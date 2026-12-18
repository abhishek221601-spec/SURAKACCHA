import { TRUST } from '../core/config'
import type { HazardReport, Vehicle } from '../core/types'

export interface Store {
  saveVehicle(vehicle: Vehicle): Promise<void>
  listVehicles(): Promise<Vehicle[]>
  saveHazardReport(report: HazardReport): Promise<void>
  listHazardReports(): Promise<HazardReport[]>
  clearExpired(now: number): Promise<void>
}

export class InMemoryStore implements Store {
  private readonly vehicles = new Map<string, Vehicle>()
  private readonly reports = new Map<string, HazardReport>()

  async saveVehicle(vehicle: Vehicle): Promise<void> {
    this.vehicles.set(vehicle.id, { ...vehicle })
  }

  async listVehicles(): Promise<Vehicle[]> {
    return Array.from(this.vehicles.values(), vehicle => ({ ...vehicle }))
  }

  async saveHazardReport(report: HazardReport): Promise<void> {
    this.reports.set(report.id, { ...report })
  }

  async listHazardReports(): Promise<HazardReport[]> {
    return Array.from(this.reports.values(), report => ({ ...report }))
  }

  async clearExpired(now: number): Promise<void> {
    for (const [id, report] of this.reports) {
      if (now - report.reportedAt > TRUST.reportWindowMs) this.reports.delete(id)
    }
  }
}
