import { expect, test } from "vitest"
import { hideLabels } from "#/view/layers"

test("hidden labels have no borders, as they become background", () => {
  const values = new Int16Array([0, 1, 2, 3, 1])
  const visible = [0, 0, 0, 255]
  const hidden = [0, 0, 0, 0]
  const all = [hidden, visible, visible, visible].flat()
  // Not copied if nothing changes
  expect(hideLabels(values, Uint8ClampedArray.from(all))).toBe(values)
  const one = [hidden, visible, hidden, hidden].flat()
  expect([...hideLabels(values, Uint8ClampedArray.from(one))]).toEqual([
    0, 1, 0, 0, 1,
  ])
  expect([...values]).toEqual([0, 1, 2, 3, 1])
})
