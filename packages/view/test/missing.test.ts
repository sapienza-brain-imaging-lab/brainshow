import { expect, test } from 'vitest'
import { blackenTransparent, replaceMissing } from '#/view/layers'

const positive = { cal_min: 1, cal_minNeg: NaN, cal_maxNeg: NaN }

test('missing values are below the minimum', () => {
  const values = Float32Array.of(NaN, 2, 0)
  const replaced = replaceMissing(values, positive)
  expect(replaced[0]).toBeLessThan(positive.cal_min)
  expect([...replaced].slice(1)).toEqual([2, 0])
  // Those of the image do not change
  expect(values[0]).toBeNaN()
})

test('missing values are between the negative and the positive ones', () => {
  const range = { cal_min: 1, cal_minNeg: -5, cal_maxNeg: -1 }
  expect(replaceMissing(Float32Array.of(NaN, -3), range)[0]).toBe(-1)
})

test('values are not copied if none is missing', () => {
  for (const values of [Uint8Array.of(0, 1), Float32Array.of(0, 1)])
    expect(replaceMissing(values, positive)).toBe(values)
})

test('transparent colors are black', () => {
  const lut = Uint8ClampedArray.of(255, 127, 0, 0, 255, 196, 0, 64)
  expect([...blackenTransparent(lut)]).toEqual([0, 0, 0, 0, 255, 196, 0, 64])
})
