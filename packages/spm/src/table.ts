import {
  type Basin,
  type BasinFilters,
  type BrainImageData,
  type BrainMap,
  type BrainValue,
  findCluster,
  getClusters,
  getPlace,
  type Place
} from '@brainshow/data'
import type { Spm } from './thresholder'
import type { ClusterStat, PeakStat } from './types'

/** Rows are numbered from 1, in each list */
export type PeakRow = Place &
  Omit<PeakStat, 'cluster'> &
  Pick<Basin, 'depth' | 'volume'> & {
    /** Of its basin, as the depth and the volume */
    readonly size: number
    /** The row of its cluster */
    readonly cluster: number
  }

/** The value and its Z are those of the highest peak */
export type ClusterRow = Place &
  Omit<ClusterStat, 'index'> &
  Pick<PeakStat, 'stat' | 'Z'> & {
    readonly numPeaks: number
    /** The row of the highest peak */
    readonly mainPeak: number
  }

/** The rows of what is at a point: a peak is everywhere in its basin */
export type RowNumbers = { cluster: number; peak: number }

export type StatsTable = {
  /** From the one with the highest peak */
  readonly clusters: readonly ClusterRow[]
  /** By cluster, from the highest one: only those with a basin of their own */
  readonly peaks: readonly PeakRow[]
  /** For a value of the same image, with the same thresholds */
  find(value: BrainValue): RowNumbers | undefined
}

/**
 * The clusters of all the maps of an image, and their peaks: those that do not
 * pass the filters are joined to the others. An atlas can tell where they are.
 */
export async function createStatsTable(
  data: BrainImageData,
  filters?: BasinFilters,
  atlas?: BrainImageData
): Promise<StatsTable | undefined> {
  const found = getClusters(data, filters)
  const maps = new Set<BrainMap>(found.map(({ source }) => source.map))
  const statistics = new Map(
    await Promise.all(
      [...maps].map(
        async (map) => [map, await (map as BrainMap & Spm).stats()] as const
      )
    )
  )
  const clusters: ClusterRow[] = []
  const peaks: PeakRow[] = []
  for (const { source, label, basins } of found) {
    const stats = statistics.get(source.map)
    if (!stats) return
    const { index: _, ...cluster } = stats.clusterStats.find(
      ({ index }) => index === label
    )!
    const number = clusters.length + 1
    const mainPeak = peaks.length + 1
    for (const { peak, indices, depth, volume } of basins)
      peaks.push({
        ...getPlace(source, peak, atlas),
        ...stats.peakStats.find(({ index }) => index === peak)!,
        cluster: number,
        size: indices.length,
        depth,
        volume
      })
    const main = peaks[mainPeak - 1]!
    clusters.push({
      ...cluster,
      stat: main.stat,
      Z: main.Z,
      structure: main.structure,
      name: main.name,
      point: main.point,
      position: main.position,
      numPeaks: basins.length,
      mainPeak
    })
  }
  return {
    clusters,
    peaks,
    find(value) {
      const numbers = findCluster(found, value)
      return numbers && { cluster: numbers.cluster, peak: numbers.basin }
    }
  }
}
