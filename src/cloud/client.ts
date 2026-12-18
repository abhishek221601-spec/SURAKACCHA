import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../amplify/data/resource'
import { MAX_REQUEST_BYTES, type AlertRequest, type AlertResponse } from './alertContract'

export function connectData(outputs: unknown) {
  if (!outputs || typeof outputs !== 'object' || !('data' in outputs)) {
    throw new Error('Amplify data configuration is missing. Generate amplify_outputs.json and restart Vite.')
  }
  Amplify.configure(outputs as Parameters<typeof Amplify.configure>[0])
  return generateClient<Schema>({ authMode: 'apiKey' })
}

export type DataClient = ReturnType<typeof connectData>

export async function queryAlerts(client: DataClient, input: AlertRequest): Promise<AlertResponse> {
  const request = JSON.stringify(input)
  if (new TextEncoder().encode(request).length > MAX_REQUEST_BYTES) {
    throw new Error('Alert request exceeds 512 KiB.')
  }
  const { data, errors } = await client.queries.calculateAlerts({ request })
  if (errors?.length || data?.calculationMs == null || !data.alerts) {
    throw new Error('Amplify could not calculate alerts. Check the sandbox and demo API key.')
  }
  const alerts = data.alerts.flatMap(alert => alert ? [alert] : [])
  return { alerts, calculationMs: data.calculationMs }
}
