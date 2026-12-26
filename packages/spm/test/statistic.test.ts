import type { BrainImage } from '@brainshow/data'
import { expect, test } from 'vitest'
import { isStatistic } from '#/index'

const contrast = { Distribution: 'T', DegreesOfFreedom: [1, 20] }

const check = (metadata: object, statistic?: string) =>
  isStatistic({
    file: { metadata, properties: { statisticalTest: statistic } }
  } as unknown as BrainImage)

test('the map of a contrast is not always its statistic', () => {
  expect(check(contrast)).toBe(true)
  expect(check(contrast, 't')).toBe(true)
  expect(check(contrast, 'F')).toBe(true)
  // The same metadata are also given to the map of the effect
  expect(check(contrast, 'effect')).toBe(false)
  expect(check({}, 't')).toBe(false)
})
