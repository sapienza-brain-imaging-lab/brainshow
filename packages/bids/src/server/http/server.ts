import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse
} from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Application } from 'feathers'
import { createHandler } from 'feathers/http'
import type { Guard } from '../access/guard'
import { logger } from '../logger'
import { removeBasePath } from './public-url'
import { serveStatic } from './static'

type HttpOptions = {
  app: Application
  guard: Guard
  /** Folders of the web interfaces by path: "/name", or empty for the root */
  ui: Map<string, string>
  /** Folder of the public address, e.g. "/folder" */
  basePath?: string
  /** Names of the extensions, whose services can also write */
  extensions: string[]
  /** Names by which this server can be reached (default: any) */
  allowedHosts?: string[]
}

export function createHttpServer(options: HttpOptions): Server {
  const { app, guard, ui, basePath = '', extensions, allowedHosts } = options
  const api = createHandler(app)

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    // Otherwise, any website could reach a local server by DNS rebinding
    if (allowedHosts && !allowedHosts.includes(url.hostname))
      return new Response('Unknown host', { status: 421 })
    if (basePath) url.pathname = removeBasePath(url.pathname, basePath)
    // Each interface finds the same services in its own folder
    const mount = `/${url.pathname.split('/')[1]}`
    const uiPath = mount !== '/' && ui.has(mount) ? mount : ''
    url.pathname = removeBasePath(url.pathname, uiPath)
    // Without any interface in the root, it leads to the first one
    const [first = ''] = ui.keys()
    const home = `${basePath}${ui.has(uiPath) ? uiPath : first}`
    if (request.method !== 'GET' && !isOwnPage(request, url))
      return refuse(403, 'Requests from other websites are not allowed')
    if (url.pathname.startsWith('/auth/'))
      return guard.handle(new Request(url, request), `${home}/`)
    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'GET') {
        const refused = checkWrite(request, url, extensions)
        if (refused) return refused
      }
      url.pathname = url.pathname.slice('/api'.length)
      const response = await api(new Request(url, request))
      // By default Feathers lets all websites read the data
      const headers = new Headers(response.headers)
      for (const name of [...headers.keys()])
        if (name.startsWith('access-control-')) headers.delete(name)
      return new Response(response.body, { status: response.status, headers })
    }
    const folder = ui.get(uiPath)
    if (!folder && first && url.pathname === '/')
      return new Response(null, {
        status: 302,
        headers: { location: `${home}/` }
      })
    return folder
      ? serveStatic(folder, url.pathname, home)
      : new Response('There is no web interface here', { status: 404 })
  }

  return createServer((req, res) => {
    respond(handle, req, res).catch((error) => {
      // Clients are free to leave before the end of a download, or before it starts
      if (!clientLeft.includes(error.code)) logger.error(error)
      if (res.headersSent) res.destroy()
      else res.writeHead(500).end('Internal error')
    })
  })
}

const clientLeft = ['ERR_STREAM_PREMATURE_CLOSE', 'ERR_STREAM_UNABLE_TO_PIPE']

const refuse = (status: number, message: string) =>
  Response.json({ message, code: status }, { status })

/**
 * Whether a request does not come from another website, that could otherwise send
 * commands through the browser of the user
 */
function isOwnPage({ headers }: Request, url: URL) {
  // Sent by all current browsers; programs do not send any of the two
  const site = headers.get('sec-fetch-site')
  const origin = headers.get('origin')
  return site ? site === 'same-origin' : !origin || origin === url.origin
}

/**
 * Only the lists of datasets and derivatives can be changed, or a check of their
 * files can be requested. Extensions check the permissions by themselves
 */
function checkWrite(
  { method, headers }: Request,
  url: URL,
  extensions: string[]
) {
  const isAllowed =
    ((/^\/api\/bids\/(monitored|derivatives)(\/|$)/.test(url.pathname) ||
      extensions.includes(url.pathname.split('/')[2]!)) &&
      ['POST', 'DELETE'].includes(method)) ||
    (url.pathname === '/api/bids/refresh' && method === 'POST')
  if (!isAllowed) return refuse(405, 'This service is read-only')
  // Other types could be sent by simple forms, without any permission
  if (
    method === 'POST' &&
    !headers.get('content-type')?.startsWith('application/json')
  )
    return refuse(415, 'The content must be in JSON format')
  return
}

/** Unlike the Feathers one, it follows the pace of the client */
async function respond(
  handle: (request: Request) => Promise<Response>,
  req: IncomingMessage,
  res: ServerResponse
) {
  let request: Request
  try {
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers))
      if (value !== undefined) headers.set(key, String(value))
    // Feathers would let it replace the method that was checked
    headers.delete('x-service-method')
    request = new Request(new URL(`http://${req.headers.host}${req.url}`), {
      method: req.method,
      headers,
      body: req.method === 'POST' ? await readBody(req) : undefined
    })
  } catch {
    res.writeHead(400).end('Invalid request')
    return
  }
  const response = await handle(request)
  res.statusCode = response.status
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('referrer-policy', 'no-referrer')
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value)
  })
  const cookies = response.headers.getSetCookie()
  if (cookies.length > 0) res.setHeader('set-cookie', cookies)
  if (!response.body || req.method === 'HEAD') {
    await response.body?.cancel()
    res.end()
    return
  }
  res.flushHeaders()
  await pipeline(Readable.fromWeb(response.body as any), res)
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 65_536) throw new Error('The request is too long')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
