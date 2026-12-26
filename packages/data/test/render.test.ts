import { expect, test } from "vitest"
import {
  checkRenderOptions,
  getDefaultRenderOptions,
  getRenderState,
  isAdditive,
} from "#/images/render"

test("overlays add up their colors, regions cover them", () => {
  expect(isAdditive("overlay")).toBe(true)
  expect(isAdditive("region")).toBe(false)
  expect(isAdditive("background")).toBe(false)
})

test("backgrounds are opaque, but can be darker", () => {
  const state = getRenderState({
    layer: "background",
    atlas: false,
    colormap: "bone",
    range: [0, 5],
    brightness: 0.5,
  })
  expect(state).toMatchObject({ opacity: 1, threshold: {}, outline: "none" })
})

test("atlases and other maps have different options", () => {
  const atlas = getDefaultRenderOptions("region", true)
  expect(() => checkRenderOptions(atlas, true)).not.toThrow()
  expect(() => checkRenderOptions(atlas, false)).toThrow()
  for (const layer of ["background", "overlay", "region"] as const) {
    const map = getDefaultRenderOptions(layer as "overlay")
    expect(() => checkRenderOptions(map, false)).not.toThrow()
    expect(() => checkRenderOptions(map, true)).toThrow()
  }
})
