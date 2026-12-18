import { defineFunction } from '@aws-amplify/backend'

export const calculateAlerts = defineFunction({
  name: 'calculate-alerts',
  entry: './handler.ts',
  timeoutSeconds: 10,
})
