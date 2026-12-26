import { expect, test, vi } from "vitest"
import {
  type BrainshowPlugin,
  createBrainshowClient,
  getDefaultRenderOptions,
  ImageDataType,
  type ImageLoadHook,
} from "@brainshow/data"
import {
  type Contrast,
  getThresholdTypes,
  isContrast,
  type Spm,
  type SpmThreshold,
  spmHook,
} from "../src"

// NiiVue looks for it, also when it only has to find the clusters
vi.stubGlobal("window", globalThis)

const size = 20
const contrast: Contrast = {
  Distribution: "T",
  DegreesOfFreedom: [1, 20],
  NumberOfContrasts: 1,
  ReselCounts: [1, 30, 300, 800],
  Smoothness: [3, 3, 3],
}

/** Three separate blocks, with 4 peaks: their volumes are 4, 100 and 27 voxels */
const values = new Float32Array(size ** 3)
const index = (x: number, y: number, z: number) =>
  x + y * size + z * size * size
const fill = ([x0, y0, z0]: number[], [nx, ny, nz]: number[]) => {
  for (let x = 0; x < nx!; x++)
    for (let y = 0; y < ny!; y++)
      for (let z = 0; z < nz!; z++)
        values[index(x0! + x, y0! + y, z0! + z)] = 3.6
}
const peaks = {
  small: index(1, 1, 1),
  large: index(6, 6, 6),
  second: index(14, 7, 7),
  medium: index(3, 15, 15),
}
fill([1, 1, 1], [4, 1, 1])
fill([6, 6, 6], [10, 5, 2])
fill([2, 14, 14], [3, 3, 3])
// Slopes, because all the voxels of a plateau would be peaks
for (let i = 0; i < values.length; i++)
  if (values[i]! > 0) values[i]! += (i % size) * 1e-3
for (const [peak, value] of [
  [peaks.small, 4],
  [peaks.large, 9],
  [peaks.second, 6],
  [peaks.medium, 5],
] as const)
  values[peak] = value

const openImage: BrainshowPlugin["openImage"] = (file) => {
  if (file.extension !== "test") return
  return () => ({
    dataType: ImageDataType.FLOAT32,
    numFrames: 1,
    volume: {
      dims: [size, size, size],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: async (_frame, output = new Float32Array(values.length)) => {
        output.set(values)
        return output
      },
    },
    surface: {},
  })
}
const client = createBrainshowClient({
  plugins: [{ name: "test", openImage }],
  imageLoadHooks: [spmHook],
})

const overlay = getDefaultRenderOptions("overlay")
let count = 0
async function getStats(threshold: SpmThreshold, metadata = contrast) {
  const name = `${count++}.test`
  const image = client.openImage({ name, url: name, render: { ...overlay, threshold } })
  Object.assign(image.file.metadata, metadata)
  const { volume } = await image.load()
  const stats = await (volume as unknown as Spm).stats()
  const find = (peak: number) =>
    stats!.peakStats.find(({ index }) => index === peak)
  return { volume: volume!, ...stats!, find }
}

test("each peak only belongs to its cluster, starting from the highest", async () => {
  const { clusterStats, peakStats, find } = await getStats({
    heightThreshold: 3.5,
  })
  expect(clusterStats.map(({ size }) => size)).toEqual([100, 27, 4])
  const [large, medium, small] = clusterStats.map(({ index }) => index)
  expect(find(peaks.large)!.cluster).toBe(large)
  expect(find(peaks.second)!.cluster).toBe(large)
  expect(find(peaks.medium)!.cluster).toBe(medium)
  expect(find(peaks.small)!.cluster).toBe(small)
  const indices = peakStats.map(({ index }) => index)
  expect(new Set(indices).size).toBe(indices.length)
  expect(peakStats[0]!.stat).toBe(9)
})

test("clusters below the extent threshold are not listed", async () => {
  const { volume, clusterStats, find } = await getStats({
    heightThreshold: 3.5,
    extentThreshold: 20,
  })
  expect(clusterStats.map(({ size }) => size)).toEqual([100, 27])
  expect(find(peaks.small)).toBeUndefined()
  expect(find(peaks.medium)!.cluster).toBe(clusterStats[1]!.index)
  expect(volume.clusterization!.count).toBe(2)
  expect(volume.unfilteredClusterization!.count).toBe(3)
  expect(volume.data.values[peaks.small]).toBeNaN()
})

test("small clusters are hidden also if the threshold is a probability", async () => {
  const { volume, clusterStats } = await getStats({
    heightThreshold: 3.5,
    extentThresholdP: 0.05,
  })
  expect(clusterStats.map(({ size }) => size)).toEqual([100, 27])
  expect(volume.extentThreshold).toBe(27)
  expect(volume.data.values[peaks.small]).toBeNaN()
})

test("the extent threshold does not change the false discovery rates", async () => {
  const all = await getStats({ heightThreshold: 3.5 })
  const some = await getStats({ heightThreshold: 3.5, extentThreshold: 20 })
  for (const [i, { pTopoFdr }] of some.clusterStats.entries()) {
    expect(pTopoFdr).toBeGreaterThan(0)
    expect(pTopoFdr).toBe(all.clusterStats[i]!.pTopoFdr)
  }
  for (const peak of [peaks.large, peaks.second, peaks.medium]) {
    expect(some.find(peak)!.pTopoFdr).toBe(all.find(peak)!.pTopoFdr)
    expect(some.find(peak)!.pFdr).toBe(all.find(peak)!.pFdr)
  }
})

test("without a contrast, probabilities are ignored", async () => {
  const image = client.openImage({
    name: "plain.test",
    url: "plain.test",
    render: {
      layer: "overlay",
      threshold: {
        heightThreshold: 3.5,
        heightThresholdP: 0.001,
        extentThresholdP: 0.05,
      } as SpmThreshold,
    },
  })
  const { volume } = await image.load()
  expect(volume!.heightThreshold).toBe(3.5)
  expect(volume!.clusterization!.count).toBe(3)
})

test("each frame has its own values and thresholds", async () => {
  const client = createBrainshowClient({
    plugins: [
      {
        name: "frames",
        openImage: () => () => ({
          dataType: ImageDataType.FLOAT32,
          numFrames: 2,
          volume: {
            dims: [10, 10, 10],
            pixdims: [1, 1, 1],
            affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
            loadData: async (frame, output = new Float32Array(1000)) =>
              // A few high values, or many lower ones
              output.map((_, i) => {
                const value = frame === 0 ? (i < 20 ? 6 : 0) : (i % 100) / 10
                output[i] = value
                return value
              }),
          },
          surface: {},
        }),
      },
    ],
    imageLoadHooks: [
      ({ file }) => {
        Object.assign(file.metadata, contrast)
      },
      spmHook,
    ],
  })
  const open = (url: string, frame: number) =>
    client.openImage({
      name: url,
      url,
      frame,
      render: {
        layer: "overlay",
        threshold: {
          heightThresholdP: 0.05,
          heightThresholdType: "FDR",
        } as SpmThreshold,
      },
    })
  const second = await open("second.nii", 1).load()

  const image = open("first.nii", 0)
  const first = await image.load()
  expect(first.volume!.heightThreshold).toBe(6)
  first.setFrame(1)
  // As if it was shown: otherwise, it is not updated
  const { queryClient } = client as any
  const { frame, volume } = await queryClient.fetchQuery(image.queryParams)
  expect(frame).toBe(1)
  expect(volume!.heightThreshold).toBe(second.volume!.heightThreshold)
  expect(volume!.heightThreshold).toBeLessThan(6)
})

const addContrast: ImageLoadHook = ({ file }) => {
  Object.assign(file.metadata, contrast)
}
const load = async (...imageLoadHooks: ImageLoadHook[]) => {
  const client = createBrainshowClient({
    plugins: [{ name: "test", openImage }],
    imageLoadHooks,
  })
  return client.openImage({ name: "a.test", url: "a.test" }).load()
}

test("only images with a contrast are statistical maps", async () => {
  const spm = await load(addContrast, spmHook)
  expect(spm.render.layer).toBe("overlay")
  expect(spm.volume).toHaveProperty("stats")
  const other = await load(spmHook)
  expect(other.render.layer).toBe("background")
  expect(other.volume).not.toHaveProperty("stats")
})

test("backgrounds with a contrast become overlays", async () => {
  const client = createBrainshowClient({
    plugins: [{ name: "test", openImage }],
    imageLoadHooks: [addContrast, spmHook],
  })
  const { render } = await client
    .openImage({ name: "a.test", url: "a.test", render: { layer: "background" } })
    .load()
  expect(render.layer).toBe("overlay")
})

test("regions with a contrast remain regions", async () => {
  const { render, volume } = await load(
    addContrast,
    () => ({ layer: "region", atlas: false }),
    spmHook,
  )
  expect(render.layer).toBe("region")
  expect(volume).toHaveProperty("stats")
})

const { Distribution, DegreesOfFreedom, ReselCounts } = contrast
const minimal: Contrast = { Distribution, DegreesOfFreedom }
const withResels: Contrast = { ...minimal, ReselCounts }

test("only the test and its degrees of freedom are required", () => {
  expect(isContrast(minimal)).toBe(true)
  expect(isContrast({ Distribution })).toBe(false)
  expect(isContrast({ DegreesOfFreedom })).toBe(false)
  const all = ["unc", "FWE", "FDR"]
  expect(getThresholdTypes(minimal)).toEqual({ height: ["unc", "FDR"], extent: [] })
  expect(getThresholdTypes(withResels)).toEqual({ height: all, extent: [] })
  expect(getThresholdTypes(contrast)).toEqual({ height: all, extent: all })
  // Without the counts, the smoothness is not enough
  expect(getThresholdTypes({ ...minimal, Smoothness: [3, 3, 3] }).extent).toEqual([])
})

test("height thresholds only need the fields that they use", async () => {
  const getHeight = async (
    heightThresholdType: "unc" | "FWE" | "FDR",
    metadata: Contrast,
  ) => {
    const threshold = { heightThresholdP: 0.001, heightThresholdType }
    return (await getStats(threshold, metadata)).volume.heightThreshold
  }
  // From the tables of Student's t
  expect(await getHeight("unc", minimal)).toBeCloseTo(3.552, 3)
  const [fdr, fwe] = [await getHeight("FDR", contrast), await getHeight("FWE", contrast)]
  expect(fdr).toBeGreaterThan(3)
  expect(fwe).toBeGreaterThan(4)
  expect(await getHeight("FDR", minimal)).toBe(fdr)
  expect(await getHeight("FWE", withResels)).toBe(fwe)
  expect(await getHeight("FWE", minimal)).toBe(-Infinity)
})

test("probabilities that cannot be computed are missing", async () => {
  const threshold = { heightThreshold: 3.5, extentThresholdP: 0.05 }
  const full = await getStats({ heightThreshold: 3.5 })
  const some = await getStats(threshold, minimal)
  // Nor is the extent threshold applied
  expect(some.clusterStats.map(({ size }) => size)).toEqual([100, 27, 4])
  expect(some.clusterStats[0]).toEqual({ index: expect.any(Number), size: 100 })
  const { pUnc, pFdr, Z } = full.find(peaks.large)!
  expect(some.find(peaks.large)).toMatchObject({ pUnc, pFdr, Z })
  expect(some.find(peaks.large)!.pFwe).toBeUndefined()
  expect(some.find(peaks.large)!.pTopoFdr).toBeUndefined()

  const { pFwe, pTopoFdr } = full.find(peaks.large)!
  const resels = await getStats(threshold, withResels)
  expect(resels.find(peaks.large)).toMatchObject({ pFwe, pTopoFdr })
  expect(resels.clusterStats[0]!.pFwe).toBeUndefined()
})

test("clusters of conjunctions have no false discovery rate, as in SPM", async () => {
  const conjunction = { ...contrast, NumberOfContrasts: 2 }
  expect(getThresholdTypes(conjunction).extent).toEqual(["unc", "FWE"])
  const threshold = { heightThreshold: 3.5, extentThresholdP: 0.05 }
  const { clusterStats } = await getStats(threshold, conjunction)
  expect(clusterStats.map(({ size }) => size)).toEqual([100, 27, 4])
  expect(clusterStats[0]!.pFwe).toBeDefined()
  expect(clusterStats[0]!.pTopoFdr).toBeUndefined()
})
