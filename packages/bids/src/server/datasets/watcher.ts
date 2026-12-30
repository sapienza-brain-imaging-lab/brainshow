import { EventEmitter } from 'node:events'
import { basename, join, relative } from 'node:path'
import type { Ignore } from 'ignore'
import type { Knex } from 'knex'
import Watcher from 'watcher'
import type { DatasetChange } from '../../shared'
import {
  checkRawDataset,
  isIgnored,
  type Links,
  type Recognizers,
  readDataset,
  readIgnore
} from '../bids'
import { syncTable, toRow } from '../database'
import { makeId } from '../ids'
import { logger } from '../logger'

/**
 * Keeps the database aligned with a dataset folder: the whole folder is
 * compared with the database on start, and after any change in the folder.
 */
export class DatasetWatcher extends EventEmitter<{ indexed: [DatasetChange] }> {
  readonly id: string
  name: string
  /** Monitored derivatives: names by folder */
  derivatives = new Map<string, string>()
  /** Folders of the derivatives that have been found elsewhere, by name */
  linked: Record<string, string> = {}
  private rules?: Ignore
  /** By folder: the root, and the derivatives that are elsewhere */
  private readonly watchers = new Map<string, Watcher>()
  private timer?: NodeJS.Timeout
  private running: Promise<void> = Promise.resolve()
  private refreshing?: Promise<void>
  private lastDuration = 0
  private closed = false

  constructor(
    readonly db: Knex,
    readonly rootFolder: string,
    /** Derivatives that are in other folders, by name */
    public links: Links,
    private readonly recognizers: Recognizers
  ) {
    super()
    this.id = makeId('dataset', rootFolder)
    this.name = basename(rootFolder)
  }

  async start() {
    await checkRawDataset(this.rootFolder)
    this.rules = await readIgnore(this.rootFolder, this.recognizers.codeFiles)
    logger.info(
      `Reading ${this.rootFolder}, which can take minutes if it is large`
    )
    // Watch before reading, so that no change can be missed
    this.watchFolders()
    await this.sync()
  }

  private watchFolders() {
    const folders = new Set([this.rootFolder, ...this.links.values()])
    for (const [folder, watcher] of this.watchers)
      if (!folders.has(folder)) {
        watcher.close()
        this.watchers.delete(folder)
      }
    for (const folder of folders) {
      if (this.watchers.has(folder)) continue
      const watcher = new Watcher(folder, {
        recursive: true,
        ignoreInitial: true,
        ignore: (path: string) => this.isIgnored(this.toRelative(folder, path))
      })
      watcher.on('all', (_event, path) => this.onChange(folder, path))
      watcher.on('error', (error) => logger.error(`Watching ${folder}:`, error))
      this.watchers.set(folder, watcher)
    }
  }

  /** The path in the dataset of a file that is in one of the watched folders */
  private toRelative(folder: string, path: string) {
    const relativePath = relative(folder, path)
    // A folder that contains it, e.g. when it is deleted
    if (relativePath.startsWith('..')) return relativePath
    for (const [name, linked] of this.links)
      if (linked === folder) return join('derivatives', name, relativePath)
    return relativePath
  }

  /**
   * Compares the folder with the database, as on start: changes made by other
   * computers in a network folder are not notified. The requests that arrive
   * while waiting for the previous check share the next one.
   */
  refresh(): Promise<void> {
    if (!this.refreshing) {
      this.refreshing = this.running.then(async () => {
        this.refreshing = undefined
        // If a disk is disconnected, the folder may look empty
        await checkRawDataset(this.rootFolder)
        await this.sync()
        this.emit('indexed', { id: this.id, name: this.name })
      })
      this.running = this.refreshing.catch(() => {})
    }
    return this.refreshing
  }

  /** Changes the derivatives that are in other folders, and updates the index */
  async link(links: Links) {
    const previous = this.links
    this.links = links
    this.watchFolders()
    await this.syncOr(() => {
      this.links = previous
      this.watchFolders()
    })
  }

  /** The change is undone if the index cannot be updated */
  private async syncOr(undo: () => void) {
    const result = this.running.then(() => this.sync())
    this.running = result.catch(() => {})
    try {
      await result
    } catch (error) {
      undo()
      throw error
    }
  }

  async close() {
    this.closed = true
    clearTimeout(this.timer)
    for (const watcher of this.watchers.values()) watcher.close()
    await this.running.catch(() => {})
  }

  private isIgnored(relativePath: string) {
    return (
      relativePath !== '' &&
      !relativePath.startsWith('..') &&
      !!this.rules &&
      isIgnored(this.rules, relativePath)
    )
  }

  private onChange(folder: string, path: string) {
    const relativePath = this.toRelative(folder, path)
    if (this.isIgnored(relativePath) || this.timer || this.closed) return
    // While many files are being copied, do not spend all the time indexing
    const delay = Math.max(500, 5 * this.lastDuration)
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.running = this.running
        .then(() => this.sync())
        .then(() => {
          this.emit('indexed', { id: this.id, name: this.name })
        })
        .catch((error) => logger.error(`Indexing ${this.rootFolder}:`, error))
    }, delay)
  }

  private async sync() {
    if (this.closed) return
    const startTime = performance.now()
    this.rules = await readIgnore(this.rootFolder, this.recognizers.codeFiles)
    const dataset = await readDataset(
      this.id,
      this.rootFolder,
      this.rules,
      this.links,
      this.recognizers
    )
    const { derivatives, descriptions, links } = dataset
    if (descriptions.raw) this.name = descriptions.raw.name
    const { id, name, rootFolder } = this

    const changes = await this.db.transaction(async (trx) => {
      await trx('datasets')
        .insert(
          toRow('datasets', {
            id,
            name,
            rootFolder,
            derivative: descriptions,
            links
          })
        )
        .onConflict('id')
        .merge()
      await syncTable(trx, 'subjects', id, dataset.subjects)
      await syncTable(trx, 'sessions', id, dataset.sessions)
      await syncTable(trx, 'tasks', id, dataset.tasks)
      await syncTable(trx, 'scans', id, dataset.scans)
      await syncTable(trx, 'results', id, dataset.results)
      return syncTable(trx, 'files', id, dataset.files)
    })
    this.derivatives = new Map(
      derivatives.map((folder) => [
        folder,
        descriptions[folder]?.name ?? folder
      ])
    )
    this.linked = links
    this.lastDuration = performance.now() - startTime
    logger.info(
      `${name}: ${dataset.files.length} files (+${changes.added} -${changes.removed}), ${dataset.scans.length} scans, ${dataset.subjects.length} subjects, in ${Math.round(this.lastDuration)} ms`
    )
  }
}

/** Forgets the datasets that are not served any more */
export function removeOtherDatasets(db: Knex, ids: string[]) {
  return db.transaction(async (trx) => {
    await trx('datasets').whereNotIn('id', ids).delete()
    for (const table of [
      'subjects',
      'sessions',
      'tasks',
      'files',
      'scans',
      'results'
    ])
      await trx(table).whereNotIn('datasetId', ids).delete()
  })
}
