import { NVImage } from "@niivue/niivue"
import {
  type BrainSurfaceMap,
  type BrainVolumeMap,
  getDefaultRenderOptions,
  getRenderState,
  ImageDataType,
  type LUT,
  type NumberArray,
  type RenderOptions,
  VolumeData,
} from "@brainshow/data"
import { expect, test, vi } from "vitest"
import { createSurfaceLayer } from "#/view/SurfaceLayer"
import { VolumeLayer } from "#/view/VolumeLayer"

/** Of a single triangle */
const indices = new Uint32Array([0, 1, 2])

type ImageFileInfo = ConstructorParameters<typeof VolumeData>[0]

// The model does not use NiiVue: here the results are compared

// NiiVue looks for it
vi.stubGlobal("window", globalThis)

function createRandom(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

const dims: NumberArray<3> = [7, 5, 4]
const pixdims: NumberArray<3> = [2, 3, 4]
const affines: Record<string, NumberArray<16>> = {
  RAS: [2, 0, 0, -6, 0, 3, 0, -5, 0, 0, 4, -8, 0, 0, 0, 1],
  LAS: [-2, 0, 0, 6, 0, 3, 0, -5, 0, 0, 4, -8, 0, 0, 0, 1],
  // Sagittal slices, slightly oblique
  oblique: [0.1, 0.2, 3.9, -8, -2, 0.1, 0.2, 6, 0.1, -3, 0.1, 5, 0, 0, 0, 1],
}

function createVolume(affine: NumberArray<16>, info: Partial<ImageFileInfo> = {}) {
  const data = new VolumeData({
    dataType: ImageDataType.FLOAT32,
    numFrames: 1,
    volume: { dims, pixdims, affine, loadData: vi.fn() },
    surface: {},
    ...info,
  } as unknown as ImageFileInfo)
  for (let i = 0; i < data.values.length; i++) data.values[i] = i + 1
  data.setRange(info as ImageFileInfo)
  return data
}

function createMap(data: VolumeData, options: RenderOptions) {
  return {
    data,
    render: getRenderState(options),
    image: { file: { name: "map.nii", url: "map.nii" } },
  } as unknown as BrainVolumeMap
}

test.each(Object.entries(affines))("finds the voxels of a %s volume", (_, affine) => {
  const data = createVolume(affine)
  const layer = new VolumeLayer(data)
  const random = createRandom(1)
  for (let i = 0; i < 200; i++) {
    const [x, y, z] = dims.map((n) => random() * (n - 1)) as NumberArray<3>
    const mm = data.vox2mm([x, y, z])
    const voxel = layer.mm2vox(mm) as unknown as NumberArray<3>
    expect(data.getValue(...data.mm2vox(mm)!)).toBe(layer.getValue(...voxel))
  }
  expect(data.mm2vox(data.vox2mm([dims[0] + 1, 0, 0]))).toBeUndefined()
  expect(data.mm2vox(data.vox2mm([-1, 0, 0]))).toBeUndefined()
})

test.each(Object.entries(affines))("draws a %s volume as NiiVue would", (_, affine) => {
  const data = createVolume(affine)
  const layer = new VolumeLayer(data)
  const expected = new NVImage()
  expected.hdr = NVImage.createNiftiHeader(dims, pixdims, affine, 16)
  expected.init(
    new ArrayBuffer(),
    "", "gray", 1, null, NaN, NaN, true, 0.02, false, false, "", 0, 0, NaN, NaN,
    true, null, 0,
    data.values.buffer as never,
  )
  for (const key of [
    "hdr", "dimsRAS", "pixDimsRAS", "permRAS", "matRAS", "toRAS", "toRASvox",
    "frac2mm", "frac2mmOrtho", "mm000", "mm100", "mm010", "mm001",
    "img2RASstep", "img2RASstart", "originalAffine", "nFrame4D",
    "nTotalFrame4D", "nVox3D", "frame4D",
  ] as const)
    // The header also has functions, different for each instance
    expect(JSON.stringify(layer[key]), key).toBe(JSON.stringify(expected[key]))
  expect(layer.img).toBe(data.values)
})

test("the options of a layer become what NiiVue reads", () => {
  const data = createVolume(affines.RAS!, { cal_min: 0, cal_max: 10 })
  const layer = new VolumeLayer(data)
  const overlay = getDefaultRenderOptions("overlay")
  layer.update(
    createMap(data, {
      ...overlay,
      colormap: "redyell",
      opacity: 0.5,
      range: [2, 8],
    }),
    "overlay",
  )
  const shown = { colormap: "redyell", opacity: 0.5, cal_min: 2, cal_max: 8 }
  expect(layer).toMatchObject(shown)
  expect(layer).toMatchObject({ outlineBorder: 0, isAdditiveBlend: true })
  // Without a range, the one of the file is used
  layer.update(createMap(data, getDefaultRenderOptions("region")), "region")
  expect(layer).toMatchObject({ cal_min: 0, cal_max: 10 })
  expect(layer.isAdditiveBlend).toBe(false)
})

test("darker backgrounds: volumes are over black, surfaces are not", () => {
  const data = createVolume(affines.RAS!)
  const map = createMap(data, {
    layer: "background",
    atlas: false,
    colormap: "bone",
    range: [0, 5],
    brightness: 0.5,
  })
  const layer = new VolumeLayer(data).update(map, "background")
  expect(layer.opacity).toBe(0.5)
  expect(
    createSurfaceLayer(map as unknown as BrainSurfaceMap, "background", indices),
  ).toMatchObject({ opacity: 1, brightness: 0.5, cal_min: 0, cal_max: 5 })
})

test("a background on a surface has no holes below its range", () => {
  const values = Float32Array.of(NaN, -2, 0.1, 3)
  const map = {
    data: { values, colormapLabel: null },
    render: {
      ...getDefaultRenderOptions("background", false),
      range: [0.1, 2],
    },
  } as unknown as BrainSurfaceMap
  const min = Math.fround(0.1)
  const background = createSurfaceLayer(map, "background", indices)
  expect(background.cal_min).toBe(min)
  expect([...(background.values as Float32Array)]).toEqual([NaN, min, min, 3])
  // The others show what is under them
  expect(createSurfaceLayer(map, "overlay", indices).values).toBe(values)
})

test("atlases have borders, and a table without the wrong colors", () => {
  const lut = Uint8ClampedArray.from({ length: 300 * 4 }, (_, i) => i % 251)
  const colormapLabel: LUT = { lut, min: 0, max: 299 }
  const data = createVolume(affines.RAS!, { colormapLabel })
  const layer = new VolumeLayer(data)
  const atlas = getDefaultRenderOptions("region", true)
  layer.update(createMap(data, { ...atlas, outline: "black" }), "region")
  expect(layer.outlineBorder).toBe(-1)
  layer.update(createMap(data, atlas), "region")
  expect(layer.outlineBorder).toBe(1)

  expect(layer.labels).toBe(colormapLabel)
  const table = layer.colormapLabel!
  const padding = -table.min!
  // The first 2/256 of the table are never used
  expect(padding / (table.lut.length / 4)).toBeGreaterThan(2 / 256)
  expect(table.lut.slice(padding * 4)).toEqual(lut)
  // Without labels there are no borders
  const map = createMap(createVolume(affines.RAS!), {
    ...atlas,
    outline: "black",
  })
  expect(new VolumeLayer(map.data).update(map, "region").outlineBorder).toBe(0)
})

test("a volume of integers can become one of floating point numbers", () => {
  const data = createVolume(affines.RAS!, { dataType: ImageDataType.UINT8 })
  const layer = new VolumeLayer(data)
  const map = createMap(data, getDefaultRenderOptions("region"))
  expect(layer.update(map, "region").hdr!.datatypeCode).toBe(ImageDataType.UINT8)
  // As when a threshold hides some of them
  data.values = Float32Array.from(data.values)
  data.values[0] = NaN
  const { hdr, img } = layer.update(map, "region")
  expect(hdr!.datatypeCode).toBe(ImageDataType.FLOAT32)
  expect(hdr!.numBitsPerVoxel).toBe(32)
  expect(img![0]).toBeNaN()
})
