import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..', 'dist')
const PORT = Number(process.env.PORT || 4173)
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost')
    let pathname = decodeURIComponent(url.pathname)
    if (pathname.endsWith('/')) pathname += 'index.html'
    const file = normalize(join(ROOT, pathname))
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      response.writeHead(403)
      return response.end('Forbidden')
    }
    if (!existsSync(file)) {
      response.writeHead(404, { 'content-type': 'text/html; charset=utf-8' })
      return response.end('Not found')
    }
    const data = await readFile(file)
    response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
    response.end(data)
  } catch (error) {
    response.writeHead(500)
    response.end(String(error))
  }
})

server.listen(PORT, () => {
  console.log(`أرشيف المجمع يعمل على http://localhost:${PORT}`)
})
