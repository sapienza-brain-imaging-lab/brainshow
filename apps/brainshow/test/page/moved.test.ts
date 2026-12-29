import { type Catalog, createStore, showImage } from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { type LeftWindow, moveWindow } from '../../src/page/moved'
import { toggleLink } from '../../src/page/views'
import { createWindow } from '../../src/page/window'
import { createImages } from './images'

vi.stubGlobal('window', globalThis)

const { image, map } = createImages()

const open = (subject: string, maps: string[], topology?: string): Catalog => ({
  space: 'MNI',
  topology,
  images: [
    { ...image(`${subject}/T1w`), name: 'T1w' },
    ...maps.map((name) => ({ ...map(`${subject}/${name}`), name }))
  ],
  meshes: [],
  fiducials: []
})

const create = (catalog: Catalog) =>
  createWindow(catalog, 'MNI', {
    images: catalog.images.map((entry) => entry.image.file.url)
  })

function leave(): LeftWindow {
  const catalog = open('1', ['faces', 'houses'])
  const state = create(catalog)
  state.stores.regions.set(
    catalog.images.slice(1).map((entry) => showImage(entry, 'region'))
  )
  const view = toggleLink(state.rows[0]![0]!, 'regions', state.stores)
  state.rows[0]![0] = toggleLink(view, 'background', state.stores)
  const regions = state.stores.regions.get()
  return {
    catalog,
    state,
    tables: regions.map(({ image }) => ({ image, kind: 'slice' })),
    frontImage: regions[0]!.image,
    signalRegion: regions[0]!.id,
    namingAtlases: createStore({
      surface: null,
      volume: regions[0]!.id
    }),
    missing: []
  }
}

test('tables, views and the region of the signal follow the images', () => {
  const left = leave()
  const [first] = left.state.stores.regions.get()
  const catalog = open('2', [first!.name])
  const other = left.state.stores.regions.get()[1]!
  const fresh = createWindow(catalog, 'MNI', { images: ['2/T1w'] })
  const moved = moveWindow(left, catalog, fresh)
  const { stores, rows, layout } = moved.state
  const [region] = stores.regions.get()
  expect(region?.id).toBe(`2/${first!.name}`)
  expect(stores.volume.get()?.id).toBe('2/T1w')
  expect(moved.tables).toEqual([{ image: region!.image, kind: 'slice' }])
  expect(moved.frontImage).toBe(region!.image)
  expect(moved.signalRegion).toBe(region!.id)
  expect(moved.namingAtlases).toEqual({ surface: null, volume: region!.id })
  expect(moved.gone).toEqual([other.name])
  // The view has its own copies
  const [view] = rows[0]!
  expect(layout).toBe(left.state.layout)
  expect(view!.unlinked).toEqual(['regions', 'background'])
  const [own] = view!.own.regions!.get()
  expect(own?.id).toBe(region!.id)
  expect(own!.image).not.toBe(region!.image)
  expect(view!.own.volume!.get()?.id).toBe('2/T1w')

  // It is told only once
  const namingAtlases = createStore(moved.namingAtlases)
  const again = moveWindow(
    { ...left, ...moved, namingAtlases, catalog },
    catalog,
    fresh
  )
  expect(again.gone).toEqual([])
  expect(again.missing).toHaveLength(1)
})

test('the layout changes if there are surfaces only in one of them', () => {
  const catalog = open('2', [], 'fsLR')
  const fresh = create(catalog)
  const { state } = moveWindow(leave(), catalog, fresh)
  expect(state.layout).toBe(fresh.layout)
  expect(state.rows).toBe(fresh.rows)
})
