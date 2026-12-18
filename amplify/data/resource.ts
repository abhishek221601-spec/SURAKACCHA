import { a, defineData, type ClientSchema } from '@aws-amplify/backend'
import { calculateAlerts } from '../functions/calculate-alerts/resource'

const schema = a.schema({
  Direction: a.enum(['up', 'down']),
  // Use Float for millisecond timestamps: GraphQL Int is signed 32-bit.
  Vehicle: a.model({
    direction: a.ref('Direction').required(),
    positionM: a.float().required(),
    speedKmh: a.float().required(),
    // Amplify manages an ISO-string updatedAt. Keep the numeric simulation clock separately.
    simulationUpdatedAt: a.float().required(),
  }).authorization(allow => [allow.publicApiKey()]),
  HazardReport: a.model({
    reporterId: a.string().required(),
    positionM: a.float().required(),
    direction: a.ref('Direction').required(),
    reportedAt: a.float().required(),
  }).authorization(allow => [allow.publicApiKey()]),
  AlertLevel: a.enum(['green', 'amber', 'red']),
  AlertResult: a.customType({
    vehicleId: a.string().required(),
    distanceM: a.float().required(),
    timeToHazardS: a.float().required(),
    level: a.ref('AlertLevel').required(),
  }),
  AlertResponse: a.customType({
    alerts: a.ref('AlertResult').array().required(),
    calculationMs: a.float().required(),
  }),
  calculateAlerts: a.query()
    .arguments({ request: a.string().required() })
    .returns(a.ref('AlertResponse'))
    .authorization(allow => [allow.publicApiKey()])
    .handler(a.handler.function(calculateAlerts)),
})

export type Schema = ClientSchema<typeof schema>

export const data = defineData({
  schema,
  authorizationModes: {
    // Hackathon demo only. The public API key expires after seven days.
    // Anyone holding it can access the demo data. Replace it with real auth before any real use.
    defaultAuthorizationMode: 'apiKey',
    apiKeyAuthorizationMode: { expiresInDays: 7 },
  },
})
