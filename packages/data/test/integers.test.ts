import { expect, test, vi } from 'vitest'
import { createBrainshowClient, ImageDataType, type Threshold } from '../src'

vi.stubGlobal('window', globalThis)

/** A single voxel with 1, two with 5 and the others with 0 */
const values = [1, 0, 0, 0, 5, 5, 0, 0]
const types = {
  UINT8: Uint8Array,
  INT16: Int16Array,
  INT32: Int32Array
}

const load = (type: keyof typeof types, threshold: Threshold) => {
  const openImage = () => () => ({
    dataType: ImageDataType[type],
    numFrames: 1,
    volume: {
      dims: [8, 1, 1],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: async (_: number, output = new types[type](8)) => {
        output.set(values)
        return output
      }
    },
    surface: {}
  })
  const client = createBrainshowClient({
    plugins: [{ name: 'integers', openImage }] as never
  })
  const render = { layer: 'region', atlas: false, threshold } as const
  return client.openImage({ name: 'a.nii', url: 'a.nii', render }).load()
}

test.each(Object.keys(types) as (keyof typeof types)[])(
  'thresholds hide the values of %s images',
  async (type) => {
    const height = await load(type, { heightThreshold: Number.MIN_VALUE })
    expect([...height.volume!.data.values]).toEqual(
      values.map((value) => value || NaN)
    )
    const extent = await load(type, { heightThreshold: 1, extentThreshold: 2 })
    expect([...extent.volume!.data.values]).toEqual(
      values.map((value) => (value === 5 ? 5 : NaN))
    )
    // Without thresholds, no memory is wasted
    const all = await load(type, {})
    expect(all.volume!.data.values).toBeInstanceOf(types[type])
  }
)
