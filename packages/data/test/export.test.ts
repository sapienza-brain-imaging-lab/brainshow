import { expect, test, vi } from 'vitest'
import {
  BrainMeshData,
  type BrainImage,
  cifti2Plugin,
  createBrainshowClient,
  type ExportedFile,
  niftiPlugin
} from '../src'
import { encodeScalars, encodeVolume } from '#/export/nifti'

/** The files of the server */
const files = new Map<string, Uint8Array<ArrayBuffer>>()
vi.stubGlobal('window', globalThis)
vi.stubGlobal('fetch', async (url: string) => {
  // Each time, a copy: those who read it can change it
  return new Response(files.get(new URL(url).pathname.slice(1))!.slice())
})

const createClient = () =>
  createBrainshowClient({ plugins: [niftiPlugin, cifti2Plugin] })

const volume = {
  dims: [3, 2, 2] as [number, number, number],
  pixdims: [2, 2, 2] as [number, number, number],
  affine: [-2, 0, 0, 90, 0, 2, 0, -126, 0, 0, 2, -72, 0, 0, 0, 1] as any
}

/** Neither the vertices nor the voxels are all there, nor in order */
const models = [
  {
    structure: 'CIFTI_STRUCTURE_CORTEX_LEFT',
    indices: [1, 2, 3],
    numVertices: 5
  },
  { structure: 'CIFTI_STRUCTURE_THALAMUS_LEFT', indices: [4, 0] },
  { structure: 'CIFTI_STRUCTURE_BRAIN_STEM', indices: [11] }
]

const mesh = new BrainMeshData(
  'mesh',
  'L',
  new Float32Array([0, 1, 2, 3, 4].flatMap((i) => [i, i % 2, 0])),
  new Uint32Array([0, 1, 2, 1, 2, 3, 2, 3, 4])
)
mesh.topology = 'test'

async function open(name: string, heightThreshold?: number, frame?: number) {
  const image = createClient().openImage({
    name,
    url: `http://test/${name}`,
    space: 'MNI',
    topology: 'test',
    frame,
    render: {
      layer: 'overlay',
      threshold: heightThreshold ? { heightThreshold } : {}
    }
  })
  image.addMesh(mesh)
  await image.load()
  return image
}

async function save({ extension, content }: ExportedFile) {
  const name = `saved.${extension}`
  files.set(name, new Uint8Array(await (await content).arrayBuffer()))
  return name
}

const getValues = (image: BrainImage) => {
  const { volume, surface } = image.getData()!
  return {
    volume: volume && [...volume.data.values],
    L: surface.L && [...surface.L.data.values]
  }
}

const cifti = () =>
  encodeScalars(models, Float32Array.of(1, 5, 6, 2, 7, 8), 'A & <B>', volume)

test('a CIFTI file is saved as it was, without the hidden values', async () => {
  files.set('map.dscalar.nii', cifti())
  const image = await open('map.dscalar.nii', 4)
  const name = await save(image.export())
  expect(name).toBe('saved.dscalar.nii')
  const [before, after] = [files.get('map.dscalar.nii')!, files.get(name)!]
  const start = before.length - 4 * 6
  expect(after.slice(0, start)).toEqual(before.slice(0, start))
  expect([...new Float32Array(after.slice(start).buffer)]).toEqual(
    [NaN, 5, 6, NaN, 7, 8]
  )
  expect(getValues(await open(name))).toEqual(getValues(image))
})

test('a NIfTI file is saved with its type, and compressed if it was', async () => {
  const values = Float32Array.from({ length: 12 }, (_, i) => i)
  const bytes = encodeVolume(volume, values, true)
  // Something that must not be lost
  bytes.set(new TextEncoder().encode('SPM{T_[12.0]}'), 148)
  files.set('map.nii', bytes)
  const saved = files.get(await save((await open('map.nii', 9)).export()))!
  expect(saved.length).toBe(bytes.length)
  expect(saved.slice(0, 352)).toEqual(bytes.slice(0, 352))
  expect([...new Float32Array(saved.slice(352).buffer)].slice(7)).toEqual(
    [NaN, NaN, 9, 10, 11]
  )
  files.set('map.nii.gz', bytes)
  const { extension, content } = (await open('map.nii.gz', 9)).export()
  expect(extension).toBe('nii.gz')
  const compressed = new Uint8Array(await (await content).arrayBuffer())
  expect([compressed[0], compressed[1]]).toEqual([0x1f, 0x8b])
})

test('hidden integers are zero, also if they are scaled', async () => {
  const bytes = encodeVolume(volume, Uint8Array.from({ length: 12 }, (_, i) => i), true)
  const view = new DataView(bytes.buffer)
  view.setFloat32(112, 2, true)
  view.setFloat32(116, -4, true)
  files.set('scaled.nii', bytes)
  const image = await open('scaled.nii', 15)
  expect(getValues(image).volume!.slice(8)).toEqual([NaN, NaN, 16, 18])
  const saved = await open(await save(image.export()))
  expect(getValues(saved).volume).toEqual([...Array(10).fill(0), 16, 18])
})

test('only the current frame of a series is saved', async () => {
  const bytes = encodeVolume(volume, Float32Array.from({ length: 24 }, (_, i) => i), true)
  const view = new DataView(bytes.buffer)
  view.setInt16(40, 4, true)
  view.setInt16(48, 2, true)
  files.set('series.nii', bytes)
  const image = await open('series.nii', 22, 1)
  const saved = await open(await save(image.export()))
  expect(saved.getData()!.numFrames).toBe(1)
  expect(getValues(saved).volume!.slice(9)).toEqual([NaN, 22, 23])
})

test('regions are CIFTI files, or NIfTI ones if they only have voxels', async () => {
  files.set('map.dscalar.nii', cifti())
  const client = createClient()
  const like = client.openImage({
    name: 'map.dscalar.nii',
    url: 'http://test/map.dscalar.nii',
    space: 'MNI',
    topology: 'test'
  })
  await like.load()
  const region = client.createRegion(like)
  region.image.addMesh(mesh)
  const saveRegion = async () => {
    await region.image.load()
    return save(region.export('A & <B>'))
  }

  region.add({ indices: [0, 11], values: [7, 8] })
  const inVolume = await saveRegion()
  expect(inVolume).toBe('saved.nii.gz')
  const nifti = await open(inVolume)
  expect(nifti.grid!.volume).toMatchObject({ dims: volume.dims, affine: volume.affine })
  expect(getValues(nifti).volume).toEqual([7, ...Array(10).fill(NaN), 8])

  region.add({ hemisphere: 'L', indices: [2], values: [5] })
  await vi.waitFor(() => expect(region.image.getShownValues().L).toContain(5))
  const onSurface = await saveRegion()
  expect(onSurface).toBe('saved.dscalar.nii')
  const scalars = await open(onSurface)
  // The same elements, in the same order
  expect(scalars.grid!.models).toEqual(like.grid!.models)
  const { L, volume: voxels } = getValues(scalars)
  expect(L).toEqual([NaN, NaN, 5, NaN, NaN])
  expect([voxels![0], voxels![4], voxels![11]]).toEqual([7, NaN, 8])
})
