import { findViewpoint, getValues } from '@brainshow/view'
import { expect, test, vi } from 'vitest'
import { createLayout } from '../../src/page/layouts'
import { getStores, toggleLink } from '../../src/page/views'
import { createWindow } from '../../src/page/window'
import { createImages } from './images'

vi.stubGlobal('window', globalThis)

function create(request = {}) {
  const { image, map } = createImages()
  const images = [image('T1w'), image('T2w'), map('region')]
  const places = { space: 'MNI', topology: 'fsLR' }
  return createWindow(
    { ...places, images, meshes: [], fiducials: [] },
    'MNI',
    request
  )
}

test('a window starts with what was requested', () => {
  const { layout, rows, stores } = create({
    images: ['region', 'missing', 'T2w', 'T1w']
  })
  const parameters = getValues(stores)
  expect(layout).toBe('surface+slices')
  expect(rows.map((row) => row.length)).toEqual([2, 3])
  expect(parameters.volume?.id).toBe('T2w')
  expect(parameters.surface).toBeUndefined()
  expect(parameters.regions.map(({ id }) => id)).toEqual(['region'])
  expect(parameters.overlays).toEqual([])
  expect(parameters.surfaceType).toBe('inflated')
  expect(create().stores.volume.get()).toBeUndefined()
  expect(create({ surfaceType: 'flat' }).stores.surfaceType.get()).toBe('flat')
})

test('a view has its own values only while it is not linked', () => {
  const { stores, rows } = create()
  const view = rows[1]![0]!
  expect(getStores(stores, view)).toEqual(stores)
  const own = toggleLink(view, 'zoom', stores)
  const shown = getStores(stores, own)
  // It starts from what it was showing
  const { sliceZoom } = getValues(stores)
  expect(shown.sliceZoom.get()).toEqual(sliceZoom)
  shown.sliceZoom.set([1, 2, 3, 4])
  shown.sliceRolls.set([1, 0, 0])
  expect(stores.sliceZoom.get()).toEqual(sliceZoom)
  expect(stores.sliceRolls.get()).toEqual([1, 0, 0])

  const linked = toggleLink(own, 'zoom', stores)
  expect(getStores(stores, linked).sliceZoom).toBe(stores.sliceZoom)
  // It finds them again
  const again = toggleLink(linked, 'zoom', stores)
  expect(getStores(stores, again).sliceZoom.get()).toEqual([1, 2, 3, 4])
})

test('the options of the images of a view are its own', async () => {
  const { stores, rows } = create({ images: ['region'] })
  const [region] = stores.regions.get()
  region!.image = region!.image.clone(undefined, 2)
  const shared = region!.image
  await shared.load()
  const view = toggleLink(rows[0]![0]!, 'regions', stores)
  const own = getStores(stores, view).regions.get()[0]!.image
  expect(own).not.toBe(shared)
  const ownData = await own.load()
  expect(ownData.frame).toBe(2)
  ownData.setRenderOptions((options) => ({ ...options, colormap: 'cool' }))
  expect(own.getData()!.render).toMatchObject({ colormap: 'cool' })
  expect(shared.getData()!.render).not.toMatchObject({ colormap: 'cool' })
})

test('medial views have their own viewpoint', () => {
  const [lateral, medial] = createLayout('split')
  expect(lateral!.every(({ unlinked }) => unlinked.length === 0)).toBe(true)
  for (const { unlinked, own } of medial!) {
    expect(unlinked).toEqual(['viewpoint'])
    expect(findViewpoint(own.camera!.get())).toBe('medial')
  }
})
