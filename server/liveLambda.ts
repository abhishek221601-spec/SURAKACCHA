import { DynamoDBClient, GetItemCommand, PutItemCommand } from '@aws-sdk/client-dynamodb'
import { live, type Rooms } from './live'

const db = new DynamoDBClient({})
const TableName = process.env.LIVE_TABLE
const rooms: Rooms = {
  async get(id) {
    const result = await db.send(new GetItemCommand({ TableName, Key: { id: { S: id } }, ConsistentRead: true }))
    if (result.Item?.payload.S) return JSON.parse(result.Item.payload.S)
  },
  async put(room) {
    try {
      await db.send(new PutItemCommand({
        TableName,
        Item: {
          id: { S: room.id }, payload: { S: JSON.stringify(room) },
          revision: { N: String(room.version) }, expires: { N: String(Math.ceil(room.expires / 1000)) },
        },
        ConditionExpression: room.version ? 'revision = :before' : 'attribute_not_exists(id)',
        ExpressionAttributeValues: room.version ? { ':before': { N: String(room.version - 1) } } : undefined,
      }))
      return true
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false
      throw error
    }
  },
}

export async function handler(event: { body?: string }) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' }
  if (!event.body || event.body.length > 1024) return { statusCode: 400, headers, body: '{}' }
  let input: unknown
  try { input = JSON.parse(event.body) } catch { return { statusCode: 400, headers, body: '{}' } }
  const result = await live(rooms, input)
  return { statusCode: result.status, headers, body: JSON.stringify(result.data) }
}
