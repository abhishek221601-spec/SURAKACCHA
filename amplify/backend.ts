import { defineBackend } from '@aws-amplify/backend'
import { data } from './data/resource'
import { calculateAlerts } from './functions/calculate-alerts/resource'

defineBackend({ data, calculateAlerts })
