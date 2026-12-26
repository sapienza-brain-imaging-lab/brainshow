import { hashKey, QueryClient, QueryObserver } from '@tanstack/query-core'
import {
  type BrainFileData,
  getFile,
  getFileKey,
  type LoadBrainFileOptions,
  type LoadingProgress,
  type Metadata,
  type Query
} from '#/core'
import { getLoadingProgress } from '#/core/progress'
import {
  BrainImage,
  BrainRegion,
  type FirstOptions,
  type ImageLoadHook,
  type ImageOptions
} from '#/images'
import { BrainMesh, type MeshOptions } from '#/meshes'
import { Fetcher, type Headers } from './fetch'
import { createLoaders } from './loaders'
import { type BrainshowPlugin, findLoader } from './plugins'
import { Downloads } from './progress'

export interface BrainshowClientOptions {
  /** Added before the address of each file */
  readonly baseUrl?: string
  /** Sent with each request: they are read each time, so they can change */
  readonly headers?: Headers
  /** The formats that can be read: the first plugins are tried first */
  readonly plugins: readonly BrainshowPlugin[]
  /** Called in this order, each with the options given by the previous one */
  readonly imageLoadHooks?: readonly ImageLoadHook[]
}

/** Opens images and meshes, and keeps in memory those that are loaded */
export interface BrainshowClient {
  /**
   * The image is only loaded when it is used. A file that is opened again is
   * the same image: to show it in another layer, `clone()` it.
   */
  openImage(options: LoadBrainFileOptions & ImageOptions): BrainImage
  openMesh(options: LoadBrainFileOptions & MeshOptions): BrainMesh
  /**
   * An empty region, defined where an image is, which must have been loaded. It
   * only is in memory.
   */
  createRegion(like: BrainImage): BrainRegion
  /** How much has been loaded of some images or meshes, all together */
  getProgress(queries: readonly Query<any>[]): LoadingProgress
  /** Gives the function that stops calling the listener */
  subscribeToProgress(listener: () => void): () => void
}

/** Two clients share nothing, even if they open the same files */
export function createBrainshowClient(
  options: BrainshowClientOptions
): BrainshowClient {
  return new BrainshowClientImpl(options)
}

/** With what is only used inside this package */
export class BrainshowClientImpl implements BrainshowClient {
  readonly queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        structuralSharing: false,
        networkMode: 'offlineFirst',
        // Wrong options are not a problem of the network
        retry: (count, { name }) => count < 3 && name !== 'RenderOptionsError',
        staleTime: 1000 * 60 * 60 * 24 // 24 hours
      }
    }
  })
  readonly imageLoadHooks: readonly ImageLoadHook[]
  private readonly plugins: readonly BrainshowPlugin[]
  private readonly downloads = new Downloads()
  private readonly fetcher: Fetcher
  /** For each dependent query in the cache, how to stop keeping its parent */
  private readonly keptParents = new Map<string, () => void>()
  /**
   * The same file can be opened more than once, but it is only loaded by one of
   * its images: the metadata found there belong to all of them
   */
  private readonly metadata = new Map<string, Metadata>()
  /** For the same reason, all of them have the same options */
  private readonly firstOptions = new Map<string, FirstOptions>()
  private numRegions = 0

  constructor({
    baseUrl = '',
    headers = {},
    plugins,
    imageLoadHooks = []
  }: BrainshowClientOptions) {
    this.plugins = [...plugins]
    this.imageLoadHooks = [...imageLoadHooks]
    this.fetcher = new Fetcher(baseUrl, headers, this.downloads)
    this.queryClient.getQueryCache().subscribe(({ type, query }) => {
      if (type !== 'removed') return
      this.keptParents.get(query.queryHash)?.()
      this.keptParents.delete(query.queryHash)
    })
  }

  openImage(options: LoadBrainFileOptions & ImageOptions) {
    return BrainImage.open(this, options)
  }

  openMesh(options: LoadBrainFileOptions & MeshOptions) {
    return BrainMesh.open(this, options)
  }

  createRegion(like: BrainImage) {
    return new BrainRegion(this, like, ++this.numRegions)
  }

  getProgress(queries: readonly Query<any>[]) {
    return getLoadingProgress(queries, this.downloads)
  }

  subscribeToProgress(listener: () => void) {
    const unsubscribe = [
      this.downloads.subscribe(listener),
      // Later, as components can start loading while React renders them
      this.queryClient.getQueryCache().subscribe(() => this.downloads.notify())
    ]
    return () => {
      for (const stop of unsubscribe) stop()
    }
  }

  getFile(options: LoadBrainFileOptions) {
    const key = getFileKey(options)
    if (!this.metadata.has(key)) this.metadata.set(key, {})
    return getFile(options, this.metadata.get(key)!)
  }

  getFirstOptions(file: BrainFileData) {
    const key = getFileKey(file)
    let first = this.firstOptions.get(key)
    if (!first) {
      first = {}
      this.firstOptions.set(key, first)
    }
    return first
  }

  getImageLoader(file: BrainFileData) {
    return findLoader(
      file,
      this.plugins.map(({ openImage }) => openImage)
    )
  }

  getMeshLoader(file: BrainFileData) {
    return findLoader(
      file,
      this.plugins.map(({ openMesh }) => openMesh)
    )
  }

  createLoaders(signal: AbortSignal) {
    return createLoaders(this.fetcher, signal)
  }

  /**
   * Components only observe the dependent query: after some minutes, its parent
   * would be removed from the cache, even if the data are still shown
   */
  keepParent(query: Query<any>, parent: Query<any>) {
    const hash = hashKey(query.queryParams.queryKey)
    if (this.keptParents.has(hash)) return
    const observer = new QueryObserver(this.queryClient, {
      ...parent.queryParams,
      enabled: false
    })
    this.keptParents.set(
      hash,
      observer.subscribe(() => {})
    )
  }
}
