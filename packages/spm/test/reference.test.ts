import { readdirSync, readFileSync } from 'node:fs'
import {
  BrainMeshData,
  cifti2Plugin,
  createBrainshowClient
} from '@brainshow/data'
import { describe, expect, test, vi } from 'vitest'
import { createStatsTable, type SpmThreshold, spmHook } from '../src'

/**
 * The files written by `test.ThresholdTest` of the Matlab toolbox, which compares
 * the same results with those of SPM: see the README
 */
const folder = process.env.SPM_REFERENCE
const read = (name: string) =>
  JSON.parse(readFileSync(`${folder}/${name}`, 'utf8'))

/** Whether it is in the volume, the value of the peak, and other columns */
type Row = number[]
type Hemispheres<T> = { L: T; R: T }
type Source = {
  map: string
  triangles: Hemispheres<{ numVertices: number; triangles: number[][] }>
}
type Reference = {
  height: [number, 'Unc' | 'FWE' | 'FDR']
  extent: [number, 'Unc' | 'FWE' | 'FDR']
  clusters: Row[]
  peaks: Row[]
  basins: Row[]
}

vi.stubGlobal('window', globalThis)
vi.stubGlobal(
  'fetch',
  async (url: string | Request) =>
    new Response(
      readFileSync(
        decodeURI(new URL(url instanceof Request ? url.url : url).pathname)
      )
    )
)

const compare = (a: Row, b: Row) => {
  const i = a.findIndex((value, i) => Math.abs(value - b[i]!) > 1e-9)
  return i < 0 ? 0 : a[i]! - b[i]!
}

/** Values of the map have a single precision in BrainShow: large ones differ more */
function expectSameRows(ours: Row[], theirs: Row[]) {
  expect(ours.length).toBe(theirs.length)
  const sorted = [...theirs].sort(compare)
  let difference = 0
  for (const [i, row] of [...ours].sort(compare).entries())
    for (const [j, value] of row.entries())
      difference = Math.max(
        difference,
        Math.abs(value - sorted[i]![j]!) / Math.max(1, Math.abs(value))
      )
  expect(difference).toBeLessThan(2e-6)
}

async function loadMap(source: Source, threshold: SpmThreshold) {
  const metadata = JSON.parse(
    readFileSync(source.map.replace('.dscalar.nii', '.json'), 'utf8')
  )
  const client = createBrainshowClient({
    plugins: [cifti2Plugin],
    imageLoadHooks: [
      ({ file }) => {
        Object.assign(file.metadata, metadata)
      },
      spmHook
    ]
  })
  const image = client.openImage({
    name: 'map.dscalar.nii',
    url: `file://${encodeURI(source.map)}`,
    render: { layer: 'overlay', threshold }
  })
  const meshes = (['L', 'R'] as const).map((hemisphere) => {
    const { numVertices, triangles } = source.triangles[hemisphere]
    const positions = new Float32Array(numVertices * 3)
    const indices = Uint32Array.from(triangles.flat())
    return new BrainMeshData(hemisphere, hemisphere, positions, indices)
  })
  for (const mesh of meshes) image.addMesh(mesh)
  return image.load()
}

const files = folder
  ? readdirSync(folder).filter((name) => name.endsWith('.json'))
  : []
const isResult = (name: string) =>
  /_(Unc|FWE|FDR)[\d.]+_(Unc|FWE|FDR)[\d.]+\.json$/.test(name)

describe.skipIf(!folder)(
  'the same results as the Matlab toolbox, and SPM',
  () => {
    test.each(files.filter(isResult))(
      '%s',
      { timeout: 60_000 },
      async (name) => {
        const { height, extent, clusters, peaks, basins }: Reference =
          read(name)
        const source: Source = read(name.replace(/(_[^_]+){2}\.json$/, '.json'))
        const getType = (type: string) =>
          type === 'Unc' ? 'unc' : (type as 'FWE' | 'FDR')
        const data = await loadMap(source, {
          heightThresholdP: height[0],
          heightThresholdType: getType(height[1]),
          extentThresholdP: extent[0],
          extentThresholdType: getType(extent[1])
        })

        const table = (await createStatsTable(data))!
        const isVolume = ({ structure }: { structure?: string }) =>
          structure?.startsWith('CORTEX') ? 0 : 1
        const ourClusters = table.clusters.map((row) => [
          ...[isVolume(row), row.stat, row.size],
          ...[row.pUnc!, row.pFwe!, row.pTopoFdr ?? 1]
        ])
        const ourPeaks = table.peaks.map((row) => [
          ...[isVolume(row), row.stat],
          ...[row.pUnc, row.pFwe!, row.pFdr, row.pTopoFdr!]
        ])
        const ourBasins = table.peaks.map((row) => [
          ...[isVolume(row), row.stat, row.depth, row.volume]
        ])
        expectSameRows(ourClusters, clusters)
        expectSameRows(ourPeaks, peaks)
        // Sizes are not compared: only in Matlab, basins have borders between them
        const theirs = basins.map(([isVolume, stat, , ...row]) => [
          isVolume!,
          stat!,
          ...row
        ])
        expect(ourBasins.length).toBe(theirs.length)
        const sorted = theirs.sort(compare)
        const different = ourBasins
          .sort(compare)
          .filter((row, i) =>
            row.some((value, j) => Math.abs(value - sorted[i]![j]!) > 1e-3)
          )
        console.log(
          name,
          'basins',
          theirs.length,
          'different',
          different.length
        )
        expect(different.length / Math.max(theirs.length, 1)).toBeLessThan(0.05)
      }
    )
  }
)
