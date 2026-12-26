import {
  getDefaultRenderOptions,
  type Label,
  type LabelColorMap
} from '@brainshow/data'
import { expect, test } from 'vitest'
import { describeValue } from '#/react/components/ValueTooltip'

const createLabels = (labels: Partial<Label>[]) =>
  ({ labels }) as unknown as LabelColorMap

test('values are rounded, and missing ones are ignored', () => {
  const map = {
    render: getDefaultRenderOptions('overlay'),
    colormapLabel: createLabels([])
  }
  expect(describeValue(map, [3.14159])).toBe('3.142')
  expect(describeValue(map, [-0.00123456])).toBe('-0.001235')
  expect(describeValue(map, [12345.6])).toBe('12346')
  expect(describeValue(map, [0])).toBe('0')
  expect(describeValue(map, [Number.NaN, 2])).toBe('2')
  expect(describeValue(map, [Number.NaN])).toBeUndefined()
  expect(describeValue(map, [])).toBeUndefined()
})

test('atlases have the names of their labels, also of the hidden ones', () => {
  const atlas = {
    render: getDefaultRenderOptions('region', true),
    colormapLabel: createLabels([
      { index: 1, name: 'V1', visible: true },
      { index: 3, name: 'V3', visible: false }
    ])
  }
  // The other map has the background there
  expect(describeValue(atlas, [0, 1])).toBe('V1')
  expect(describeValue(atlas, [3])).toBe('V3')
  expect(describeValue(atlas, [0, 2, Number.NaN])).toBeUndefined()
})
