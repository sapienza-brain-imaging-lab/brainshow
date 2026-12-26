import { QueryObserver } from '@tanstack/query-core'
import { expect, test, vi } from 'vitest'
import { BrainshowClientImpl } from '#/client/client'
import { openGiftiImage } from '#/plugins/giftisurface'
import { getPointPosition, ImageDataType } from '../src'

vi.stubGlobal('window', globalThis)

test('images that are shown are updated when their frame changes', async () => {
  const openImage = () => () => ({
    dataType: ImageDataType.FLOAT32,
    numFrames: 2,
    volume: {
      dims: [2, 2, 2],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: async (frame: number, output = new Float32Array(8)) =>
        output.fill(frame + 1)
    },
    surface: {}
  })
  const client = new BrainshowClientImpl({
    plugins: [{ name: 'frames', openImage }] as never
  })
  const image = client.openImage({ name: 'a.nii', url: 'a.nii' })
  const observer = new QueryObserver(client.queryClient, image.queryParams)
  const stop = observer.subscribe(() => {})
  const first = await image.load()
  expect(image.getValueAt(getPointPosition('', [1, 1, 1]))!.value).toBe(1)
  first.setFrame(1)
  await vi.waitFor(() => expect(image.getData()!.frame).toBe(1))
  expect(image.getValueAt(getPointPosition('', [1, 1, 1]))!.value).toBe(2)
  stop()
})

test('the values that a threshold hides are still known', async () => {
  const openImage = () => () => ({
    dataType: ImageDataType.INT16,
    numFrames: 1,
    volume: {
      dims: [3, 1, 1],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: async () => Int16Array.from([1, 2, 3])
    },
    surface: {}
  })
  const client = new BrainshowClientImpl({
    plugins: [{ name: 'values', openImage }] as never
  })
  const image = client.openImage({
    name: 'c.nii',
    url: 'c.nii',
    render: { layer: 'overlay', threshold: { heightThreshold: 2 } }
  })
  const observer = new QueryObserver(client.queryClient, image.queryParams)
  const stop = observer.subscribe(() => {})
  const { volume } = await image.load()
  expect([...volume!.data.values]).toEqual([Number.NaN, 2, 3])
  expect([...volume!.allValues]).toEqual([1, 2, 3])
  image.getData()!.setThreshold({ extentThreshold: 9 })
  await vi.waitFor(() =>
    expect(image.getData()!.volume!.extentThreshold).toBe(9)
  )
  expect([...image.getData()!.volume!.allValues]).toEqual([1, 2, 3])
  stop()
})

test('a clone starts from the frame that is shown', async () => {
  const openImage = () => () => ({
    dataType: ImageDataType.FLOAT32,
    numFrames: 3,
    surface: {}
  })
  const client = new BrainshowClientImpl({
    plugins: [{ name: 'frames', openImage }] as never
  })
  const image = client.openImage({ name: 'b.nii', url: 'b.nii', frame: 1 })
  expect((await image.clone().load()).frame).toBe(1)
  expect((await image.clone(undefined, 2).load()).frame).toBe(2)
  // E.g. from an old link
  expect((await image.clone(undefined, 9).load()).frame).toBe(2)
})

test('the frames of a GIFTI file are its arrays', async () => {
  const array = (values: number[]) =>
    `<DataArray Intent="NIFTI_INTENT_TIME_SERIES" DataType="NIFTI_TYPE_FLOAT32"
ArrayIndexingOrder="RowMajorOrder"
Dimensionality="1"
Dim0="${values.length}"
Encoding="ASCII"
Endian="LittleEndian">
<Data>${values.join(' ')}</Data>
</DataArray>`
  const text = `<?xml version="1.0" encoding="UTF-8"?>
<GIFTI Version="1.0" NumberOfDataArrays="2">
${array([1, 2, 3])}
${array([4, 5, 6])}
</GIFTI>`
  const open = openGiftiImage({
    extension: 'func.gii',
    properties: {},
    url: 'a'
  } as never)!
  const contents = await open({}, {
    loadFile: async () => new TextEncoder().encode(text).buffer
  } as never)
  expect(contents.numFrames).toBe(2)
  const { numVertices, loadData } = contents.surface.L!
  expect(numVertices).toBe(3)
  expect([...(await loadData(1))]).toEqual([4, 5, 6])
  const output = new Float32Array(3)
  expect([...(await loadData(0, output))]).toEqual([1, 2, 3])
})
