import { expect, test } from "vitest"
import { getWheelFactor } from "#/view/GestureController"
import { rotate } from "#/view/rotate"
import { panSlice, zoomAround } from "#/view/SliceController"

const center: [number, number, number] = [2, -18, 10]

const onScreen = ([x, y, z, zoom]: number[], point: number[]) =>
  [x, y, z].map((offset, i) => point[i]! * zoom! + offset!)

test("the point under the pointer does not move", () => {
  const point: [number, number, number] = [30, -20, 10]
  let view = zoomAround([0, 0, 0, 1], 2, point, center)
  expect(view[3]).toBe(2)
  expect(onScreen(view, point)).toEqual(point)
  const other: [number, number, number] = [-5, 40, 0]
  const before = onScreen(view, other)
  view = zoomAround(view, 1.5, other, center)
  expect(onScreen(view, other)).toEqual(before)
})

test("smaller than at first, slices stay at the center", () => {
  const view = zoomAround([-30, 20, -10, 2], 0.25, [1, 2, 3], center)
  expect(view[3]).toBe(0.5)
  expect(onScreen(view, center)).toEqual(center)
  expect(zoomAround([0, 0, 0, 1], 2, [1, 2, 3], center)[3]).toBe(2)
  expect(zoomAround([0, 0, 0, 0.5], 0.1, center, center)[3]).toBe(0.25)
  expect(zoomAround([0, 0, 0, 9], 2, center, center)[3]).toBe(10)
  // Back to the original size, the original view
  expect(zoomAround(view, 2, [1, 2, 3], center).map(Math.abs)).toEqual([
    0, 0, 0, 1,
  ])
})

test("scrolling up zooms in, also when Shift makes it horizontal", () => {
  const event = { deltaX: 0, deltaY: -100, deltaMode: 0, ctrlKey: false }
  expect(getWheelFactor(event)).toBeGreaterThan(1)
  expect(getWheelFactor({ ...event, deltaX: -100, deltaY: 0 })).toBe(
    getWheelFactor(event),
  )
  expect(getWheelFactor({ ...event, deltaY: 100 })).toBeLessThan(1)
})

test("dragging moves slices as much as the pointer, whatever the zoom", () => {
  const tile = {
    axCorSag: 1,
    leftTopWidthHeight: [0, 0, 200, 100],
    // With a zoom of 2
    fovMM: [100, 50],
  }
  // Coronal: x to the right, and z upwards
  expect(panSlice([1, 2, 3, 2], tile, 20, 10)).toEqual([21, 2, -7, 2])
})

test("vectors turn counterclockwise on the screen, where y grows downwards", () => {
  const [x, y] = rotate([1, 0], 90)
  expect(x).toBeCloseTo(0)
  expect(y).toBeCloseTo(-1)
  const [backX, backY] = rotate(rotate([3, 4], 25), -25)
  expect(backX).toBeCloseTo(3)
  expect(backY).toBeCloseTo(4)
})
