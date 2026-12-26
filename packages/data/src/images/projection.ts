import {
  type AnyNumberArray,
  type BrainLocation,
  isLink,
  type VoxelArray
} from '#/core'
import type { BrainMeshData } from '#/meshes'
import type { BrainImageData } from './image'
import type { BrainMap, BrainMapData } from './map'
import { SurfaceData } from './surface'
import { ImageDataType } from './types'
import { VolumeData } from './volume'

/** What is needed to show a map: also one that comes from the other geometry */
export type ShownMap<T extends BrainMapData = BrainMapData> = Pick<
  BrainMap<T>,
  'image' | 'data' | 'render'
>

/**
 * The maps of an image that can be shown in the slices of a space: its volume,
 * if it is in that space, and its surfaces, if there are fiducial surfaces with
 * the same topology in that space.
 */
export function getVolumeMaps(
  { file, volume, surface, render }: BrainImageData,
  space: string,
  fiducials: readonly BrainMeshData[]
): ShownMap<VolumeData>[] {
  const maps: ShownMap<VolumeData>[] =
    volume && file.space === space ? [volume] : []
  for (const hemisphere of ['L', 'R'] as const) {
    const map = surface[hemisphere]
    const fiducial = findFiducial(fiducials, {
      space,
      topology: file.topology,
      hemisphere
    })
    if (map && fiducial && canChangeGeometry(render))
      maps.push(project(map, fiducial, toVolume))
  }
  return maps
}

/**
 * The map of an image that can be shown on a surface: the one with the same
 * topology or, if the image is only a volume, its values at the vertices of the
 * fiducial surface in the same space. The given ones prevail over that of the
 * mesh, which can be of somebody else, e.g. a flat template.
 */
export function getSurfaceMap(
  { file, volume, surface, render }: BrainImageData,
  mesh: BrainMeshData,
  fiducials: readonly BrainMeshData[]
): ShownMap<SurfaceData> | undefined {
  const { hemisphere, topology, numVertices } = mesh
  const map = surface[hemisphere]
  if (map && file.topology === topology)
    return map.data.dimensions[0] === numVertices ? map : undefined
  // Those of CIFTI files are only the structures that are not on the surface
  if (!volume || surface.L || surface.R || !canChangeGeometry(render)) return
  const fiducial = findFiducial([...fiducials, mesh.fiducial ?? mesh], {
    space: file.space,
    topology,
    hemisphere
  })
  return fiducial?.numVertices === numVertices
    ? project(volume, fiducial, toSurface)
    : undefined
}

const canChangeGeometry = (render: BrainImageData['render']) =>
  render.layer !== 'background' && render.bothGeometries

const findFiducial = (
  fiducials: readonly BrainMeshData[],
  wanted: Pick<BrainMeshData, 'space' | 'topology' | 'hemisphere'>
) =>
  fiducials.find(
    (mesh) => isLink(mesh, wanted) && mesh.hemisphere === wanted.hemisphere
  )

type Cache<K extends object, V> = WeakMap<K, WeakMap<BrainMeshData, V>>

function getCached<K extends object, V>(
  cache: Cache<K, V>,
  key: K,
  mesh: BrainMeshData,
  create: () => V
) {
  if (!cache.has(key)) cache.set(key, new WeakMap())
  const values = cache.get(key)!
  if (!values.has(mesh)) values.set(mesh, create())
  return values.get(mesh)!
}

/** Maps are replaced whenever they change: each one is only projected once */
const shownMaps: Cache<object, ShownMap<any>> = new WeakMap()
/** While their data are always the same object, with new values */
const projectedData: Cache<object, any> = new WeakMap()

type Projection<S extends BrainMapData, T extends BrainMapData> = {
  create(data: S, mesh: BrainMeshData): T
  /** Writes the current values */
  update(data: S, mesh: BrainMeshData, output: T): void
}

const project = <S extends BrainMapData, T extends BrainMapData>(
  map: BrainMap<S>,
  mesh: BrainMeshData,
  { create, update }: Projection<S, T>
): ShownMap<T> =>
  getCached(shownMaps, map, mesh, () => {
    const data: T = getCached(projectedData, map.data, mesh, () =>
      create(map.data, mesh)
    )
    update(map.data, mesh, data)
    // The colors are the same
    const { global_min, global_max, cal_min, cal_max } = map.data
    Object.assign(data, { global_min, global_max, cal_min, cal_max })
    return { image: map.image, render: map.render, data }
  })

const getColors = (data: BrainMapData) => ({
  colormapLabel: data.colormapLabel,
  colormapNegative: data.colormapNegative,
  colormapInvert: data.colormapInvert,
  cal_minNeg: data.cal_minNeg,
  cal_maxNeg: data.cal_maxNeg
})

const toSurface: Projection<VolumeData, SurfaceData> = {
  create: (data, { hemisphere, numVertices }) =>
    new SurfaceData(
      {
        ...getColors(data),
        dataType: ImageDataType.FLOAT32,
        surface: {
          [hemisphere]: { numVertices, loadData: noData }
        }
      },
      hemisphere
    ),
  update(data, { positions, numVertices }, output) {
    const values = output.values as AnyNumberArray
    for (let i = 0; i < numVertices; i++) {
      const point = [...positions.subarray(i * 3, i * 3 + 3)] as BrainLocation
      const voxel = data.mm2vox(point)
      values[i] = !voxel
        ? Number.NaN
        : // The average of two labels would be another one
          data.colormapLabel
          ? data.getValue(...voxel)
          : data.interpolate(point)
    }
  }
}

/** In mm: together, about the thickness of the cortex */
const depth = 1.5
/** Of the voxels, in mm */
const size = 1
/** Squared, in voxels */
const limit = (depth / size) ** 2

const toVolume: Projection<SurfaceData, VolumeData> = {
  create(data, mesh) {
    const { dims, origin } = getRibbon(mesh)
    const [x, y, z] = origin
    const output = new VolumeData({
      ...getColors(data),
      dataType: data.colormapLabel
        ? ImageDataType.INT32
        : ImageDataType.FLOAT32,
      volume: {
        dims,
        pixdims: [size, size, size],
        // biome-ignore format: a matrix
        affine: [size, 0, 0, x, 0, size, 0, y, 0, 0, size, z, 0, 0, 0, 1],
        loadData: noData
      }
    })
    // Outside there is no value or, in atlases, the background
    if (!data.colormapLabel) output.values.fill(Number.NaN)
    return output
  },
  update({ values }, mesh, output) {
    const { voxels, vertices } = getRibbon(mesh)
    for (let i = 0; i < voxels.length; i++)
      output.values[voxels[i]!] = values[vertices[i]!]!
  }
}

/** Values are written by `update()` */
const noData = () => Promise.resolve(new Float32Array() as VoxelArray)

type Ribbon = {
  dims: BrainLocation
  /** The center of the first voxel, in mm */
  origin: BrainLocation
  /** The voxels around the surface and, for each one, the closest vertex */
  voxels: Uint32Array
  vertices: Uint32Array
}

const ribbons = new WeakMap<BrainMeshData, Ribbon>()

function getRibbon(mesh: BrainMeshData) {
  let ribbon = ribbons.get(mesh)
  if (!ribbon) {
    ribbon = computeRibbon(mesh)
    ribbons.set(mesh, ribbon)
  }
  return ribbon
}

function computeRibbon({ positions, indices }: BrainMeshData): Ribbon {
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < positions.length; i++) {
    low[i % 3] = Math.min(low[i % 3]!, positions[i]!)
    high[i % 3] = Math.max(high[i % 3]!, positions[i]!)
  }
  const origin = low.map((v) => Math.floor(v - depth) - size) as BrainLocation
  const dims = high.map(
    (v, i) => Math.ceil((v + depth - origin[i]!) / size) + 2
  ) as BrainLocation
  const [nx, ny, nz] = dims
  const distances = new Float32Array(nx * ny * nz).fill(Infinity)
  const closest = new Uint32Array(nx * ny * nz)

  const reach = Math.ceil(depth / size)
  const add = (x: number, y: number, z: number, vertex: number) => {
    const cx = (x - origin[0]) / size
    const cy = (y - origin[1]) / size
    const cz = (z - origin[2]) / size
    const [vx, vy, vz] = [Math.round(cx), Math.round(cy), Math.round(cz)]
    for (let k = vz - reach; k <= vz + reach; k++)
      for (let j = vy - reach; j <= vy + reach; j++)
        for (let i = vx - reach; i <= vx + reach; i++) {
          const distance = (i - cx) ** 2 + (j - cy) ** 2 + (k - cz) ** 2
          const voxel = i + nx * (j + ny * k)
          if (distance > limit || distance >= distances[voxel]!) continue
          distances[voxel] = distance
          closest[voxel] = vertex
        }
  }
  for (let i = 0; i < positions.length; i += 3)
    add(positions[i]!, positions[i + 1]!, positions[i + 2]!, i / 3)
  // Vertices can be far from each other: each one also has half of its edges
  const addEdge = (from: number, to: number) => {
    const at = (d: number, t: number) =>
      positions[from + d]! * (1 - t) + positions[to + d]! * t
    const length = Math.hypot(
      ...[0, 1, 2].map((d) => positions[to + d]! - positions[from + d]!)
    )
    if (length <= size) return
    for (const t of [0.25, 0.5]) add(at(0, t), at(1, t), at(2, t), from / 3)
  }
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i]! * 3
    const b = indices[i % 3 === 2 ? i - 2 : i + 1]! * 3
    addEdge(a, b)
    addEdge(b, a)
  }

  const voxels: number[] = []
  for (let voxel = 0; voxel < distances.length; voxel++)
    if (distances[voxel]! < Infinity) voxels.push(voxel)
  return {
    dims,
    origin,
    voxels: Uint32Array.from(voxels),
    vertices: Uint32Array.from(voxels, (voxel) => closest[voxel]!)
  }
}
