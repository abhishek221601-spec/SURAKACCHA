import type { DataClient } from '../cloud/client'
import { TRUST } from '../core/config'
import type { HazardReport, Vehicle } from '../core/types'
import type { Store } from './store'

type Result<T> = { data: T; errors?: readonly unknown[] }
type Page<T> = Result<T[]> & { nextToken?: string | null }

function readData<T>(operation: string, result: Result<T>): T {
  if (result.errors?.length) throw new Error(`Amplify Data failed to ${operation}.`)
  return result.data
}

async function listAll<T>(operation: string, readPage: (nextToken?: string) => Promise<Page<T>>) {
  const items: T[] = []
  let token: string | undefined
  do {
    const page = await readPage(token)
    items.push(...readData(operation, page))
    token = page.nextToken ?? undefined
  } while (token)
  return items
}

export class AmplifyStore implements Store {
  private readonly prefix: string
  private readonly savedVehicles = new Map<string, Vehicle>()
  private readonly savedReports = new Map<string, HazardReport>()

  constructor(private readonly client: DataClient, runId: string) {
    this.prefix = `${runId}#`
  }

  async saveVehicle(vehicle: Vehicle): Promise<void> {
    const { id, direction, positionM, speedKmh, updatedAt } = vehicle
    const previous = this.savedVehicles.get(id)
    if (previous && previous.updatedAt === updatedAt && previous.positionM === positionM &&
        previous.speedKmh === speedKmh && previous.direction === direction) return
    const model = this.client.models.Vehicle
    const input = { id: this.prefix + id, direction, positionM, speedKmh, simulationUpdatedAt: updatedAt }
    try {
      const exists = previous || readData('find a vehicle', await model.get({ id: input.id }))
      const result = exists ? await model.update(input) : await model.create(input)
      if (!readData('save a vehicle', result)) throw new Error('Saved vehicle was not returned.')
      this.savedVehicles.set(id, { ...vehicle })
    } catch (error) {
      this.savedVehicles.delete(id)
      throw error
    }
  }

  async listVehicles(): Promise<Vehicle[]> {
    const vehicles = await listAll('list vehicles', nextToken => this.client.models.Vehicle.list({
      filter: { id: { beginsWith: this.prefix } }, nextToken,
    }))
    return vehicles.map(({ id, direction, positionM, speedKmh, simulationUpdatedAt }) => ({
      id: id.slice(this.prefix.length), direction, positionM, speedKmh, updatedAt: simulationUpdatedAt,
    }))
  }

  async saveHazardReport(report: HazardReport): Promise<void> {
    const previous = this.savedReports.get(report.id)
    if (previous && previous.reportedAt === report.reportedAt && previous.reporterId === report.reporterId &&
        previous.direction === report.direction && previous.positionM === report.positionM) return
    const model = this.client.models.HazardReport
    const input = { ...report, id: this.prefix + report.id }
    try {
      const exists = previous || readData('find a hazard report', await model.get({ id: input.id }))
      const result = exists ? await model.update(input) : await model.create(input)
      if (!readData('save a hazard report', result)) throw new Error('Saved report was not returned.')
      this.savedReports.set(report.id, { ...report })
    } catch (error) {
      this.savedReports.delete(report.id)
      throw error
    }
  }

  async listHazardReports(): Promise<HazardReport[]> {
    const reports = await listAll('list hazard reports', nextToken => this.client.models.HazardReport.list({
      filter: { id: { beginsWith: this.prefix } }, nextToken,
    }))
    return reports.map(({ id, reporterId, positionM, direction, reportedAt }) => ({
      id: id.slice(this.prefix.length), reporterId, positionM, direction, reportedAt,
    }))
  }

  async clearExpired(now: number): Promise<void> {
    const expired = await listAll('list expired reports', nextToken => this.client.models.HazardReport.list({
      filter: { id: { beginsWith: this.prefix }, reportedAt: { lt: now - TRUST.reportWindowMs } },
      nextToken,
    }))
    await Promise.allSettled(expired.map(async report => {
      this.savedReports.delete(report.id.slice(this.prefix.length))
      readData('delete an expired report', await this.client.models.HazardReport.delete({ id: report.id }))
    })).then(results => {
      const failure = results.find(result => result.status === 'rejected')
      if (failure?.status === 'rejected') throw failure.reason
    })
  }
}
