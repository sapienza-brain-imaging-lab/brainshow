import { expect, test, vi } from 'vitest'
import {
  cifti2Plugin,
  createBrainshowClient,
  getBasin,
  getCluster,
  getElement,
  getPointPosition,
  getRegionElements
} from '../src'
import { decodeCiftiExtension } from '#/plugins/cifti2_header'

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<CIFTI Version="2"><Matrix>
<MatrixIndicesMap AppliesToMatrixDimension="0" IndicesMapToDataType="CIFTI_INDEX_TYPE_LABELS">
<NamedMap><MapName>1</MapName><LabelTable>
<Label Key="0" Red="1" Green="1" Blue="1" Alpha="0">???</Label>
<Label Key="1" Red="1" Green="0" Blue="0" Alpha="1">50</Label>
<Label Key="2" Red="0" Green="1" Blue="0" Alpha="1">a4_&quot;Hand&quot;</Label>
</LabelTable></NamedMap></MatrixIndicesMap>
<MatrixIndicesMap AppliesToMatrixDimension="1" IndicesMapToDataType="CIFTI_INDEX_TYPE_BRAIN_MODELS">
<Volume VolumeDimensions="4,5,6">
<TransformationMatrixVoxelIndicesIJKtoXYZ MeterExponent="-3">
-2.0 0.0 0.0 90.0 
0.0 2.0 0.0 -126.0 
0.0 0.0 2.0 -72.0 
0.0 0.0 0.0 1.0</TransformationMatrixVoxelIndicesIJKtoXYZ></Volume>
<BrainModel IndexOffset="0" IndexCount="2" BrainStructure="CIFTI_STRUCTURE_AMYGDALA_LEFT" ModelType="CIFTI_MODEL_TYPE_VOXELS">
<VoxelIndicesIJK>1 0 0
0 1 1</VoxelIndicesIJK></BrainModel>
</MatrixIndicesMap></Matrix></CIFTI>`

test('labels can be numbers, and lines can end with a space', () => {
  const edata = new TextEncoder().encode(xml).buffer
  const image = { hdr: { extensions: [{ ecode: 32, edata }] } }
  const { dimensions } = decodeCiftiExtension(image as never)
  expect(dimensions).toMatchObject([
    {
      type: 'LABELS',
      maps: [{ lut: { labels: ['???', '50', 'a4_"Hand"'] } }]
    },
    {
      type: 'BRAIN_MODELS',
      models: [
        {
          dims: [4, 5, 6],
          space: [-2, 0, 0, 90, 0, 2, 0, -126, 0, 0, 2, -72, 0, 0, 0, 1],
          voxelIndices: [1, 24]
        }
      ]
    }
  ])
})

/** Some voxels of a map, without the size of the voxels in the header */
function createFile(text = xml, values = [1, 2], numFrames = 1) {
  const edata = new TextEncoder().encode(text)
  const esize = Math.ceil((edata.length + 8) / 16) * 16
  const offset = 544 + esize
  const bytes = new Uint8Array(offset + 4 * values.length)
  const header = new DataView(bytes.buffer)
  header.setInt32(0, 540, true)
  bytes.set([110, 43, 50, 0, 13, 10, 26, 10], 4)
  header.setInt16(12, 16, true)
  header.setInt16(14, 32, true)
  const dims = [6, 1, 1, 1, 1, numFrames, values.length / numFrames, 1]
  dims.forEach((size, i) => {
    header.setBigInt64(16 + 8 * i, BigInt(size), true)
  })
  header.setBigInt64(168, BigInt(offset), true)
  header.setFloat64(176, 1, true)
  header.setInt32(504, 3007, true)
  bytes[540] = 1
  header.setInt32(544, esize, true)
  header.setInt32(548, 32, true)
  bytes.set(edata, 552)
  for (const [i, value] of values.entries())
    header.setFloat32(offset + 4 * i, value, true)
  return bytes
}

test('the size of the voxels can be missing in the header', async () => {
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('fetch', async () => new Response(createFile()))
  const error = vi.spyOn(console, 'error')
  const client = createBrainshowClient({ plugins: [cifti2Plugin] })
  const image = client.openImage({ name: 'a.dlabel.nii', url: 'http://test/a' })
  const { volume } = await image.load()
  expect(volume!.data.pixdims).toEqual([2, 2, 2])
  expect([volume!.data.getValue(1, 0, 0), volume!.data.getValue(0, 1, 1)]).toEqual([1, 2])
  expect(error).not.toHaveBeenCalled()
})

test('clusters, peaks and basins do not cross two structures', async () => {
  const createModel = (name: string, offset: number, voxels: string) =>
    `<BrainModel IndexOffset="${offset}" IndexCount="2" BrainStructure="CIFTI_STRUCTURE_${name}" ModelType="CIFTI_MODEL_TYPE_VOXELS"><VoxelIndicesIJK>${voxels}</VoxelIndicesIJK></BrainModel>`
  // Four voxels in a row
  const map = xml
    .replace('INDEX_TYPE_LABELS', 'INDEX_TYPE_SCALARS')
    .replace(/<LabelTable>[^]*<\/LabelTable>/, '')
  const text = map.replace(
    /<BrainModel [^]*<\/BrainModel>/,
    createModel('THALAMUS_LEFT', 0, '0 0 0 1 0 0') +
      createModel('DIENCEPHALON_VENTRAL_LEFT', 2, '2 0 0 3 0 0')
  )
  vi.stubGlobal('fetch', async () => new Response(createFile(text, [2, 3, 5, 4])))
  const client = createBrainshowClient({ plugins: [cifti2Plugin] })
  const image = client.openImage({
    name: 'b.dscalar.nii',
    url: 'http://test/b',
    space: 'MNI',
    render: { layer: 'overlay', threshold: { heightThreshold: 1 } }
  })
  const { volume } = await image.load()
  expect(volume!.clusterization!.size).toEqual([2, 2])
  expect(volume!.localMaxima).toEqual({ indices: [1, 2], values: [3, 5] })
  const value = image.getValueAt(getPointPosition('MNI', [88, -126, -72]))!
  expect(value.value).toBe(3)
  expect(getCluster(value)!.indices).toEqual([0, 1])
  expect([...getBasin(value)!.indices].sort()).toEqual([0, 1])
})

test('the values of all the frames can be read where another image has one', async () => {
  const map = xml
    .replace('INDEX_TYPE_LABELS', 'INDEX_TYPE_SCALARS')
    .replace(/<LabelTable>[^]*<\/LabelTable>/, '')
  vi.stubGlobal('fetch', async (url: string | URL | Request) =>
    new Response(
      String(url instanceof Request ? url.url : url).endsWith('map')
        ? createFile(map)
        : createFile(map, [1, 2, 3, 4, 5, 6], 3)
    )
  )
  const client = createBrainshowClient({ plugins: [cifti2Plugin] })
  const open = (name: string) =>
    client.openImage({
      name: `${name}.dscalar.nii`,
      url: `http://test/${name}`,
      space: 'MNI'
    })
  const [image, series] = [open('map'), open('series')]
  await image.load()
  const data = await series.load()
  const getSeries = (x: number, y: number, z: number) => {
    const value = image.getValueAt(getPointPosition('MNI', [x, y, z]))!
    return data
      .getSeries({ ...value, ...getElement(value) })
      .map((values) => [...values])
  }
  expect(getSeries(88, -126, -72)).toEqual([[1, 2, 3]])
  expect(getSeries(90, -124, -70)).toEqual([[4, 5, 6]])
  // Not in the file
  expect(getSeries(90, -126, -72)).toEqual([])

  // As a region, without the voxels that are not in the file
  const [region] = getRegionElements(image.getData()!)
  expect(data.getSeries(region!)).toHaveLength(2)
  const elsewhere = client.openImage({
    name: 'elsewhere.dscalar.nii',
    url: 'http://test/other-map',
    space: 'other'
  })
  const [other] = getRegionElements(await elsewhere.load())
  expect(other!.indices).toHaveLength(2)
  expect(data.getSeries(other!)).toEqual([])
})

test('the region of an atlas is the area at a position', async () => {
  vi.stubGlobal('fetch', async () => new Response(createFile()))
  const client = createBrainshowClient({ plugins: [cifti2Plugin] })
  const atlas = client.openImage({
    name: 'c.dlabel.nii',
    url: 'http://test/c',
    space: 'MNI'
  })
  const data = await atlas.load()
  const getArea = (x: number, y: number, z: number) =>
    getRegionElements(data, getPointPosition('MNI', [x, y, z])).map(
      ({ indices }) => indices
    )
  expect(getArea(88, -126, -72)).toEqual([[1]])
  // The background, and no position
  expect(getArea(90, -126, -72)).toEqual([])
  expect(getRegionElements(data)).toEqual([])
})
