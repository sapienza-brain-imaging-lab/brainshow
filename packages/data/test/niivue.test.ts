import { cmapper, Niivue } from "@niivue/niivue"
import { expect, test, vi } from "vitest"
import type { ColorMap, LUT, NumberArray } from "../src"
import { clusterizeVolume } from "#/images/clusters"
import { labelColorMap } from "#/images/lut"
import type { ImageFileContents } from "#/images/types"

// The model does not use NiiVue: here the results are compared

// NiiVue looks for it
vi.stubGlobal("window", globalThis)

function createRandom(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

test("finds the same clusters as NiiVue", () => {
  const size: NumberArray<3> = [17, 13, 11]
  const random = createRandom(7)
  for (const density of [0.05, 0.15, 0.3, 0.6, 1]) {
    const values = Float32Array.from({ length: 17 * 13 * 11 }, () =>
      random() < density ? 1 : NaN,
    )
    const mask = Uint32Array.from(values, (v) => (Number.isNaN(v) ? 0 : 1))
    const [count, labels] = new Niivue().bwlabel(mask as never, size as never, 18)
    const clusters = clusterizeVolume(values, size)
    expect(clusters.count).toBe(count)
    expect(clusters.labels).toEqual(labels)
    expect(clusters.size.reduce((a, b) => a + b, 0)).toBe(
      mask.reduce((a, b) => a + b, 0),
    )
  }
})

test.each([
  ["all", { I: [0, 1, 2] }],
  ["sparse", { I: [2, 7, 4], A: [255, 128, 255] }],
  ["without values", {}],
])("makes the same table of labels as NiiVue: %s", (_, items) => {
  const colors = { R: [1, 2, 3], G: [4, 5, 6], B: [7, 8, 9], ...items }
  const { lut, min = 0, max } = cmapper.makeLabelLut(colors as ColorMap)
  const contents = { colormapLabel: colors } as unknown as ImageFileContents
  labelColorMap(contents, () => {})
  const table = contents.colormapLabel as LUT
  expect(table.max).toBe(max)
  // Ours always starts from zero
  expect([...table.lut.slice(min * 4)]).toEqual([...lut])
  expect(table.lut.slice(0, min * 4).every((c) => c === 0)).toBe(true)
})
