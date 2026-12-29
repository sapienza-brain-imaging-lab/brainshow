import { expect, test } from 'vitest'
import { moveCondition, sortConditions } from '#/ui/signal/order'

test('conditions can be moved up and down', () => {
  const names = ['a', 'b', 'c']
  expect(moveCondition([], names, 0, 2)).toEqual(['b', 'c', 'a'])
  expect(moveCondition([], names, 2, 0)).toEqual(['c', 'a', 'b'])
  expect(moveCondition(['c', 'a', 'b'], ['c', 'a', 'b'], 1, 2)).toEqual([
    'c',
    'b',
    'a'
  ])
})

test('models with other conditions share the order of those that they have', () => {
  const order = ['c', 'a', 'b']
  expect(sortConditions(['a', 'c'], order)).toEqual(['c', 'a'])
  expect(sortConditions(['a', 'x', 'y'], order)).toEqual(['a', 'x', 'y'])
  // "x" goes before "a", and the first model does not change
  const changed = moveCondition(order, ['a', 'x', 'y'], 1, 0)
  expect(sortConditions(['a', 'x', 'y'], changed)).toEqual(['x', 'a', 'y'])
  expect(sortConditions(['a', 'b', 'c'], changed)).toEqual(order)
})
