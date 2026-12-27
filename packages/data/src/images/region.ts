import type { BrainshowClientImpl } from '#/client/client'
import type { Hemisphere, VoxelArray } from '#/core'
import { createFile, type ExportedFile } from '#/export'
import type { BrainPosition } from '#/meshes'
import {
  type Basin,
  type BasinFilters,
  filterBasins,
  findBasins,
  type MapGeometry,
  measureBasins
} from './basins'
import { BrainImage, type BrainImageData } from './image'
import { getLabel } from './place'
import { type BrainValue, ImageDataType, type ImageGrid } from './types'

/** Some voxels of the volume or, with a hemisphere, some vertices */
export type RegionElements = {
  readonly hemisphere?: Hemisphere
  readonly indices: readonly number[]
}

/** With what a map has there, in the same order */
export type RegionValues = RegionElements & {
  readonly values: readonly number[]
}

/** The voxel or the vertex where a value was found */
export function getElement(value: BrainValue): RegionElements {
  if (value.type === 'surface')
    return { hemisphere: value.mesh.hemisphere, indices: [value.vertex] }
  const [x, y, z] = value.voxel
  const [nx, ny] = value.map.data.dimensions
  return { indices: [x + (y + z * ny) * nx] }
}

/**
 * The cluster that contains a value, among those that survive the thresholds.
 * Without a height threshold, it is the whole map.
 */
export function getCluster(value: BrainValue): RegionValues | undefined {
  const { hemisphere, indices } = getElement(value)
  const labels = value.map.clusterization?.labels
  const cluster = labels?.[indices[0]!]
  if (!labels || !cluster) return
  const found: number[] = []
  for (let i = 0; i < labels.length; i++)
    if (labels[i] === cluster) found.push(i)
  const { values } = value.map.data
  return {
    hemisphere,
    indices: found,
    values: found.map((index) => values[index]!)
  }
}

/** A map and, if it is on a surface, its mesh: any of its values is enough */
export type MapSource =
  | Pick<Extract<BrainValue, { type: 'volume' }>, 'type' | 'map'>
  | Pick<Extract<BrainValue, { type: 'surface' }>, 'type' | 'map' | 'mesh'>

/** Some of the voxels, or of the vertices, of a map */
export type MapElements = MapSource & { readonly indices: readonly number[] }

function getGeometry(source: MapSource): MapGeometry {
  if (source.type === 'surface') {
    const { mesh, map } = source
    return {
      visitNeighbors: mesh.getNeighbors(map.data.values),
      findNear: (vertex, distance) => mesh.findNear(vertex, distance)
    }
  }
  const { data } = source.map
  const locate = (index: number) => data.vox2mm(data.getVoxel(index))
  return {
    visitNeighbors: data.getNeighbors(),
    findNear(index, distance) {
      const [x, y, z] = locate(index)
      return (other) => {
        const [a, b, c] = locate(other)
        return Math.hypot(a - x, b - y, c - z) < distance
      }
    }
  }
}

/**
 * The part of a cluster around one of its peaks, by watershed: the basin that
 * contains a value, after joining those that do not pass the filters. Basins have
 * no borders between them: together, they are the whole cluster.
 */
export function getBasin(
  value: BrainValue,
  filters: BasinFilters = {}
): RegionValues | undefined {
  const cluster = getCluster(value)
  if (!cluster) return
  const { values } = value.map.data
  const geometry = getGeometry(value)
  const basins = filterBasins(
    findBasins(cluster.indices, values, geometry.visitNeighbors),
    values,
    geometry,
    filters
  )
  const basin = basins.get(getElement(value).indices[0]!)
  const indices = cluster.indices.filter((index) => basins.get(index) === basin)
  return { ...cluster, indices, values: indices.map((index) => values[index]!) }
}

/** A cluster that survives the thresholds, and its basins: see getBasin() */
export type MapCluster = {
  readonly source: MapSource
  /** In the clusterization of the map */
  readonly label: number
  /** The highest value */
  readonly peak: number
  /** From the one with the highest peak */
  readonly basins: readonly Basin[]
}

/** Those of all the maps of an image, from the one with the highest peak */
export const getClusters = (
  data: BrainImageData,
  filters?: BasinFilters
): MapCluster[] =>
  getSources(data)
    .flatMap((source) => getMapClusters(source, filters))
    .sort((a, b) => b.peak - a.peak)

/** The volume, and the surfaces whose meshes are known */
function getSources({ image, volume, surface }: BrainImageData) {
  const sources: MapSource[] = volume ? [{ type: 'volume', map: volume }] : []
  for (const side of ['L', 'R'] as const) {
    const map = surface[side]
    const mesh = image.getMesh(side)
    if (map && mesh) sources.push({ type: 'surface', map, mesh })
  }
  return sources
}

/**
 * What is in the regions of an image: all that a map shows, except for zeros, or
 * the area of an atlas at a position, on one side
 */
export function getRegionElements(
  data: BrainImageData,
  position?: BrainPosition
): MapElements[] {
  const select = (
    source: MapSource,
    isInside: (value: number) => boolean
  ): MapElements => {
    const { values } = source.map.data
    const indices: number[] = []
    for (let i = 0; i < values.length; i++)
      if (isInside(values[i]!)) indices.push(i)
    return { ...source, indices }
  }
  if (!data.render.atlas)
    return getSources(data).map((source) =>
      select(source, (value) => Number.isFinite(value) && value !== 0)
    )
  const found = position && data.getValueAt(position)
  if (!getLabel(found)) return []
  return [select(found!, (value) => value === found!.value)]
}

/**
 * The numbers, from 1, of the cluster and of the basin where a value is. Basins
 * are counted from those of the first cluster.
 */
export function findCluster(
  clusters: readonly MapCluster[],
  value: BrainValue
) {
  const { indices } = getElement(value)
  const { data, clusterization } = value.map
  const label = clusterization?.labels[indices[0]!]
  const found = clusters.findIndex(
    (cluster) => cluster.label === label && cluster.source.map.data === data
  )
  if (found < 0) return
  const before = clusters
    .slice(0, found)
    .reduce((count, { basins }) => count + basins.length, 0)
  const own = clusters[found]!.basins.findIndex((basin) =>
    basin.indices.includes(indices[0]!)
  )
  return { cluster: found + 1, basin: before + own + 1 }
}

function getMapClusters(
  source: MapSource,
  filters: BasinFilters = {}
): MapCluster[] {
  const { clusterization, data } = source.map
  if (!clusterization) return []
  const { labels, count } = clusterization
  const clusters = Array.from({ length: count }, (): number[] => [])
  for (let i = 0; i < labels.length; i++)
    if (labels[i]) clusters[labels[i]! - 1]!.push(i)
  const geometry = getGeometry(source)
  const { values } = data
  return clusters.map((indices, i) => ({
    source,
    label: i + 1,
    peak: indices.reduce((max, j) => Math.max(max, values[j]!), -Infinity),
    basins: measureBasins(
      findBasins(indices, values, geometry.visitNeighbors),
      values,
      geometry,
      filters
    ).sort((a, b) => values[b.peak]! - values[a.peak]!)
  }))
}

/**
 * A region that can be modified, without a file. Its image is a map with the
 * values of what has been put in the region, and NaN elsewhere. It is to be used
 * like all the others: its clones also follow the changes.
 */
export class BrainRegion {
  readonly image: BrainImage
  private readonly grid: ImageGrid
  private readonly maps: { [P in Hemisphere | 'volume']?: Float32Array } = {}

  constructor(
    client: BrainshowClientImpl,
    private readonly like: BrainImage,
    id: number
  ) {
    const { grid } = like
    if (!grid) throw new Error(`${like.file.name} has not been loaded`)
    this.grid = grid
    const createMap = (key: Hemisphere | 'volume', size: number) => {
      const values = new Float32Array(size).fill(Number.NaN)
      this.maps[key] = values
      return {
        loadData: async (_frame: number, output?: VoxelArray) => {
          output?.set(values)
          return output ?? values.slice()
        }
      }
    }
    const { volume, surface } = grid
    const { L, R } = surface
    const createSurface = (hemisphere: Hemisphere, numVertices: number) => ({
      [hemisphere]: { numVertices, ...createMap(hemisphere, numVertices) }
    })
    const { space, topology } = like.file
    this.image = BrainImage.create(
      client,
      { url: `region:${id}`, name: `region-${id}.memory`, space, topology },
      {
        dataType: ImageDataType.FLOAT32,
        numFrames: 1,
        volume: volume && {
          dims: volume.dims,
          pixdims: volume.pixdims,
          affine: volume.affine,
          ...createMap(
            'volume',
            volume.dims.reduce((a, b) => a * b)
          )
        },
        surface: {
          ...(L && createSurface('L', L.numVertices)),
          ...(R && createSurface('R', R.numVertices))
        }
      }
    )
  }

  /** Whether the voxels and the vertices of an image are the same as here */
  isLike(image: BrainImage) {
    const { file, grid } = image
    if (!grid) return false
    const { volume, surface } = this.grid
    const isSame = (a?: readonly number[], b?: readonly number[]) =>
      a?.length === b?.length && !!a?.every((value, i) => value === b![i])
    return (
      file.space === this.like.file.space &&
      file.topology === this.like.file.topology &&
      (['L', 'R'] as const).every(
        (h) => surface[h]?.numVertices === grid.surface[h]?.numVertices
      ) &&
      (volume && grid.volume
        ? isSame(volume.dims, grid.volume.dims) &&
          isSame(volume.affine, grid.volume.affine)
        : !volume && !grid.volume)
    )
  }

  /** Whether all of these are in the region */
  has({ hemisphere, indices }: RegionElements) {
    const map = this.maps[hemisphere ?? 'volume']
    return !!map && indices.every((index) => !Number.isNaN(map[index]))
  }

  /** Those that already are in the region take the new values */
  add(elements: RegionValues) {
    const { indices, values } = elements
    const map = this.getMap(elements)
    for (const [i, index] of indices.entries()) map[index] = values[i]!
    this.image.reloadValues()
  }

  remove(elements: RegionElements) {
    const map = this.getMap(elements)
    for (const index of elements.indices) map[index] = Number.NaN
    this.image.reloadValues()
  }

  /** The region becomes what is given */
  replace(elements: RegionValues) {
    for (const map of Object.values(this.maps)) map.fill(Number.NaN)
    this.add(elements)
  }

  /**
   * As NIfTI if there only are voxels, otherwise as CIFTI. A clone of the image
   * can be given, if its threshold hides something.
   */
  export(name: string, image = this.image): ExportedFile {
    const { volume, L, R } = image.getShownValues()
    const isOnSurface = [L, R].some((map) => map?.some(Number.isFinite))
    return createFile(
      this.grid,
      isOnSurface || !volume ? { volume, L, R } : { volume },
      { name, space: this.like.file.space }
    )
  }

  private getMap({ hemisphere }: RegionElements) {
    const map = this.maps[hemisphere ?? 'volume']
    if (!map) throw new Error('The region is not defined there')
    return map
  }
}
