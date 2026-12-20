import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createPairApi, isPairRequest } from './pairApi'

const root = await realpath(resolve('dist'))
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 5175)
const pairApi = createPairApi()
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (isPairRequest(request.url)) return pairApi(request, response)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405).end()
    return
  }
  try {
    const path = decodeURIComponent((request.url ?? '/').split('?')[0])
    const file = await realpath(resolve(root, path === '/' ? 'index.html' : '.' + path))
    const filePath = relative(root, file)
    if (isAbsolute(filePath) || filePath === '..' || filePath.startsWith('..' + sep)) throw new Error()
    const info = await stat(file)
    const contentType = contentTypes[extname(file)]
    if (!info.isFile() || !contentType) throw new Error()
    response.writeHead(200, {
      'Content-Type': contentType, 'Content-Length': info.size,
      'Cache-Control': filePath.startsWith('assets' + sep) ? 'public, max-age=86400' : 'no-cache',
    })
    if (request.method === 'HEAD') response.end()
    else await pipeline(createReadStream(file), response)
  } catch {
    if (!response.headersSent) response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
  }
})

server.listen(port, host, () => {
  console.log(`SURAKACCHA pairing: http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/?pair`)
  if (host === '0.0.0.0') {
    for (const adapters of Object.values(networkInterfaces())) {
      for (const adapter of adapters ?? []) {
        if (adapter.family === 'IPv4' && !adapter.internal) console.log(`Network: http://${adapter.address}:${port}/?pair`)
      }
    }
  }
})
