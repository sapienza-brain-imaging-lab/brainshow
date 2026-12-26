import { cmapper } from '@niivue/niivue'
import {
  type BrainVolumeMap,
  getDefaultRenderOptions,
  getRenderState,
  ImageDataType,
  VolumeData
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { getBorder } from '#/view/borders'
import { getSolidColormap, prepareColormap } from '#/view/solidColors'
import { VolumeLayer } from '#/view/VolumeLayer'

vi.stubGlobal('window', globalThis)

/** A cube of 3 voxels in a volume of 5 */
const createCube = () =>
  Float32Array.from({ length: 125 }, (_, i) => {
    const voxel = [i % 5, Math.floor(i / 5) % 5, Math.floor(i / 25)]
    return voxel.every((x) => x > 0 && x < 4) ? 2 : NaN
  })
const center = 62

test('the border of a map does not contain what is inside', () => {
  const border = getBorder(createCube(), [5, 5, 5], 1)
  expect(border.filter((value) => value === 2)).toHaveLength(26)
  expect(border[center]).toBeNaN()
  // Nothing is above this value
  expect(getBorder(createCube(), [5, 5, 5], 3).every(Number.isNaN)).toBe(true)
})

test('values at the edge of the volume are on the border', () => {
  const border = getBorder(new Float32Array(27).fill(1), [3, 3, 3], 0)
  expect(border.filter((value) => value === 1)).toHaveLength(26)
})

test('the black border of a map is that of a label with all its shown values', () => {
  const data = new VolumeData({
    dataType: ImageDataType.FLOAT32,
    volume: {
      dims: [5, 5, 5],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: vi.fn()
    },
    surface: {}
  })
  data.values = createCube()
  const map = {
    data,
    render: getRenderState({
      ...getDefaultRenderOptions('region'),
      range: [2, 8],
      opacity: 0.2,
      outline: 'black'
    }),
    image: { file: { name: 'map.nii', url: 'map.nii' } }
  } as unknown as BrainVolumeMap
  const border = new VolumeLayer(data).updateBorder(map, 'region')
  expect(border.outlineBorder).toBe(-1)
  // Niivue draws the border from the label, which would also be seen
  expect(border.opacity).toBeGreaterThan(0)
  expect(border.opacity).toBeLessThan(1 / 255)
  const shown = Array.from(data.values, (value) => (value >= 2 ? 1 : 0))
  expect(shown).toContain(0)
  expect([...border.img!]).toEqual(shown)
  expect(border.img![center]).toBe(1)
  // The map itself does not change
  expect(data.values[center]).toBe(2)
})

test('regions without opacity still have their borders in slices', () => {
  const data = new VolumeData({
    dataType: ImageDataType.UINT8,
    volume: {
      dims: [2, 1, 1],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: vi.fn()
    },
    surface: {},
    colormapLabel: {
      lut: new Uint8ClampedArray([0, 0, 0, 0, 255, 0, 0, 255]),
      labels: ['', 'a']
    }
  })
  data.values = Uint8Array.of(0, 1)
  const update = (outline: 'black' | 'none') => {
    const options = getDefaultRenderOptions('region', true)
    const render = getRenderState({ ...options, opacity: 0, outline })
    const image = { file: { name: 'atlas.nii', url: 'atlas.nii' } }
    const map = { data, render, image } as unknown as BrainVolumeMap
    return new VolumeLayer(data).update(map, 'region')
  }
  // Niivue does not draw anything when it is zero
  expect(update('black').opacity).toBeGreaterThan(0)
  expect(update('black').opacity).toBeLessThan(1 / 255)
  expect(update('none').opacity).toBe(0)
})

test('solid colors are the same for all the values that are shown', () => {
  const lut = cmapper.colormap(prepareColormap(getSolidColormap('#ff9f0a')))
  expect([...lut.slice(3 * 4, 4 * 4)]).toEqual([255, 159, 10, 255])
  expect([...lut.slice(255 * 4)]).toEqual([255, 159, 10, 255])
  expect(lut[3]).toBe(0)
})
