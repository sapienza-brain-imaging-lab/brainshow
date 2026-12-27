import type { Catalog, ShownImage } from '@brainshow/data'
import { createStores, defaultCamera, type Stores } from '@brainshow/view'
import { expect, test } from 'vitest'
import { createLayout, layouts } from '../../src/page/layouts'
import {
  getCameraTowards,
  getLayoutViews,
  getTableViews,
  selectViews
} from '../../src/page/table'

test('only the views of a kind are above a table', () => {
  for (const { value } of layouts) {
    const rows = createLayout(value)
    const only = getLayoutViews(value)
    for (const kind of ['surface', 'slice'] as const) {
      const selected = selectViews(rows, kind)
      expect(selected.flat().every((view) => view.kind === kind)).toBe(true)
      expect(selected.length > 0).toBe(!only || only === kind)
    }
  }
})

test('surfaces are only turned towards what cannot be seen', () => {
  const stores = createStores({
    surfaceType: 'inflated',
    camera: defaultCamera
  }) as Stores
  const turn = (
    layout: 'surface+slices' | 'split' | 'surface',
    hemisphere: 'L' | 'R',
    x: number
  ) =>
    getCameraTowards(stores, createLayout(layout).flat(), hemisphere, [
      x,
      0,
      0
    ])
  // From the left, i.e. the lateral side
  expect(turn('surface+slices', 'L', -1)).toBeUndefined()
  expect(turn('surface+slices', 'R', 1)).toBeUndefined()
  // The medial side: 270 degrees are from the right, with some margin
  for (const azimuth of [
    turn('surface+slices', 'L', 1),
    turn('surface+slices', 'R', -1)
  ])
    expect(Math.abs(azimuth![0] - 270)).toBeLessThanOrEqual(15.01)
  // There already are medial views
  expect(turn('split', 'L', 1)).toBeUndefined()
  // Both are seen from the left: the right one is behind
  expect(turn('surface', 'L', -1)).toBeUndefined()
  expect(turn('surface', 'R', 1)![0]).toBeGreaterThan(180)
  stores.surfaceType.set('flat')
  expect(turn('surface+slices', 'L', 1)).toBeUndefined()
})

test('surfaces are above the table of a map that cannot be in the slices', () => {
  const image = {
    file: { space: 'A', topology: 'fsLR' },
    getData: () => ({ volume: {} }),
    getValueAt: () => undefined
  }
  const getViews = (space: string) =>
    getTableViews(
      { space, topology: 'fsLR', fiducials: [] } as unknown as Catalog,
      { image } as unknown as ShownImage
    )
  expect(getViews('A')).toBe('slice')
  expect(getViews('B')).toBe('surface')
})
