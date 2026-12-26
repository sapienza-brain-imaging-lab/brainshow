import { expect, test } from "vitest"
import {
  getAngles,
  getCloserView,
  getRoll,
  interpolateAngles,
} from "#/view/angles"
import {
  findViewpoint,
  getCamera,
  mirrorCamera,
  viewpoints,
} from "#/view"

test("looks from the sides of the brain", () => {
  expect(getAngles([-1, 0, 0])[0]).toBeCloseTo(90)
  expect(getAngles([1, 0, 0])[0]).toBeCloseTo(270)
  expect(getAngles([0, 0, 1])[1]).toBeCloseTo(90)
})

test("turns along the shortest way", () => {
  expect(interpolateAngles([350, 0], [30, 20], 0.5)).toEqual([10, 10, 0])
  expect(interpolateAngles([30, 0], [350, 0], 0.5)).toEqual([10, 0, 0])
  expect(interpolateAngles([90, 5], [270, 0], 0)).toEqual([90, 5, 0])
  expect(interpolateAngles([90, 5], [270, 0], 1)).toEqual([270, 0, 0])
})

test("only turns as much as needed", () => {
  const left = [90, 0] as const
  // Already visible
  expect(getCloserView(left, [-1, 0, 0])).toBeUndefined()
  expect(getCloserView(left, [-1, 0.5, 0.3])).toBeUndefined()
  // The other side, the front, above and below, never from the vertical
  const turn = (direction: [number, number, number]) =>
    getCloserView(left, direction)!.map(Math.round)
  expect(turn([1, 0, 0])).toEqual([255, 0])
  expect(turn([0, 1, 0])).toEqual([165, 0])
  expect(turn([-0.1, 0, 1])).toEqual([90, 45])
  expect(turn([-0.1, 0, -1])).toEqual([90, -45])
  // The new view is good
  for (const direction of [[1, 0, 0], [0, 1, 0], [1, -1, 1]] as const)
    expect(
      getCloserView(getCloserView(left, [...direction])!, [...direction]),
    ).toBeUndefined()
})

test("a drag around the center turns what is seen", () => {
  // y grows downwards: from the right to the top
  expect(getRoll([10, 10], [20, 10], [10, 0])).toBeCloseTo(90)
  expect(getRoll([10, 10], [0, 9], [0, 11])).toBeCloseTo(11.42, 1)
  expect(interpolateAngles([0, 0, 170], [0, 0, -170], 0.5)[2]).toBe(180)
})

test("the right hemisphere is seen from the opposite side", () => {
  for (const viewpoint of viewpoints) {
    const camera = getCamera(viewpoint)
    expect(findViewpoint(camera)).toBe(viewpoint)
    expect(findViewpoint(mirrorCamera(mirrorCamera(camera)))).toBe(viewpoint)
  }
  expect(findViewpoint(mirrorCamera(getCamera("lateral")))).toBe("medial")
  expect(findViewpoint([...getCamera("lateral").slice(0, 2), 30] as never)).toBe(
    undefined
  )
})
