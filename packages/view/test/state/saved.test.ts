import type { Catalog } from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import {
  areSavedValues,
  decodeText,
  encodeText,
  restoreValues,
  saveValues
} from '#/state'
import { createImages } from './images'

vi.stubGlobal('window', globalThis)

const open = (hasRegion = true): Catalog => {
  const { image, map } = createImages()
  const images = [image('T1w'), ...(hasRegion ? [map('region')] : [])]
  return { space: 'MNI', images, meshes: [], fiducials: [] }
}

const item = {
  id: 'region',
  visible: false,
  basinFilters: { minPeakDistance: 8 },
  frame: 1
}

test('only what was saved is restored', async () => {
  const saved = { regions: [item], camera: [1, 2] as const }
  const { values, isComplete } = restoreValues(open(), saved)
  expect(isComplete).toBe(true)
  expect(Object.keys(values).sort()).toEqual(['camera', 'regions'])
  await values.regions![0]!.image.load()
  expect(saveValues(values)).toMatchObject(saved)
})

test('images that are not available any more are skipped', () => {
  const volume = { id: 'T1w', visible: true }
  const { values, isComplete } = restoreValues(open(false), {
    volume,
    regions: [item]
  })
  expect(isComplete).toBe(false)
  expect(values.volume?.id).toBe('T1w')
  expect(values.regions).toEqual([])
})

test('any value can be in an address', async () => {
  const text = await encodeText({ regions: [item] })
  expect(text).toMatch(/^[\w-]+$/)
  expect(await decodeText(text)).toEqual({ regions: [item] })
  expect(await decodeText(text.slice(0, -20))).toBeUndefined()
  expect(await decodeText('%')).toBeUndefined()
})

test('what is not a saved value is noticed', () => {
  expect(areSavedValues({ regions: [item], surfaceType: 'flat' })).toBe(true)
  const invalid = [
    null,
    [],
    { unknown: 1 },
    { camera: [0] },
    { position: undefined },
    { regions: [{ ...item, frame: -1 }] },
    { regions: [{ ...item, frame: 0.5 }] },
    { regions: [{ ...item, id: 3 }] },
    { regions: [{ ...item, basinFilters: { minSize: 'all' } }] }
  ]
  for (const value of invalid) expect(areSavedValues(value)).toBe(false)
})
