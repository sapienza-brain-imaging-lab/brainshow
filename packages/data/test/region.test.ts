import { expect, test, vi } from 'vitest'
import {
  type BrainImage,
  BrainMeshData,
  createBrainshowClient,
  getBasin,
  getCluster,
  getPlace,
  getPointPosition,
  getVertexPosition,
  ImageDataType,
  type ImageOpener
} from '../src'
import {
  type BasinFilters,
  filterBasins,
  findBasins
} from '#/images/basins'
import { getVoxelNeighbors } from '#/images/clusters'

vi.stubGlobal('window', globalThis)

/** A row of voxels, and one of vertices, whose value is 0 between two groups */
const flat = [5, 6, 0, 0, 7, 8]
/** Two peaks, without a gap between them */
const hills = [5, 9, 3, 2, 8, 4]
const mesh = new BrainMeshData(
  'mesh',
  'L',
  new Float32Array(flat.flatMap((_, i) => [i, i % 2, 0])),
  new Uint32Array([0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5])
)
mesh.space = mesh.topology = 'test'

const openImage: ImageOpener =
  ({ name }) =>
  () => {
    const values = name === 'hills' ? hills : flat
    return {
    dataType: ImageDataType.FLOAT32,
    numFrames: 1,
    volume: {
      dims: [6, 1, 1],
      pixdims: [1, 1, 1],
      // Those of the second file are elsewhere
      affine: [1, 0, 0, name === 'other' ? 1 : 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: async (_frame, output = new Float32Array(6)) => {
        output.set(values)
        return output
      }
    },
    surface: {
      L: {
        numVertices: 6,
        loadData: async (_frame, output = new Float32Array(6)) => {
          output.set(values)
          return output
        }
      }
    }
  }}

const client = createBrainshowClient({ plugins: [{ name: 'test', openImage }] })

async function open(name: string, height?: number) {
  const image = client.openImage({
    name: `${name}.test`,
    url: name,
    space: 'test',
    topology: 'test',
    render: { layer: 'overlay', threshold: height ? { heightThreshold: height } : {} }
  })
  image.addMesh(mesh)
  await image.load()
  return image
}

/** What is not in a region */
const _ = Number.NaN

test('finds the cluster of a voxel or of a vertex', async () => {
  const image = await open('map', 4)
  // Without vertices, the closest one would be found
  const inVolume = image.getData()!.volume!
  const voxel = (x: number) =>
    getCluster({
      type: 'volume',
      map: inVolume,
      voxel: [x, 0, 0],
      pos: [x, 0, 0],
      value: 0
    })
  expect(voxel(1)).toEqual({ indices: [0, 1], values: [5, 6] })
  expect(voxel(5)).toEqual({ indices: [4, 5], values: [7, 8] })
  expect(voxel(2)).toBeUndefined()
  const vertex = image.getValueAt(getVertexPosition(mesh, 4))!
  expect(getCluster(vertex)).toEqual({
    hemisphere: 'L',
    indices: [4, 5],
    values: [7, 8]
  })
})

test('the background of an atlas is not a place', async () => {
  const image = await open('map')
  const source = { type: 'volume', map: image.getData()!.volume! } as const
  const names = ['Left Thalamus', 'Background', 'Unknown', '???'].map(
    (label) => {
      const atlas = { getValueAt: () => ({ type: 'volume', label }) }
      return getPlace(source, 0, atlas as any).name
    }
  )
  expect(names).toEqual(['Left Thalamus', undefined, undefined, undefined])
})

test('a region changes together with its clones', async () => {
  const region = client.createRegion(await open('map', 4))
  const clone = region.image.clone({ layer: 'region', atlas: false, opacity: 0.5 })
  for (const image of [region.image, clone]) image.addMesh(mesh)
  region.add({ indices: [0, 1], values: [5, 6] })
  await Promise.all([region.image.load(), clone.load()])
  const get = (image: BrainImage) => [
    [...image.getData()!.volume!.data.values],
    [...image.getData()!.surface.L!.data.values]
  ]
  expect(get(clone)).toEqual([
    [5, 6, _, _, _, _],
    [_, _, _, _, _, _]
  ])
  region.add({ hemisphere: 'L', indices: [4, 5], values: [7, 8] })
  region.remove({ indices: [0] })
  await vi.waitFor(() => {
    for (const image of [region.image, clone])
      expect(get(image)).toEqual([
        [_, 6, _, _, _, _],
        [_, _, _, _, 7, 8]
      ])
  })
  expect(region.has({ indices: [1] })).toBe(true)
  expect(region.has({ indices: [0, 1] })).toBe(false)
  region.replace({ indices: [5], values: [-1] })
  await vi.waitFor(() =>
    expect(get(clone)).toEqual([
      [_, _, _, _, _, -1],
      [_, _, _, _, _, _]
    ])
  )
  const { render } = clone.getData()!
  expect(render).toMatchObject({ atlas: false, opacity: 0.5 })
})

test('a region belongs to the grid of its image', async () => {
  const image = await open('map', 4)
  const region = client.createRegion(image)
  expect(region.isLike(image)).toBe(true)
  expect(region.isLike(image.clone())).toBe(true)
  expect(region.isLike(await open('other'))).toBe(false)
  const unknown = client.openImage({ name: 'unknown.test', url: 'unknown' })
  expect(region.isLike(unknown)).toBe(false)
  expect(() => client.createRegion(unknown)).toThrow('not been loaded')
})

/** The basins of a map with one row, as text */
function getRow(values: number[], filters: BasinFilters = {}) {
  const visitNeighbors = getVoxelNeighbors([values.length, 1, 1])
  const basins = filterBasins(
    findBasins([...values.keys()], values, visitNeighbors),
    values,
    {
      visitNeighbors,
      // In steps of 2 mm
      findNear: (index, distance) => (other) =>
        Math.abs(index - other) * 2 < distance
    },
    filters
  )
  const peaks = [...new Set(values.map((_, i) => basins.get(i)))]
  return values.map((_, i) => 'abcdef'[peaks.indexOf(basins.get(i))]).join('')
}

test('each peak has a basin, up to the lowest point before the next one', () => {
  expect(getRow([1, 3, 5, 4, 2, 6, 7, 1])).toBe('aaaabbbb')
  expect(getRow([5])).toBe('a')
  // The lowest point goes to the steepest side
  expect(getRow([5, 3, 1, 4, 5])).toBe('aabbb')
  // Flat peaks are a single one, and flat slopes have none
  expect(getRow([1, 5, 5, 5, 1, 2])).toBe('aaaaab')
  expect(getRow([6, 4, 4, 4, 4, 2])).toBe('aaaaaa')
  expect(getRow([6, 4, 4, 4, 4, 7])).toBe('aaabbb')
  expect(getRow([2, 2, 2])).toBe('aaa')
})

test('finds the basin of a voxel or of a vertex', async () => {
  // A single cluster, with peaks at 1 and 4
  const image = await open('hills', 1)
  const { volume } = image.getData()!
  const voxel = (x: number) =>
    getBasin({
      type: 'volume',
      map: volume!,
      voxel: [x, 0, 0],
      pos: [x, 0, 0],
      value: 0
    })
  expect(voxel(0)?.indices).toEqual([0, 1, 2])
  expect(voxel(5)?.indices).toEqual([3, 4, 5])
  const vertex = (i: number) =>
    getBasin(image.getValueAt(getVertexPosition(mesh, i))!)
  // The fourth one is also next to the second one, which is the highest
  expect(vertex(5)).toEqual({ hemisphere: 'L', indices: [4, 5], values: [8, 4] })
  expect(vertex(0)).toEqual({
    hemisphere: 'L',
    indices: [0, 1, 2, 3],
    values: [5, 9, 3, 2]
  })
})

test('the last change is shown, also if the previous one was loading', async () => {
  const region = client.createRegion(await open('map', 4))
  await region.image.load()
  // Each time, the next change comes at another moment of the loading
  for (let delay = 0; delay < 20; delay++) {
    region.replace({ indices: [0, 1], values: [1, 1] })
    for (let i = 0; i < delay; i++) await Promise.resolve()
    region.replace({ indices: [4], values: [2] })
    await vi.waitFor(() =>
      expect([...region.image.getData()!.volume!.data.values]).toEqual([
        _, _, _, _, 2, _
      ])
    )
  }
})

test('basins that do not pass the filters are joined to others', () => {
  const row = [9, 5, 6, 2, 7, 1, 8, 8, 0, 3]
  expect(getRow(row)).toBe('aabccdddde')
  // Peaks are at 0, 4, 8, 12 and 18 mm: the highest ones come first
  expect(getRow(row, { minPeakDistance: 4 })).toBe('aabccdddde')
  expect(getRow(row, { minPeakDistance: 5 })).toBe('aaabbbbbbc')
  // 6 is joined to 9, as the way to 7 is lower
  expect(getRow(row, { minSize: 2 })).toBe('aaabbccccc')
  // 6 is only 1 above the way to 9
  expect(getRow(row, { minDepth: 2 })).toBe('aaabbccccd')
  expect(getRow(row, { minDepth: 100 })).toBe('aaaaaaaaaa')
  // Nothing to be joined to
  expect(getRow([1, 2, 1], { minSize: 10 })).toBe('aaa')
  // Above 2: 1, while the other one is wide
  expect(getRow([3, 2, 4, 4, 4], { minVolume: 2 })).toBe('aaaaa')
  expect(getRow([5, 2, 4, 4, 4], { minVolume: 2 })).toBe('aabbb')
})

test('the distance on a surface follows its edges', async () => {
  // From 0 to 4 there are two edges of 2 mm
  expect(mesh.findNear(0, 4)(4)).toBe(false)
  expect(mesh.findNear(0, 4.1)(4)).toBe(true)
  const image = await open('hills', 1)
  const value = image.getValueAt(getVertexPosition(mesh, 5))!
  const all = [0, 1, 2, 3, 4, 5]
  expect(getBasin(value, { minPeakDistance: 2 })?.indices).toEqual([4, 5])
  expect(getBasin(value, { minPeakDistance: 5 })?.indices).toEqual(all)
  // In the volume, peaks are at 3 mm
  const at = (minPeakDistance: number) =>
    getBasin(
      {
        type: 'volume',
        map: image.getData()!.volume!,
        voxel: [5, 0, 0],
        pos: [5, 0, 0],
        value: 4
      },
      { minPeakDistance }
    )?.indices
  expect(at(3)).toEqual([3, 4, 5])
  expect(at(3.1)).toEqual(all)
})
