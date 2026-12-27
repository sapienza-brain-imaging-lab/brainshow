import type { GlmResult } from '@brainshow/bids/client'
import { expect, test } from 'vitest'
import { createSignalModel } from '../../src/page/model'

const design = [
  ['a', 'motion'],
  ['0', '1.5']
]

test('subjects have an adjusted design, and trials', () => {
  const events = [
    ['onset', 'duration', 'trial_type'],
    ['3.2', '16', 'b'],
    ['19.2', 'n/a', 'a']
  ]
  const info = { DegreesOfFreedom: 3.5, RepetitionTime: 0.8 }
  const adjusted = [['a'], ['0.5']]
  expect(
    createSignalModel({ design, adjusted, info, events } as GlmResult)
  ).toEqual({
    conditions: ['a'],
    design: [[0.5]],
    degreesOfFreedom: 3.5,
    repetitionTime: 0.8,
    trials: [
      { condition: 'b', onset: 3.2, duration: 16 },
      { condition: 'a', onset: 19.2, duration: 0 }
    ]
  })
})

test('groups only have their design', () => {
  expect(createSignalModel({ design } as GlmResult)).toEqual({
    conditions: ['a', 'motion'],
    design: [[0, 1.5]]
  })
})
