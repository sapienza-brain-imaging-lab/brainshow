import {
  BrainMeshData,
  createBrainshowClient,
  getPointPosition,
  getVertexPosition,
  ImageDataType
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { createStatsTable, spmHook } from '../src'
import { describeThreshold } from '../src/types'
import { toTsv } from '../src/ui/columns'

vi.stubGlobal('window', globalThis)

/** Two clusters in a row of voxels; the second one has two peaks */
const voxels = [5, 6, 0, 7, 4, 9]
/** In different structures */
const labels = Uint8Array.from([1, 1, 0, 2, 2, 2])
/** One cluster, far from the voxels, apart from the last vertex */
const vertices = [0, 0, 0, 0, 8, 5]

const mesh = new BrainMeshData(
  'mesh',
  'L',
  new Float32Array(
    [0, 1, 2, 3, 4].flatMap((i) => [i, 50 + (i % 2), 0]).concat(5, 1, 0)
  ),
  new Uint32Array([0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5])
)
mesh.space = 'MNI'
mesh.topology = 'test'

const client = createBrainshowClient({
  plugins: [
    {
      name: 'test',
      openImage: () => () => ({
        dataType: ImageDataType.FLOAT32,
        numFrames: 1,
        volume: {
          dims: [6, 1, 1],
          pixdims: [2, 2, 2],
          affine: [2, 0, 0, -5, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1],
          structures: {
            labels,
            names: [
              'CIFTI_STRUCTURE_THALAMUS_LEFT',
              'CIFTI_STRUCTURE_BRAIN_STEM'
            ]
          },
          loadData: async () => Float32Array.from(voxels)
        },
        surface: {
          L: {
            numVertices: 6,
            loadData: async (_frame, output: any = new Float32Array(6)) => {
              output.set(vertices)
              return output
            }
          }
        }
      })
    }
  ],
  imageLoadHooks: [
    ({ file }) => {
      Object.assign(file.metadata, {
        Distribution: 'T',
        DegreesOfFreedom: [1, 20]
      })
    },
    spmHook
  ]
})

async function open() {
  const image = client.openImage({
    name: 'map.nii',
    url: 'map',
    space: 'MNI',
    topology: 'test',
    render: { layer: 'overlay', threshold: { heightThreshold: 3 } }
  })
  image.addMesh(mesh)
  return image.load()
}

test('volume and surfaces are in the same table, from the highest peak', async () => {
  const table = (await createStatsTable(await open()))!
  expect(
    table.clusters.map(
      ({ structure, stat, size, numPeaks, mainPeak, point }) => [
        ...[structure, stat, size, numPeaks, mainPeak],
        point[0]
      ]
    )
  ).toEqual([
    ['BRAIN_STEM', 9, 3, 2, 1, 5],
    ['CORTEX_LEFT', 8, 2, 1, 3, 4],
    ['THALAMUS_LEFT', 6, 2, 1, 4, -3]
  ])
  expect(
    table.peaks.map(({ cluster, stat, size, depth }) => [
      cluster,
      stat,
      size,
      Math.round(depth)
    ])
  ).toEqual([
    [1, 9, 2, 5],
    [1, 7, 1, 3],
    [2, 8, 2, 3],
    [3, 6, 2, 1]
  ])
})

test('peaks that do not pass the filters are joined to the others', async () => {
  const table = (await createStatsTable(await open(), { minDepth: 4 }))!
  expect(table.peaks.map(({ stat, size }) => [stat, size])).toContainEqual([
    9, 3
  ])
  expect(table.peaks.length).toBe(3)
  expect(table.clusters[0]!.numPeaks).toBe(1)
  expect(table.clusters[1]!.mainPeak).toBe(2)
})

test('finds the rows of a position, and each row leads to itself', async () => {
  const data = await open()
  const table = (await createStatsTable(data))!
  const find = (position: Parameters<typeof data.getValueAt>[0]) =>
    table.find(data.getValueAt(position)!)
  for (const [i, { position }] of table.peaks.entries())
    expect(find(position)!.peak).toBe(i + 1)
  for (const [i, { position }] of table.clusters.entries())
    expect(find(position)!.cluster).toBe(i + 1)
  expect(find(getPointPosition('MNI', [3, 0, 0]))).toEqual({
    cluster: 1,
    peak: 1
  })
  expect(find(getPointPosition('MNI', [-1, 0, 0]))).toBeUndefined()
})

test('a voxel of a structure is not the vertex nearby', async () => {
  const data = await open()
  // As after a click in a slice
  const { vertices } = getVertexPosition(mesh, 5)
  const near = { points: { MNI: [5, 0, 0] as const }, vertices }
  expect(data.getValueAt(near as any)?.type).toBe('volume')
  // As after a click on the surface
  expect(data.getValueAt(getVertexPosition(mesh, 5))?.type).toBe('surface')
})

test('the file has the columns of the Matlab toolbox', async () => {
  const table = (await createStatsTable(await open()))!
  const [header, first] = toTsv(table, 'clusters', 'T').split('\n')
  expect(header!.split('\t')).toEqual([
    ...['Structure', 'Size', 'NumPeaks', 'MainPeak'],
    ...['Location_1', 'Location_2', 'Location_3', 'T', 'Z'],
    ...['UncorrectedP', 'FweP', 'TopoFdrP']
  ])
  expect(first!.split('\t').slice(0, 8)).toEqual([
    'Brain stem',
    '3',
    '2',
    '1',
    '5',
    '0',
    '0',
    '9'
  ])
  // Without resels, clusters have no probabilities
  expect(first!.endsWith('n/a\tn/a\tn/a')).toBe(true)
})

test('an atlas names the places, but not those that the file already knows', async () => {
  const data = await open()
  const ask = vi.fn((position: any) => ({
    type: 'surface',
    label: position.vertices.test.vertex === 4 ? 'Left precuneus' : '?'
  }))
  const table = (await createStatsTable(data, {}, { getValueAt: ask } as any))!
  expect(table.clusters.map(({ name }) => name)).toEqual([
    'Brain stem',
    'Left precuneus',
    'Thalamus left'
  ])
  expect(ask).toHaveBeenCalledTimes(1)
  const rows = toTsv(table, 'peaks', 'T').split('\n')
  expect(rows.map((row) => row.split('\t')[0]).slice(0, 4)).toEqual([
    'Structure',
    'Brain stem',
    'Brain stem',
    'Left precuneus'
  ])
})

test('thresholds are in the names of the files', () => {
  const contrast = {
    Distribution: 'T',
    DegreesOfFreedom: [1, 20],
    ReselCounts: [1, 2, 3, 4],
    Smoothness: [2, 2, 2]
  } as const
  const all = {
    heightThresholdP: 0.001,
    extentThresholdP: 0.05,
    extentThreshold: 10
  }
  expect(describeThreshold(all, contrast as any)).toBe(
    'unc001_clusterFDR05_k10'
  )
  expect(
    describeThreshold(
      {
        heightThresholdP: 1e-7,
        heightThresholdType: 'FWE',
        extentThresholdP: 1
      },
      contrast as any
    )
  ).toBe('FWE0000001')
  // It cannot be computed, so it is not applied
  const { Smoothness: _, ...incomplete } = contrast
  expect(describeThreshold(all, incomplete as any)).toBe('unc001_k10')
  expect(describeThreshold({ heightThreshold: 3.5 }, contrast as any)).toBe(
    'T3p5'
  )
})
