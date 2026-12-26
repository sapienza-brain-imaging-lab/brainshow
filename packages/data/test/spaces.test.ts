import { expect, test, vi } from 'vitest'
import {
  type BrainImageData,
  BrainMeshData,
  completePosition,
  createBrainshowClient,
  getPointPosition,
  getSurfaceMap,
  getVertexPosition,
  getVolumeMaps,
  ImageDataType,
  type LoadBrainFileOptions,
  type PartialRenderOptions
} from '../src'

vi.stubGlobal('window', globalThis)

/** A square of 4 mm, moved by some mm along x */
function createMesh(space: string, x: number, hemisphere: 'L' | 'R' = 'L') {
  const corners = [
    [2, 2, 2],
    [6, 2, 2],
    [2, 6, 2],
    [6, 6, 2]
  ].flatMap(([a, b, c]) => [a! + x, b!, c!])
  const triangles = Uint32Array.from([0, 1, 2, 1, 3, 2])
  const mesh = new BrainMeshData(
    space,
    hemisphere,
    Float32Array.from(corners),
    triangles
  )
  mesh.space = space
  mesh.topology = 'square'
  return mesh
}
const native = createMesh('sub-1', 0)
const standard = createMesh('MNI', 100)
const fiducials = [native, standard]

const inflated = createMesh('sub-1', 50)
inflated.fiducial = native

const dims = [10, 10, 10] as const
const client = createBrainshowClient({
  plugins: [
    {
      name: 'test',
      openImage: ({ extension }) => () => ({
        dataType: ImageDataType.FLOAT32,
        numFrames: 1,
        // The value of each voxel is its x coordinate
        volume: extension.includes('vol')
          ? {
              dims: [...dims],
              pixdims: [1, 1, 1],
              affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
              loadData: async () => Float32Array.from({ length: 1000 }, (_, i) => i % 10)
            }
          : undefined,
        surface: extension.includes('surf')
          ? {
              L: {
                numVertices: 4,
                loadData: async (_, output = new Float32Array(4)) => {
                  output.set([1, 2, 3, 4])
                  return output
                }
              }
            }
          : {}
      })
    }
  ]
})

let count = 0
async function load(
  extension: string,
  options: Partial<LoadBrainFileOptions>,
  render: PartialRenderOptions = { layer: 'overlay' }
): Promise<BrainImageData> {
  const url = `${++count}.${extension}`
  const image = client.openImage({ name: url, url, render, ...options })
  image.addMesh(inflated)
  return image.load()
}
const surfaceMap = { topology: 'square' }

test('a vertex has the coordinates of the fiducial surfaces', () => {
  const position = getVertexPosition(inflated, 1)
  expect(position).toEqual({
    points: { 'sub-1': [6, 2, 2] },
    vertices: { square: { hemisphere: 'L', vertex: 1 } }
  })
  expect(completePosition(position, fiducials).points).toEqual({
    'sub-1': [6, 2, 2],
    MNI: [106, 2, 2]
  })
})

test('a point has a vertex only if it is close to a fiducial surface', () => {
  const complete = (space: string, x: number) =>
    completePosition(getPointPosition(space, [x, 2, 2]), fiducials)
  expect(complete('sub-1', 5)).toEqual({
    // Its own coordinates do not change
    points: { 'sub-1': [5, 2, 2], MNI: [106, 2, 2] },
    vertices: { square: { hemisphere: 'L', vertex: 1 } }
  })
  expect(complete('sub-1', 9).vertices).toEqual({})
  // The same numbers, in other spaces, are elsewhere
  expect(complete('MNI', 5).vertices).toEqual({})
  expect(complete('sub-2', 5).vertices).toEqual({})
})

test('vertices of a hemisphere are not in the other one', () => {
  const right = createMesh('MNI', 200, 'R')
  const position = getVertexPosition(native, 1)
  expect(completePosition(position, [right]).points.MNI).toBeUndefined()
})

test('values are only read with coordinates of the same space', async () => {
  const { image: volume } = await load('vol', { space: 'sub-1' })
  const { image: map } = await load('surf', surfaceMap)
  const point = getPointPosition('sub-1', [6, 2, 2])
  expect(volume.getValueAt(point)?.value).toBe(6)
  expect(map.getValueAt(point)?.value).toBe(2)
  const other = getPointPosition('sub-2', [6, 2, 2])
  expect(volume.getValueAt(other)).toBeUndefined()
  expect(map.getValueAt(other)).toBeUndefined()
  // On another surface, or without any coordinates
  const vertex = { ...getVertexPosition(standard, 3), points: {} }
  expect(map.getValueAt(vertex)).toMatchObject({ value: 4, pos: [6, 6, 2] })
})

test('a volume is shown on the surfaces of the same space', async () => {
  const data = await load('vol', { space: 'sub-1' })
  expect([...getSurfaceMap(data, inflated, [])!.data.values]).toEqual([
    2, 6, 2, 6
  ])
  // The fiducial one can also be another surface with the same topology
  const flat = createMesh('MNI', 70)
  expect(getSurfaceMap(data, flat, [])).toBeUndefined()
  expect(getSurfaceMap(data, flat, [native])).toBeDefined()
  expect(getVolumeMaps(data, 'sub-1', fiducials)).toEqual([data.volume])
  expect(getVolumeMaps(data, 'MNI', fiducials)).toEqual([])
})

test('a surface map is shown in the slices around the fiducial surface', async () => {
  const data = await load('surf', surfaceMap)
  const [map, ...others] = getVolumeMaps(data, 'MNI', fiducials)
  expect(others).toEqual([])
  const { data: volume } = map!
  const valueAt = (x: number, y: number, z: number) =>
    volume.getValue(...volume.mm2vox([100 + x, y, z])!)
  expect(valueAt(2, 2, 2)).toBe(1)
  expect(valueAt(6, 6, 3)).toBe(4)
  // Also between the vertices, but not far from the surface
  expect(valueAt(3, 2, 2)).toBe(1)
  expect(valueAt(5, 2, 2)).toBe(2)
  expect(valueAt(2, 2, 4)).toBeNaN()
  expect(getVolumeMaps(data, 'MNI', [native])).toEqual([])
  expect(getVolumeMaps(data, 'sub-2', fiducials)).toEqual([])
  // It is not computed again until the image changes
  expect(getVolumeMaps(data, 'MNI', fiducials)[0]).toBe(map)
})

test('images can be shown only where they are defined', async () => {
  const render = { layer: 'overlay', bothGeometries: false } as const
  const volume = await load('vol', { space: 'sub-1' }, render)
  expect(getSurfaceMap(volume, inflated, fiducials)).toBeUndefined()
  expect(getVolumeMaps(volume, 'sub-1', fiducials)).toHaveLength(1)
  const surface = await load('surf', surfaceMap, render)
  expect(getSurfaceMap(surface, inflated, fiducials)).toBe(surface.surface.L)
  expect(getVolumeMaps(surface, 'MNI', fiducials)).toEqual([])
})

test('the volume of a file with both is not shown on its surfaces', async () => {
  const data = await load('vol.surf', { space: 'MNI', ...surfaceMap })
  expect(getSurfaceMap(data, inflated, fiducials)).toBe(data.surface.L)
  expect(getVolumeMaps(data, 'MNI', fiducials)).toHaveLength(2)
  // In the space of the subject, only the cortex is known
  expect(getVolumeMaps(data, 'sub-1', fiducials)).toHaveLength(1)
})

test('maps on another topology are not shown', async () => {
  const data = await load('surf', { topology: 'other' })
  expect(data.surface.L).toBeUndefined()
  expect(getSurfaceMap(data, inflated, fiducials)).toBeUndefined()
})

test('among the surfaces of two subjects, only the first one is used', () => {
  const other = createMesh('MNI', 0)
  const { points } = completePosition(
    { points: {}, vertices: { square: { hemisphere: 'L', vertex: 0 } } },
    [standard, other]
  )
  expect(points.MNI).toEqual([102, 2, 2])
  const position = getPointPosition('MNI', [2, 2, 2])
  expect(completePosition(position, [standard, other]).vertices).toEqual({})
})
