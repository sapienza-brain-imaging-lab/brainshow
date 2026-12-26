import { expect, test } from 'vitest'
import { spm_P_RF } from '#/randomfield'

// The results of the original function
test.each([
  ['T', [1, 20], 1, [0.01829756426, 0.0007235042438, 25.52443238]],
  ['F', [2, 100], 1, [0.9966549858, 0.04460811373, 127.7858188]],
  ['T', [1, 20], 2, [1.184052856e-12, 2.010311197e-12, 0.5889798686]],
  ['F', [2, 100], 2, [8.381474699e-5, 1.64675382e-6, 50.89908316]]
] as const)('random field of %s, df %j, %i contrasts', (STAT, df, n, expected) => {
  const actual = spm_P_RF(1, 2, 3, [...df], STAT, [1, 30, 300, 800], n)
  const values = Array.isArray(actual) ? actual : Object.values(actual)
  for (const [i, value] of expected.entries())
    expect(values[i]! / value).toBeCloseTo(1, 3)
})
