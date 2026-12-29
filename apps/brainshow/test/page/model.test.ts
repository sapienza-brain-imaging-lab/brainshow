import type { GlmContents } from '@brainshow/glm/client'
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
    createSignalModel({ design, adjusted, info, events } as GlmContents)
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

test('the columns of many groups are those of their subjects', () => {
  const design = [
    ['x - a', 'y - a'],
    ['1', '0'],
    ['0', '1']
  ]
  const rows = [
    ['subject', 'group', 'condition'],
    ['01', 'x', 'a'],
    ['02', 'y', 'a']
  ]
  expect(createSignalModel({ design, rows } as GlmContents)).toEqual({
    conditions: ['a', 'a'],
    groups: ['x', 'y'],
    design: [
      [1, 0],
      [0, 1]
    ]
  })
  // The names of the design are used, if there is only one group, or if a column
  // is not of a single one
  const { conditions } = createSignalModel({
    design: [['a'], ['1'], ['1']],
    rows
  } as GlmContents)
  expect(conditions).toEqual(['a'])
})

test('groups only have their design', () => {
  expect(createSignalModel({ design } as GlmContents)).toEqual({
    conditions: ['a', 'motion'],
    design: [[0, 1.5]]
  })
})
