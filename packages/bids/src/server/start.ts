import { realpath } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { AccessControl } from './access/control'
import { Guard } from './access/guard'
import type { CreatePlugin } from './access/types'
import { openDatabase } from './database'
import { DatasetManager } from './datasets/manager'
import {
  addServices,
  type CreateExtension,
  createExtensions
} from './extensions'
import { parsePublicUrl, reserved } from './http/public-url'
import { createHttpServer } from './http/server'
import { logger } from './logger'
import { createApp } from './services'
import { DatasetService } from './services/datasets'

export type ServerOptions = {
  /** Folders of the (raw) datasets; others can be added while running */
  folders?: string[]
  /** Nobody can add or remove datasets and derivatives */
  readOnly?: boolean
  /** SQLite file, or ":memory:" */
  database: string
  host?: string
  port?: number
  /** Unix socket to listen on, instead of host and port: only its owner can use it */
  socket?: string
  /**
   * Folder containing the web interface. For several ones, their folders by
   * name: each is then published in "/name"
   */
  ui?: string | Record<string, string>
  /**
   * Address of this server seen by the browser; it can include a folder. Without
   * it, the server only listens to local connections.
   */
  publicUrl?: string
  /**
   * They decide who can see each dataset, and who can add and remove them.
   * Without any, everybody can do it: if there is a public address, the server
   * must then be read-only
   */
  plugins?: CreatePlugin[]
  /** They add other services, and recognize the results of analyses */
  extensions?: CreateExtension[]
  /**
   * Address of an app that shows the images, for the other interfaces: they add
   * "?dataset=<id>" and, for a scan, "&image=<id>". It can be relative to theirs
   */
  viewerUrl?: string
}

const loopback = ['127.0.0.1', '::1', 'localhost']

export async function startServer(options: ServerOptions) {
  const {
    database,
    publicUrl,
    viewerUrl,
    readOnly = false,
    host = '127.0.0.1',
    port = 3030,
    socket
  } = options
  const isLocal = publicUrl === undefined
  if (isLocal && !socket && !loopback.includes(host))
    throw new Error(
      `Without a public URL, the server cannot listen on ${host}: set the URL, or use an SSH tunnel to 127.0.0.1`
    )
  // Otherwise, everybody could publish all the datasets of this machine
  if (!isLocal && !options.plugins?.length && !readOnly)
    throw new Error(
      'Without plugins, all the datasets of a public server can be seen by everybody: it must be read-only (--read-only). To choose who can see them, add a plugin (--plugin users)'
    )
  const ui = getInterfaces(options.ui)
  const folders = new Set(
    await Promise.all((options.folders ?? []).map((folder) => realpath(folder)))
  )
  const basePath = isLocal ? undefined : parsePublicUrl(publicUrl).basePath
  const getFolders = async () => {
    const rows = await db('datasets').select('rootFolder')
    return rows.map(({ rootFolder }) => rootFolder as string)
  }
  const plugins = await Promise.all(
    (options.plugins ?? []).map((create) => create({ publicUrl, getFolders }))
  )

  const db = await openDatabase(database)
  const control = new AccessControl(db, plugins, isLocal)
  const datasets = new DatasetService(db, control, readOnly)
  const extensions = await createExtensions(
    db,
    datasets,
    options.extensions ?? []
  )
  const extensionNames = extensions.map(({ name }) => name)
  const resultTypes = new Map(
    extensions.flatMap(({ name, results }) =>
      results ? [[name, results]] : []
    )
  )
  const guard = new Guard({
    control,
    readOnly,
    viewerUrl,
    extensions: extensionNames
  })
  const manager = new DatasetManager(
    db,
    [...folders],
    (path) => control.checkVisible(path),
    {
      resultTypes,
      codeFiles: extensions.flatMap(({ codeFiles = [] }) => codeFiles),
      getProject: (derivative, files) =>
        extensions
          .map((extension) => extension.getProject?.(derivative, files))
          .find((project) => project !== undefined)
    }
  )
  const { app, events } = createApp(
    db,
    manager,
    control,
    guard,
    datasets,
    resultTypes
  )
  addServices(app, extensions)
  await app.setup()
  const server = createHttpServer({
    app,
    guard,
    ui,
    basePath,
    extensions: extensionNames,
    // Reverse proxies often replace the name of the host
    allowedHosts: isLocal ? ['localhost', '127.0.0.1', '[::1]'] : undefined
  })

  const close = async () => {
    server.closeAllConnections()
    if (server.listening) await new Promise((resolve) => server.close(resolve))
    await manager.close()
    await db.destroy()
  }

  try {
    await manager.start()
    // Tells at once which datasets cannot be seen
    for (const { path } of manager.list()) await control.getRules(path)
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      if (!socket) {
        server.listen(port, host, resolve)
        return
      }
      const mask = process.umask(0o177)
      try {
        server.listen(socket, resolve)
      } finally {
        process.umask(mask)
      }
    })
  } catch (error) {
    await close()
    throw error
  }

  const actualPort = socket ? undefined : (server.address() as AddressInfo).port
  logger.info(
    `Listening on ${socket ?? `${host}:${actualPort}`}, ${
      isLocal ? 'only for local users' : `as ${publicUrl}`
    }, ${
      plugins.length > 0
        ? `with plugins: ${plugins.map(({ name }) => name).join(', ')}`
        : 'showing all data to everybody'
    }`
  )
  return { app, events, manager, port: actualPort, close }
}

function getInterfaces(ui: ServerOptions['ui']) {
  if (ui === undefined) return new Map<string, string>()
  if (typeof ui === 'string') return new Map([['', ui]])
  return new Map(
    Object.entries(ui).map(([name, folder]) => {
      if (!/^[\w-]+$/.test(name) || reserved.includes(name))
        throw new Error(`Invalid name of the web interface: ${name}`)
      return [`/${name}`, folder]
    })
  )
}
