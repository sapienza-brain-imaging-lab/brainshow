import { expect, test, vi } from 'vitest'
import {
  BrainMeshData,
  type ColorMap,
  createBrainshowClient,
  type Hemisphere,
  type ImageOpener,
  ImageDataType
} from '../src'

vi.stubGlobal('window', globalThis)

type Contents = { values: number[]; labels?: Record<number, string> }

const files: Record<string, Contents> = {
  'hemi-L_sulc.gii': { values: [1, 2, 3] },
  'hemi-R_sulc.gii': { values: [-5, 0, 2, 1] },
  // The same values are other labels, as in the atlases of HCP
  'hemi-L_same.gii': { values: [0, 1, 2], labels: { 1: 'L_a', 2: 'L_b' } },
  'hemi-R_same.gii': { values: [0, 1, 2, 2], labels: { 1: 'R_a', 2: 'R_b' } },
  // As in those of FreeSurfer
  'hemi-L_other.gii': { values: [0, 11, 12], labels: { 11: 'L_a', 12: 'L_b' } },
  'hemi-R_other.gii': { values: [0, 21, 22, 22], labels: { 21: 'R_a', 22: 'R_b' } }
}

const toColorMap = (labels: Record<number, string>): ColorMap => {
  const I = [0, ...Object.keys(labels).map(Number)]
  return {
    R: I,
    G: I,
    B: I,
    A: I.map((i) => (i === 0 ? 0 : 255)),
    I,
    labels: ['???', ...Object.values(labels)]
  }
}

const openImage: ImageOpener = ({ url, properties }) => () => {
  const { values, labels } = files[url]!
  return {
    dataType: ImageDataType.FLOAT32,
    numFrames: 1,
    surface: {
      [(properties.hemisphere as Hemisphere) ?? 'L']: {
        numVertices: values.length,
        loadData: async (_frame: number, output = new Float32Array(9)) => {
          values.forEach((value, i) => {
            output[i] = value
          })
          return output
        }
      }
    },
    colormapLabel: labels && toColorMap(labels)
  }
}

const createMesh = (hemisphere: Hemisphere, numVertices: number) =>
  new BrainMeshData(
    'mesh',
    hemisphere,
    new Float32Array(numVertices * 3),
    new Uint32Array(3)
  )

const client = createBrainshowClient({
  plugins: [{ name: 'test', openImage }]
})

const load = async (name: string, rightUrl = `hemi-R_${name}.gii`) => {
  const image = client.openImage({
    name: `${name}.gii`,
    url: `hemi-L_${name}.gii`,
    rightUrl
  })
  image.addMesh(createMesh('L', 3), createMesh('R', 4))
  const data = await image.load()
  const getLabel = (hemisphere: Hemisphere, vertex: number) =>
    image.getValueAt({ points: {}, vertices: { '': { hemisphere, vertex } } })
      ?.label
  return { data, getLabel }
}

test('two files are a single image, with the same range of colors', async () => {
  const { data } = await load('sulc')
  expect([...data.surface.L!.data.values]).toEqual([1, 2, 3])
  expect([...data.surface.R!.data.values]).toEqual([-5, 0, 2, 1])
  for (const map of [data.surface.L!, data.surface.R!])
    expect([map.data.cal_min, map.data.cal_max]).toEqual([-5, 3])
})

test.each(['same', 'other'])('labels are kept: %s values', async (name) => {
  const { data, getLabel } = await load(name)
  expect(data.colormapLabel.labels.map(({ name }) => name)).toEqual([
    'L_a',
    'L_b',
    'R_a',
    'R_b'
  ])
  expect(getLabel('L', 2)).toBe('L_b')
  expect(getLabel('R', 1)).toBe('R_a')
  expect(getLabel('R', 3)).toBe('R_b')
  expect(data.surface.R!.data.values[0]).toBe(0)
})

test('a hemisphere alone is another image', async () => {
  const image = client.openImage({
    name: 'sulc.gii',
    url: 'hemi-L_sulc.gii'
  })
  image.addMesh(createMesh('L', 3), createMesh('R', 4))
  const { surface } = await image.load()
  expect(surface.L!.data.cal_min).toBe(1)
  expect(surface.R).toBeUndefined()
})
