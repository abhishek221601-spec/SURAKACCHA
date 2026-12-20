import type { IncomingMessage, ServerResponse } from 'node:http'
import { PairRooms } from './pairRooms'
import { live, memoryRooms } from './live'

export function isPairRequest(url = '') {
  const path = url.split('?')[0]
  return path === '/api/live' || path === '/api/pair' || path.startsWith('/api/pair/')
}

function json(response: ServerResponse, status: number, data: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(data))
}

async function requestBody(request: IncomingMessage): Promise<{ action?: unknown } | null> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') return null
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > 1024) {
      request.resume()
      return null
    }
    chunks.push(chunk)
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

export function createPairApi(rooms = new PairRooms()) {
  const sessions = memoryRooms()
  return async (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url?.split('?')[0]
    const id = path?.match(/^\/api\/pair\/([a-f0-9-]{36})$/)?.[1]
    const host = request.headers.authorization?.match(/^Bearer ([a-f0-9-]{36})$/)?.[1]
    try {
      if (path === '/api/live' && request.method === 'POST') {
        const result = await live(sessions, await requestBody(request))
        return json(response, result.status, result.data)
      }
      if (request.method === 'POST' && path === '/api/pair') {
        if (!await requestBody(request)) return json(response, 400, { error: 'Invalid request' })
        const room = rooms.create()
        return room ? json(response, 201, room) : json(response, 503, { error: 'Demo rooms are full' })
      }
      if (!id) return json(response, 404, { error: 'Room unavailable' })
      if (request.method === 'GET') {
        const snapshot = rooms.read(id, host)
        return snapshot ? json(response, 200, snapshot) : json(response, 404, { error: 'Room unavailable' })
      }
      if (request.method === 'POST') {
        if (!host) return json(response, 403, { error: 'Only the host can control this run' })
        const body = await requestBody(request)
        if (body?.action !== 'brake' && body?.action !== 'reset') return json(response, 400, { error: 'Invalid action' })
        const result = rooms.act(id, host, body.action)
        if (result === 'forbidden') return json(response, 403, { error: 'Only the host can control this run' })
        return result ? json(response, 200, result) : json(response, 404, { error: 'Room unavailable' })
      }
      return json(response, 405, { error: 'Method not supported' })
    } catch {
      if (!response.headersSent) json(response, 500, { error: 'Paired demo unavailable' })
    }
  }
}
