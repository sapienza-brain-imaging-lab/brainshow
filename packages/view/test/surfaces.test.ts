import {
  type BrainSurfaceMap,
  type LayerKind,
  getDefaultRenderOptions,
  getRenderState,
  type OutlineMode
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { addLabelBorders } from '#/view/borders'
import { LayeredMesh } from '#/view/MeshController'
import { createSurfaceLayer, type SurfaceLayer } from '#/view/SurfaceLayer'

vi.stubGlobal('window', globalThis)

/** A strip of 10 vertices: each triangle has three consecutive ones */
const size = 10
const indices = Uint32Array.from({ length: (size - 2) * 3 }, (_, i) =>
  Math.floor(i / 3) + (i % 3)
)
const positions = Float32Array.from({ length: size * 3 }, (_, i) =>
  i % 3 === 0 ? i / 3 : i % 3 === 1 ? (i / 3) & 1 : 0
)
// Transparent, cyan, and a hidden label
const lut = Uint8ClampedArray.of(0, 0, 0, 0, 0, 200, 250, 255, 0, 0, 0, 0)

test('borders are inside the labels, and the background has none', () => {
  const values = [0, 0, 1, 1, 1, 1, 1, 1, 2, NaN]
  const { values: result, labels } = addLabelBorders(values, indices, { lut }, {
    opacity: 0.5,
    isBlack: false
  })
  expect([...result]).toEqual([-1, -1, 4, 4, 1, 1, 4, 4, -1, -1])
  const getColor = (label: number) => [
    ...labels.lut.subarray((label + 1) * 4, (label + 2) * 4)
  ]
  expect(getColor(-1)).toEqual([0, 0, 0, 0])
  expect(getColor(1)).toEqual([0, 200, 250, 128])
  expect(getColor(4)).toEqual([0, 200, 250, 255])
})

const createLayer = (
  layer: LayerKind,
  values: number[],
  { opacity = 1, outline = 'none' as OutlineMode } = {}
) => {
  const isAtlas = layer === 'region'
  const options = isAtlas
    ? { ...getDefaultRenderOptions('region', true), opacity, outline }
    : {
        ...getDefaultRenderOptions(layer),
        opacity,
        range: [0, 1] as [number, number]
      }
  return createSurfaceLayer(
    {
      data: {
        values: Float32Array.from(values),
        colormapLabel: isAtlas ? { lut, min: 0 } : null,
        cal_min: 0,
        cal_max: 1,
        cal_minNeg: NaN,
        cal_maxNeg: NaN
      },
      render: getRenderState(options)
    } as unknown as BrainSurfaceMap,
    layer,
    indices
  )
}

/** The colors that are sent to the graphics card */
function draw(...layers: SurfaceLayer[]) {
  let sent = new Uint8Array()
  const gl = new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'bufferData'
          ? (_target: unknown, data: ArrayBufferView) => {
              if (data instanceof Uint8Array) sent = data
            }
          : () => ({})
    }
  ) as WebGL2RenderingContext
  const white = new Uint8Array([255, 255, 255, 255])
  const mesh = new LayeredMesh(positions, indices, 'mesh', white, 1, true, gl)
  mesh.layers = layers
  mesh.updateMesh(gl)
  const stride = sent.length / size
  return Array.from({ length: size }, (_, i) => [
    ...sent.subarray((i + 1) * stride - 4, (i + 1) * stride - 1)
  ])
}

const everywhere = Array<number>(size).fill(1)
const white = [255, 255, 255]
const cyan = [0, 200, 250]

test('regions cover the overlays, whose colors add up', () => {
  const region = createLayer('region', [0, 0, 0, 0, 1, 1, 1, 1, 1, 1])
  const overlay = createLayer('overlay', everywhere.map((v) => v / 3))
  const one = draw(overlay)
  const two = draw(overlay, overlay)
  expect(one[0]).not.toEqual(white)
  expect(two[0]).toEqual(one[0]!.map((v) => Math.min(2 * v, 255)))
  const all = draw(overlay, region)
  expect(all.slice(0, 4)).toEqual(one.slice(0, 4))
  expect(all.slice(4)).toEqual(Array(6).fill(cyan))
})

test('the border of a region has its color, or is black', () => {
  const values = [0, 0, 1, 1, 1, 1, 1, 1, 1, 1]
  const getColors = (outline: OutlineMode) =>
    draw(createLayer('region', values, { opacity: 0, outline }))
  const rest = Array(6).fill(white)
  expect(getColors('color')).toEqual([white, white, cyan, cyan, ...rest])
  const black = [0, 0, 0]
  expect(getColors('black')).toEqual([white, white, black, black, ...rest])
})

test('overlays can be transparent', () => {
  const values = everywhere.map((v) => v / 3)
  const [opaque] = draw(createLayer('overlay', values))
  const half = createLayer('overlay', values, { opacity: 0.5 })
  const mix = (visible: number, amount: number) =>
    opaque!.map((v) => Math.min(Math.round(255 * visible + v * amount), 255))
  const isClose = (color: number[], expected: number[]) =>
    color.every((v, i) => Math.abs(v - expected[i]!) <= 1)
  expect(isClose(draw(half)[0]!, mix(0.5, 0.5))).toBe(true)
  expect(isClose(draw(half, half)[0]!, mix(0.25, 1))).toBe(true)
})
