import type { VisitNeighbors } from './clusters'

/** Those that are missing, or zero, have no effect */
export interface BasinFilters {
  /** In mm; on surfaces, along their edges */
  readonly minPeakDistance?: number
  /** The number of voxels or vertices */
  readonly minSize?: number
  /** From the peak to the highest point where another basin starts */
  readonly minDepth?: number
  /** The sum of the values above that point, minus its value */
  readonly minVolume?: number
}

/** Where the values of a map are */
export interface MapGeometry {
  readonly visitNeighbors: VisitNeighbors
  /** Which elements are closer to one of them than a distance in mm */
  findNear(index: number, distance: number): (other: number) => boolean
}

/**
 * Divides some voxels or vertices into basins, one for each peak: from each of
 * them, always moving to the neighbor with the highest value leads to the peak of
 * its basin. Neighbors with the same value are a single peak, or slope. Gives the
 * basin of each index, as the index of its peak.
 */
export function findBasins(
  indices: readonly number[],
  values: ArrayLike<number>,
  visitNeighbors: VisitNeighbors
) {
  const basins = new Map<number, number>()
  const isIncluded = new Set(indices)
  // Whatever is higher already has a basin
  const sorted = [...indices].sort((a, b) => values[b]! - values[a]! || a - b)

  /** Extends a basin to the neighbors with the same value */
  const spread = (level: number[]) => {
    for (const index of level)
      visitNeighbors(index, (next) => {
        if (!isIncluded.has(next) || basins.has(next)) return
        if (values[next] !== values[index]) return
        basins.set(next, basins.get(index)!)
        level.push(next)
      })
  }

  for (let start = 0; start < sorted.length; ) {
    const value = values[sorted[start]!]!
    let end = start
    while (end < sorted.length && values[sorted[end]!] === value) end++
    const level = sorted.slice(start, end)
    const slope: number[] = []
    for (const index of level) {
      let highest: number | undefined
      visitNeighbors(index, (next) => {
        if (!isIncluded.has(next) || !(values[next]! > value)) return
        if (highest === undefined || values[next]! > values[highest]!)
          highest = next
      })
      if (highest === undefined) continue
      basins.set(index, basins.get(highest)!)
      slope.push(index)
    }
    spread(slope)
    for (const index of level) {
      if (basins.has(index)) continue
      basins.set(index, index)
      spread([index])
    }
    start = end
  }
  return basins
}

/** The part of a cluster around one of its peaks */
export interface Basin {
  readonly peak: number
  readonly indices: readonly number[]
  /**
   * From the peak to the highest point on the way to another basin or, if there
   * is none, to just below the lowest value
   */
  readonly depth: number
  /** The sum of the values above that point, minus its value */
  readonly volume: number
}

type OpenBasin = {
  peak: number
  indices: number[]
  /** The highest point on the way to each of the adjacent basins */
  passes: Map<OpenBasin, number>
}

/** The basins of findBasins(), measured after joining those that do not pass */
export function measureBasins(
  basins: ReadonlyMap<number, number>,
  values: ArrayLike<number>,
  geometry: MapGeometry,
  filters: BasinFilters
): Basin[] {
  return joinBasins(basins, values, geometry, filters).map((basin) => {
    const { peak, indices } = basin
    const pass = basin.passes.size
      ? getPass(basin)
      : indices.reduce((min, i) => Math.min(min, values[i]!), Infinity) - 1e-5
    const depth = values[peak]! - pass
    return { peak, indices, depth, volume: getVolume(basin, values, pass) }
  })
}

/** The basin of each index, as the index of its peak, after joining them */
export function filterBasins(
  basins: ReadonlyMap<number, number>,
  values: ArrayLike<number>,
  geometry: MapGeometry,
  filters: BasinFilters
) {
  const result = new Map<number, number>()
  for (const { peak, indices } of joinBasins(basins, values, geometry, filters))
    for (const index of indices) result.set(index, peak)
  return result
}

const getPass = ({ passes }: OpenBasin) => Math.max(...passes.values())

const getVolume = (
  { indices }: OpenBasin,
  values: ArrayLike<number>,
  pass: number
) => indices.reduce((sum, index) => sum + Math.max(values[index]! - pass, 0), 0)

/**
 * Joins the basins that do not pass the filters to others, in this order:
 * - those whose peak is too close to a higher one, to the basin of the latter;
 * - those that are too small, then too shallow, then of a too low volume, to the
 *   adjacent one with the highest pass. The lowest ones are the first, and the
 *   others are measured again after joining them. If there are none next to it, a
 *   basin remains as it is.
 */
function joinBasins(
  basins: ReadonlyMap<number, number>,
  values: ArrayLike<number>,
  { visitNeighbors, findNear }: MapGeometry,
  { minPeakDistance = 0, minSize, minDepth, minVolume }: BasinFilters
) {
  const found = new Map<number, OpenBasin>()
  for (const [index, peak] of basins) {
    const basin = found.get(peak)
    if (basin) basin.indices.push(index)
    else found.set(peak, { peak, indices: [index], passes: new Map() })
  }
  for (const [index, peak] of basins) {
    const { passes } = found.get(peak)!
    visitNeighbors(index, (next) => {
      const other = basins.get(next)
      if (other === undefined || other === peak) return
      const basin = found.get(other)!
      const pass = Math.min(values[index]!, values[next]!)
      passes.set(basin, Math.max(passes.get(basin) ?? -Infinity, pass))
    })
  }

  const all = new Set(found.values())
  const join = (basin: OpenBasin, target: OpenBasin) => {
    for (const index of basin.indices) target.indices.push(index)
    for (const [other, pass] of basin.passes) {
      other.passes.delete(basin)
      if (other === target) continue
      const highest = Math.max(pass, target.passes.get(other) ?? -Infinity)
      target.passes.set(other, highest)
      other.passes.set(target, highest)
    }
    if (values[basin.peak]! > values[target.peak]!) target.peak = basin.peak
    all.delete(basin)
  }

  if (minPeakDistance > 0) {
    const sorted = [...all].sort(
      (a, b) => values[b.peak]! - values[a.peak]! || a.peak - b.peak
    )
    for (const [i, basin] of sorted.entries()) {
      if (!all.has(basin)) continue
      const isNear = findNear(basin.peak, minPeakDistance)
      for (const other of sorted.slice(i + 1))
        if (all.has(other) && isNear(other.peak)) join(other, basin)
    }
  }

  const joinLowest = (measure: (basin: OpenBasin) => number, min = 0) => {
    if (!(min > 0)) return
    const measures = new Map([...all].map((basin) => [basin, measure(basin)]))
    while (true) {
      let lowest: OpenBasin | undefined
      for (const [basin, value] of measures)
        if (
          value < min &&
          basin.passes.size > 0 &&
          (!lowest || value < measures.get(lowest)!)
        )
          lowest = basin
      if (!lowest) return
      const highest = getPass(lowest)
      const [target] = [...lowest.passes].find(([, pass]) => pass === highest)!
      join(lowest, target)
      measures.delete(lowest)
      measures.set(target, measure(target))
    }
  }
  joinLowest(({ indices }) => indices.length, minSize)
  joinLowest((basin) => values[basin.peak]! - getPass(basin), minDepth)
  joinLowest((basin) => getVolume(basin, values, getPass(basin)), minVolume)
  return [...all]
}
