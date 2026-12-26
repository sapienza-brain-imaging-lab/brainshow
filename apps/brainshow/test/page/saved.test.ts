import type { Catalog } from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import {
  decodeWindow,
  encodeWindow,
  restoreWindow,
  type SavedWindow,
  saveWindow
} from '../../src/page/saved'
import { toggleLink } from '../../src/page/views'
import { createWindow } from '../../src/page/window'
import { createImages } from './images'

vi.stubGlobal('window', globalThis)

function open(hasRegion = true): Catalog {
  const { image, map } = createImages()
  const images = [image('T1w'), ...(hasRegion ? [map('region')] : [])]
  return { space: 'MNI', images, meshes: [], fiducials: [] }
}

async function save() {
  const state = createWindow(open(), 'MNI', { images: ['region', 'T1w'] })
  const [region] = state.stores.regions.get()
  region!.image = region!.image.clone(undefined, 1)
  const data = await region!.image.load()
  data.setRenderOptions((options) => ({ ...options, colormap: 'cool' }))
  region!.basinFilters = { minPeakDistance: 8 }
  region!.visible = false
  state.rows[0]![0] = toggleLink(state.rows[0]![0]!, 'zoom', state.stores)
  return saveWindow(state)
}

test('a window is the same after saving it as text', async () => {
  const saved = await save()
  const text = await encodeWindow(saved)
  expect(text).toMatch(/^[\w-]+$/)
  const decoded = (await decodeWindow(text))!
  expect(decoded).toEqual(JSON.parse(JSON.stringify(saved)))

  const { state, isComplete } = restoreWindow(open(), decoded)
  expect(isComplete).toBe(true)
  const [region] = state.stores.regions.get()
  expect(region).toMatchObject({
    visible: false,
    basinFilters: { minPeakDistance: 8 }
  })
  const { frame, render } = await region!.image.load()
  expect(frame).toBe(1)
  expect(render).toMatchObject({ layer: 'region', colormap: 'cool' })
  expect(state.rows[0]![0]!.unlinked).toEqual(['zoom'])
  await state.stores.volume.get()!.image.load()
  expect(JSON.parse(JSON.stringify(saveWindow(state))).rows).toEqual(
    decoded.rows
  )
})

test('images that are not available any more are skipped', async () => {
  const saved = await save()
  const { state, isComplete } = restoreWindow(open(false), saved)
  expect(isComplete).toBe(false)
  expect(state.stores.volume.get()?.id).toBe('T1w')
  expect(state.stores.regions.get()).toEqual([])
})

test('a background that is missing can be chosen later', async () => {
  const state = createWindow(open(), 'MNI', {})
  const [row] = state.rows
  row![0] = toggleLink(row![0]!, 'background', state.stores)
  const saved = await decodeWindow(await encodeWindow(saveWindow(state)))
  const { stores, rows } = restoreWindow(open(), saved!).state
  expect(stores.volume.get()).toBeUndefined()
  expect(stores.surface.get()).toBeUndefined()
  const own = rows[0]![0]!.own.volume!
  expect(own.get()).toBeUndefined()
  expect(own).not.toBe(stores.volume)
})

test('what is not a saved window is ignored', async () => {
  const saved = await save()
  const { values } = saved
  const decode = async (value: unknown) =>
    decodeWindow(await encodeWindow(value as SavedWindow))
  expect(await decode(saved)).toBeDefined()
  const invalid = [
    null,
    { ...saved, version: 3 },
    { ...saved, layout: 'unknown' },
    { ...saved, values: { ...values, camera: [0] } },
    { ...saved, values: { ...values, position: undefined } },
    { ...saved, rows: [[{ kind: 'slice', unlinked: ['zoom'], own: {} }]] }
  ]
  for (const value of invalid) expect(await decode(value)).toBeUndefined()
  expect(await decodeWindow('%')).toBeUndefined()
})
