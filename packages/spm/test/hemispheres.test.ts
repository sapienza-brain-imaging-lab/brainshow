import {
  type BrainMap,
  BrainMeshData,
  createBrainshowClient,
  ImageDataType
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import {
  type Contrast,
  getThresholdTypes,
  isContrast,
  type Spm,
  type SpmThreshold,
  spmHook
} from '../src'

vi.stubGlobal('window', globalThis)

/** As in the JSON files of .dscalar.nii maps */
const contrast: Contrast = {
  Distribution: 'T',
  DegreesOfFreedom: [1, 100],
  NumberOfContrasts: 1,
  ReselCounts: { Volume: [1, 30, 300, 800], Surface: [2, 20, 100] },
  Smoothness: { Volume: [3, 3, 3], Surface: [2, 2, 2] }
}

/** Vertices are in a strip, where each is connected with the next two */
const half = 400
const createValues = (blobs: [start: number, length: number, z: number][]) => {
  const values = Float32Array.from(
    { length: half },
    (_, i) => Math.sin(i * 12.9898) * 2.6
  )
  for (const [start, length, z] of blobs)
    for (let i = 0; i < length; i++) values[start + i] = z + i * 1e-3
  values.fill(Number.NaN, half - 10)
  return values
}
const left = createValues([
  [20, 60, 6],
  [150, 8, 4]
])
const right = createValues([
  [40, 25, 5],
  [200, 12, 4.5],
  [300, 5, 4.2]
])
const both = Float32Array.from([...left, ...right])

const createMesh = (hemisphere: 'L' | 'R', strips = 1) => {
  const indices: number[] = []
  for (let strip = 0; strip < strips; strip++)
    for (let i = 0; i < half - 2; i++)
      indices.push(...[i, i + 1, i + 2].map((v) => v + strip * half))
  return new BrainMeshData(
    hemisphere,
    hemisphere,
    new Float32Array(half * strips * 3),
    Uint32Array.from(indices)
  )
}

const toSurface = (values: Float32Array, delay = 0) => ({
  numVertices: values.length,
  loadData: async (_frame: number, output: any = values.slice()) => {
    // Hemispheres may not be ready at the same time
    await new Promise((resolve) => setTimeout(resolve, delay))
    output.set(values)
    return output
  }
})

const client = createBrainshowClient({
  plugins: [
    {
      name: 'test',
      openImage: (file) => () => ({
        dataType: ImageDataType.FLOAT32,
        numFrames: 1,
        volume: {
          dims: [10, 10, 4],
          pixdims: [1, 1, 1],
          affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
          loadData: async (_frame, output: any = new Float32Array(half)) => {
            output.set(left)
            return output
          }
        },
        surface: file.name.startsWith('single')
          ? { L: toSurface(both) }
          : { L: toSurface(left), R: toSurface(right, 5) }
      })
    }
  ],
  imageLoadHooks: [
    ({ file }) => {
      Object.assign(file.metadata, contrast)
    },
    spmHook
  ]
})

let count = 0
const open = (kind: 'single' | 'double', threshold: SpmThreshold) => {
  const name = `${kind}${count++}.nii`
  return client.openImage({
    name,
    url: name,
    render: { layer: 'overlay', threshold }
  })
}
const reload = (image: ReturnType<typeof open>) =>
  (client as any).queryClient.fetchQuery(image.queryParams)

/** All the statistics, sorted by value and by size */
const getStats = async (maps: (BrainMap | undefined)[]) => {
  const all = await Promise.all(
    maps.map((map) => (map as unknown as Spm).stats())
  )
  return {
    peaks: all
      .flatMap((stats) => stats!.peakStats)
      .map(({ index: _, cluster: __, ...stats }) => stats)
      .sort((a, b) => b.stat - a.stat),
    clusters: all
      .flatMap((stats) => stats!.clusterStats)
      .map(({ index: _, ...stats }) => stats)
      .sort((a, b) => b.size - a.size)
  }
}
const isVisible = (values: ArrayLike<number>) =>
  Array.from(values, (value) => Number.isFinite(value))

const thresholds: SpmThreshold[] = (['unc', 'FWE', 'FDR'] as const).flatMap(
  (type) => [
    { heightThresholdP: 0.01, heightThresholdType: type },
    { heightThreshold: 3, extentThresholdP: 0.05, extentThresholdType: type }
  ]
)

test.each(thresholds)('both hemispheres are a single family of tests: %o', async (threshold) => {
  const single = open('single', threshold)
  single.addMesh(createMesh('L', 2))
  const expected = (await single.load()).surface.L!
  const double = open('double', threshold)
  double.addMesh(createMesh('L'), createMesh('R'))
  const { L, R } = (await double.load()).surface

  expect(expected.heightThreshold).toBeGreaterThan(1)
  expect(L!.heightThreshold).toBe(expected.heightThreshold)
  expect(R!.heightThreshold).toBe(expected.heightThreshold)
  const visible = isVisible(expected.data.values)
  expect(visible).toContain(true)
  expect([
    ...isVisible(L!.data.values),
    ...isVisible(R!.data.values)
  ]).toEqual(visible)
  expect(await getStats([L, R])).toEqual(await getStats([expected]))
})

test('thresholds change when the other hemisphere is added', async () => {
  const threshold = {
    heightThresholdP: 0.05,
    heightThresholdType: 'FDR'
  } as const
  const image = open('double', threshold)
  image.addMesh(createMesh('L'))
  const before = (await image.load()).surface.L!.heightThreshold
  image.addMesh(createMesh('R'))
  const { L, R } = (await reload(image)).surface

  const complete = open('double', threshold)
  complete.addMesh(createMesh('L'), createMesh('R'))
  const expected = (await complete.load()).surface.L!.heightThreshold
  expect(before).not.toBe(expected)
  expect(L.heightThreshold).toBe(expected)
  expect(R.heightThreshold).toBe(expected)
})

test('each clone has its own thresholds', async () => {
  const threshold = {
    heightThresholdP: 0.01,
    heightThresholdType: "FDR"
  } as const
  const image = open('double', { heightThreshold: 3 })
  const clone = image.clone({
    layer: 'overlay',
    threshold
  })
  const images = [image, clone, open('double', threshold)]
  for (const each of images) each.addMesh(createMesh('L'), createMesh('R'))
  const [first, second, expected] = await Promise.all(
    images.map(async (each) => (await each.load()).surface.L!.heightThreshold)
  )
  expect(first).toBe(3)
  expect(second).toBe(expected)
})
test('the volume has its own family and random field', async () => {
  const threshold = { heightThresholdP: 0.05, heightThresholdType: 'FWE' } as const
  const image = open('double', threshold)
  image.addMesh(createMesh('L'), createMesh('R'))
  const { volume, surface } = await image.load()
  expect(volume!.heightThreshold).toBeGreaterThan(3)
  expect(volume!.heightThreshold).not.toBe(surface.L!.heightThreshold)
  // The values of the volume are those of the left hemisphere alone
  const alone = open('double', threshold)
  expect((await alone.load()).volume!.heightThreshold).toBe(
    volume!.heightThreshold
  )
})

test('probabilities must be available for all the spaces', () => {
  const all = ['unc', 'FWE', 'FDR']
  expect(isContrast(contrast)).toBe(true)
  expect(getThresholdTypes(contrast)).toEqual({ height: all, extent: all })
  const Smoothness = { Volume: [3, 3, 3] }
  expect(getThresholdTypes({ ...contrast, Smoothness })).toEqual({
    height: all,
    extent: []
  })
  // Only a volume
  const ReselCounts = { Volume: [1, 30, 300, 800] }
  expect(getThresholdTypes({ ...contrast, ReselCounts, Smoothness })).toEqual({
    height: all,
    extent: all
  })
})
