import { expect, test } from 'vitest'
import { getResponses, summarize } from '../src'
import { getTicks } from '@brainshow/view/ui'
import { createScale } from '../src/ui/signal/drawing'

const conditions = ['a', 'b']

/** Of the documentation of the Matlab toolbox */
test('responses and errors are those of the linear model', () => {
  const series = {
    conditions,
    design: [[1, 0], [1, 0], [0, 1], [0, 1], [1, 1], [0, 0]],
    degreesOfFreedom: 3
  }
  const error = expect.closeTo(0.6731456, 6)
  expect(getResponses(series, [1, 2, 3, 5, 5, 1])).toEqual([
    { condition: 'a', mean: expect.closeTo(1.375, 9), error },
    { condition: 'b', mean: expect.closeTo(3.875, 9), error }
  ])
  // Without the degrees of freedom, as for groups
  const maps = {
    conditions,
    design: [[1, 0], [1, 0], [1, 0], [0, 1], [0, 1], [0, 1]]
  }
  const same = expect.closeTo(0.9128709, 6)
  expect(getResponses(maps, [1, 2, 3, 2, 4, 6])).toEqual([
    { condition: 'a', mean: expect.closeTo(2, 9), error: same },
    { condition: 'b', mean: expect.closeTo(4, 9), error: same }
  ])
})

test('responses also tell their group, if there are many', () => {
  const design = [[1, 0], [1, 0], [1, 0], [0, 1], [0, 1], [0, 1]]
  const groups = ['x', 'y']
  const model = { conditions: ['a', 'a'], groups, design }
  expect(getResponses(model, [1, 2, 3, 2, 4, 6])).toMatchObject([
    { condition: 'a', group: 'x' },
    { condition: 'a', group: 'y' }
  ])
})

test('there are no responses if they cannot be estimated', () => {
  const model = { conditions, design: [[1, 1], [0, 0], [1, 1]] }
  expect(getResponses(model, [1, 2, 3])).toBeUndefined()
  expect(getResponses(model, [1, 2])).toBeUndefined()
})

/** By column */
const signals = [
  [3, 0, 0],
  [0, 1, 0]
]

test('the first eigenvariate is what most signals share', () => {
  // The first one, whose amplitude is shared by both
  expect(summarize(signals)).toEqual([
    expect.closeTo(3 / Math.sqrt(2), 9),
    expect.closeTo(0, 9),
    expect.closeTo(0, 9)
  ])
  // Those of the same signal, with other amplitudes: the mean square is kept
  const same = [1, 2, 3].map((k) => [-1, 2, 4].map((value) => k * value))
  const scale = Math.sqrt((1 + 4 + 9) / 3)
  expect(summarize(same)).toEqual(
    [-1, 2, 4].map((value) => expect.closeTo(scale * value, 9))
  )
})

test('many signals have the same eigenvariate as with another method', () => {
  let seed = 1
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.45
  }
  const [frames, count] = [30, 80]
  const many = Array.from({ length: count }, () =>
    Array.from({ length: frames }, random)
  )
  // The power method, on the products of the frames
  let vector = Array.from({ length: frames }, () => 1)
  let value = 0
  for (let step = 0; step < 5000; step++) {
    const weights = many.map((s) => s.reduce((a, x, i) => a + x * vector[i]!, 0))
    const next = vector.map((_, i) =>
      many.reduce((a, s, j) => a + s[i]! * weights[j]!, 0)
    )
    value = Math.hypot(...next)
    vector = next.map((x) => x / value)
  }
  const sum = many.flat().reduce((a, x, i) => a + x * vector[i % frames]!, 0)
  const scale = Math.sign(sum) * Math.sqrt(value / count)
  expect(summarize(many)).toEqual(
    vector.map((x) => expect.closeTo(x * scale, 7))
  )
})

test('regions can also have a mean, without missing values', () => {
  expect(summarize([...signals, [Number.NaN, 5, 5]], 'mean')).toEqual([
    1.5, 0.5, 0
  ])
  expect(summarize([[1, 2]])).toEqual([1, 2])
  expect(summarize([[Number.NaN, 2]])).toBeUndefined()
  expect(summarize([])).toBeUndefined()
})

test('ticks are round values inside the range', () => {
  const getLabels = (min: number, max: number, steps: number) =>
    getTicks(min, max, steps).map(({ label }) => label)
  expect(getLabels(-0.33, 1.1, 4)).toEqual(['0.0', '0.5', '1.0'])
  expect(getLabels(0, 387, 5)).toEqual(['0', '100', '200', '300'])
})

test('scales can be upside down', () => {
  const scale = createScale([0, 10], [100, 0])
  expect([0, 5, 10].map(scale)).toEqual([100, 50, 0])
})
