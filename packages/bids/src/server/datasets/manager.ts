import { EventEmitter } from 'node:events'
import { realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { BadRequest, Conflict, NotFound, Unavailable } from 'feathers/errors'
import type { Knex } from 'knex'
import type {
  DatasetChange,
  MonitoredDataset,
  MonitoredDerivative
} from '../../shared'
import { checkRawDataset, type Recognizers, readDescription } from '../bids'
import { makeId } from '../ids'
import { logger } from '../logger'
import { DatasetWatcher, removeOtherDatasets } from './watcher'

type Entry = {
  path: string
  /** Given when starting the server, rather than added later */
  configured: boolean
  /** Missing if the dataset is not available */
  watcher?: DatasetWatcher
  error?: string
}

/** Milliseconds between the checks that all the folders still exist */
const checkInterval = 5000

/**
 * The root datasets that are being watched, with their derivatives: all those
 * inside "derivatives", which are part of the dataset, and those in other
 * folders, which can be added and removed. Changes made while running are kept in
 * the database, for the next start. Folders that no longer exist are forgotten.
 */
export class DatasetManager extends EventEmitter<{
  indexed: [DatasetChange]
  removed: [DatasetChange]
}> {
  private readonly entries = new Map<string, Entry>()
  private queue: Promise<unknown> = Promise.resolve()
  private closed = false
  private timer?: NodeJS.Timeout

  constructor(
    readonly db: Knex,
    /** Real paths of the datasets given when starting the server */
    readonly folders: string[],
    /** Throws an error if a root dataset must not be added */
    private readonly checkAccess: (folder: string) => Promise<void>,
    private readonly recognizers: Recognizers
  ) {
    super()
  }

  async start() {
    await this.forgetMissing()
    const added: { path: string }[] = await this.db('monitored').select('path')
    const paths = new Set([...this.folders, ...added.map(({ path }) => path)])
    for (const path of paths) {
      const configured = this.folders.includes(path)
      try {
        await this.watch(path, configured)
      } catch (error) {
        if (configured) throw error
        // E.g. a malformed description: it must not block the others
        const { message } = error as Error
        logger.warn(`Dataset not available: ${message}`)
        this.entries.set(datasetId(path), { path, configured, error: message })
      }
    }
    await this.forgetOthers()
    this.timer = setInterval(() => {
      this.forgetMissing().catch(logger.error)
    }, checkInterval)
    this.timer.unref()
  }

  /**
   * Removes the datasets and derivatives whose folder does not exist any more.
   * Those that exist, but cannot be read now, are kept.
   */
  async forgetMissing() {
    const isMissing = async () => {
      const paths = [...this.entries.values()].map(({ path }) => path)
      for (const table of ['monitored', 'linked'])
        for (const { path } of await this.db(table).select('path'))
          paths.push(path)
      return (await Promise.all(paths.map(exists))).includes(false)
    }
    // Without waiting for the changes in progress, if not needed
    if (this.closed || !(await isMissing())) return
    await this.enqueue(async () => {
      for (const [id, { path }] of [...this.entries])
        if (!(await exists(path))) await this.removeRoot(id)
      // Only on start: they are not among the entries yet
      for (const { path } of await this.db('monitored').select('path'))
        if (!(await exists(path))) await this.forgetRoot(path)
      for (const { path, root } of await this.db('linked').select()) {
        if (await exists(path)) continue
        logger.warn(`${path} does not exist any more`)
        if (this.entries.get(datasetId(root))?.watcher)
          await this.removeByName(datasetId(root), basename(path))
        else await this.db('linked').where({ path }).delete()
      }
    })
  }

  list(): MonitoredDataset[] {
    return [...this.entries.keys()]
      .map((id) => this.describe(id))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  /**
   * Adds a root dataset with all its derivatives (or tries again, if it was not
   * available), or a derivative that is in another folder: this needs the ID of
   * its root. Returns the root.
   */
  add(folder: unknown, rootId?: unknown) {
    return this.enqueue(async () => {
      const { path, root, isDerivative } = await checkFolder(folder)
      if (root) {
        // Its subjects are those of that dataset
        if (rootId !== undefined && rootId !== datasetId(root))
          throw new BadRequest(
            `This is a derivative of ${root}: it cannot be added to another dataset`
          )
        if (this.entries.has(datasetId(root)))
          throw new Conflict(`${path} is already a part of its dataset`)
        throw new BadRequest(
          `This is a derivative of ${root}: add that dataset, with all its derivatives`
        )
      }
      if (rootId !== undefined) {
        if (!isDerivative)
          throw new BadRequest(
            `${path} is not a derivative, according to its dataset_description.json: it cannot be added to another dataset`
          )
        return this.addLink(rootId, path)
      }
      if (isDerivative)
        throw new BadRequest(
          'This is a derivative, but it is not inside the "derivatives" folder of its raw dataset: please specify which one it is'
        )
      const id = datasetId(path)
      const existing = this.entries.get(id)
      if (existing?.watcher)
        throw new Conflict(`${path} is already being monitored`)
      const configured = this.folders.includes(path)
      try {
        await checkRawDataset(path)
        if (!existing) await this.checkAccess(path)
        await this.watch(path, configured)
      } catch (error) {
        throw new BadRequest((error as Error).message)
      }
      if (!configured)
        await this.db('monitored').insert({ path }).onConflict('path').ignore()
      const dataset = this.describe(id)
      logger.info(`Added ${path}`)
      this.emit('indexed', { id, name: dataset.name })
      return dataset
    })
  }

  /** Stops monitoring a derivative of a root dataset, given its folder there */
  removeFrom(rootId: string, name: string) {
    return this.enqueue(() => this.removeByName(rootId, name))
  }

  /**
   * Stops monitoring a root dataset with all its derivatives, or a derivative
   * that is in another folder. Files are not touched.
   */
  remove(id: string): Promise<{ id: string; path: string }> {
    return this.enqueue(async () => {
      const entry = this.entries.get(id)
      if (!entry) return this.removeDerivative(id)
      await this.removeRoot(id)
      return { id, path: entry.path }
    })
  }

  /** Looks for changes in the files of a root dataset, as on start */
  async refresh(id: string) {
    await this.forgetMissing()
    const watcher = this.entries.get(id)?.watcher
    if (!watcher) throw new NotFound(`No dataset found for id '${id}'`)
    try {
      await watcher.refresh()
    } catch (error) {
      // Not only for administrators: the message would contain the folder
      logger.error(`Checking ${watcher.rootFolder}:`, error)
      throw new Unavailable('The files of this dataset cannot be read now')
    }
  }

  async close() {
    this.closed = true
    clearInterval(this.timer)
    await this.queue
    for (const { watcher } of this.entries.values()) await watcher?.close()
  }

  /** Adds a derivative that is not in the folder of its root */
  private async addLink(rootId: unknown, path: string) {
    const entry = this.entries.get(String(rootId))
    if (!entry?.watcher)
      throw new BadRequest('The raw dataset is not available')
    const { path: root, watcher } = entry
    const name = await this.checkLink(path)
    const links = await this.getLinks(root)
    if (watcher.derivatives.has(name) || links.has(name))
      throw new Conflict(
        `${watcher.name} already has a derivative whose folder is called ${name}`
      )
    await watcher.link(links.set(name, path))
    await this.db('linked').insert({ path, root })
    const id = datasetId(root)
    logger.info(`Added ${path} to ${root}`)
    this.emit('indexed', { id, name: watcher.name })
    return this.describe(id)
  }

  /** Returns the name of a derivative that is in another folder */
  private async checkLink(path: string) {
    const name = basename(path)
    // It becomes part of the paths, where "raw" is the root
    if (!/^[a-zA-Z0-9_-]+$/.test(name) || name === 'raw')
      throw new BadRequest(
        `The name of the folder, ${name}, can only contain letters, numbers, "-" and "_", and cannot be "raw"`
      )
    if (await this.db('linked').where({ path }).first())
      throw new Conflict(
        `${path} is already being monitored: to change its dataset, remove it first`
      )
    return name
  }

  /** Derivatives of a root that are in other folders, by name */
  private async getLinks(root: string): Promise<Map<string, string>> {
    const rows: { path: string }[] = await this.db('linked').where({ root })
    return new Map(rows.map(({ path }) => [basename(path), path]))
  }

  private async removeRoot(id: string) {
    const { path, watcher } = this.entries.get(id)!
    const { name } = this.describe(id)
    await watcher?.close()
    this.entries.delete(id)
    await this.forgetRoot(path)
    await this.forgetOthers()
    logger.info(`Removed ${path}`)
    this.emit('removed', { id, name })
  }

  private async forgetRoot(path: string) {
    await this.db('monitored').where({ path }).delete()
    await this.db('linked').where({ root: path }).delete()
  }

  private async removeDerivative(id: string) {
    for (const rootId of this.entries.keys()) {
      const derivative = this.describe(rootId).derivatives.find(
        (derivative) => derivative.id === id
      )
      if (!derivative) continue
      const { path } = derivative
      await this.removeByName(rootId, basename(path))
      return { id, path }
    }
    throw new NotFound(`No dataset found for id '${id}'`)
  }

  private async removeByName(rootId: string, name: string) {
    const { path: root, watcher } = this.entries.get(rootId) ?? {}
    if (!root || !watcher)
      throw new NotFound(`No dataset found for id '${rootId}'`)
    const links = await this.getLinks(root)
    const path = links.get(name)
    if (!path) {
      if (!watcher.derivatives.has(name))
        throw new NotFound(`This dataset has no derivative called ${name}`)
      throw new BadRequest(
        `${name} is in the folder of the dataset: it cannot be removed`
      )
    }
    links.delete(name)
    await watcher.link(links)
    await this.db('linked').where({ path }).delete()
    logger.info(`Removed ${name} from ${root}`)
    this.emit('indexed', { id: rootId, name: watcher.name })
  }

  private async watch(path: string, configured: boolean) {
    const watcher = new DatasetWatcher(
      this.db,
      path,
      await this.getLinks(path),
      this.recognizers
    )
    watcher.on('indexed', (change) => this.emit('indexed', change))
    try {
      await watcher.start()
    } catch (error) {
      await watcher.close()
      throw error
    }
    this.entries.set(watcher.id, { path, configured, watcher })
  }

  /** Removes from the index everything that is not being watched */
  private forgetOthers() {
    const available = [...this.entries].filter(([, { watcher }]) => watcher)
    return removeOtherDatasets(
      this.db,
      available.map(([id]) => id)
    )
  }

  private describe(id: string): MonitoredDataset {
    const { path, configured, watcher, error } = this.entries.get(id)!
    const name = watcher?.name ?? basename(path)
    const derivatives: MonitoredDerivative[] = []
    for (const [folder, name] of watcher?.derivatives ?? []) {
      const linked = watcher!.linked[folder]
      const derivativePath = linked ?? join(path, 'derivatives', folder)
      derivatives.push({
        id: datasetId(derivativePath),
        name,
        path: derivativePath,
        ...(linked && { external: true })
      })
    }
    for (const [name, folder] of watcher?.links ?? [])
      if (!watcher!.derivatives.has(name))
        derivatives.push({
          id: datasetId(folder),
          name,
          path: folder,
          external: true,
          error: missingDescription
        })
    return {
      id,
      name,
      path,
      configured,
      derivatives,
      ...(error && { error })
    }
  }

  /** Additions and removals are done one at a time */
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(() => {
      if (this.closed) throw new Error('The server is closing')
      return task()
    })
    this.queue = result.catch(() => {})
    return result
  }
}

const datasetId = (path: string) => makeId('dataset', path)

/** Whether there is a folder, or this cannot be known now */
const exists = (path: string) =>
  stat(path).then(
    (stats) => stats.isDirectory(),
    ({ code }) => code !== 'ENOENT' && code !== 'ENOTDIR'
  )

const missingDescription = 'dataset_description.json is missing or malformed'

/**
 * Returns the real path of a dataset and, if it is among its derivatives, of its
 * root. The position is the only reliable link between the two: those in the
 * description are optional, and often they are not local paths.
 */
async function checkFolder(folder: unknown) {
  const text = typeof folder === 'string' ? folder.trim() : ''
  if (!isAbsolute(text) || text.includes('\0'))
    throw new BadRequest('Please specify the full path of the dataset')
  const real = (path: string) =>
    realpath(path).catch(() => {
      throw new BadRequest(`${text} does not exist, or cannot be read`)
    })
  const path = await real(resolve(text))
  const description = await readDescription(path)
  const isDerivative = description?.raw === false
  if (description && basename(dirname(path)) === 'derivatives') {
    const root = dirname(dirname(path))
    // Without a dataset, "derivatives" is just the name of a folder
    if ((await readDescription(root))?.raw) return { path, root, isDerivative }
  }
  return { path, isDerivative }
}
