import type { DownloadProgress, Downloads } from '#/client/progress'
import type { Query } from './query'

/**
 * - waiting: nothing has been requested yet
 * - downloading: from the server
 * - processing: reading the file, and computing thresholds and clusters
 */
export type LoadingPhase =
  'waiting' | 'downloading' | 'processing' | 'done' | 'error'

export interface LoadingProgress {
  readonly phase: LoadingPhase
  /** Bytes, after the decompression */
  readonly received: number
  /** Bytes of all the files; missing until the size of each one is known */
  readonly total?: number
}

/** How much has been loaded of some images or meshes, all together */
export function getLoadingProgress(
  queries: readonly Query<any>[],
  allDownloads: Downloads
): LoadingProgress {
  const urls = [...new Set(queries.flatMap(({ urls }) => urls))]
  const downloads = urls.map((url) => allDownloads.get(url))
  const received = downloads.reduce((sum, d) => sum + (d?.received ?? 0), 0)
  const total = downloads.every((d) => d?.total !== undefined)
    ? downloads.reduce((sum, d) => sum + d!.total!, 0)
    : undefined
  return { phase: getPhase(queries, downloads), received, total }
}

function getPhase(
  queries: readonly Query<any>[],
  downloads: (DownloadProgress | undefined)[]
): LoadingPhase {
  if (queries.some((query) => !query.loaded && query.state === 'error'))
    return 'error'
  if (queries.every(({ loaded }) => loaded)) return 'done'
  if (downloads.some((download) => download && !download.isDone))
    return 'downloading'
  return downloads.length > 0 && downloads.every((download) => download?.isDone)
    ? 'processing'
    : 'waiting'
}
