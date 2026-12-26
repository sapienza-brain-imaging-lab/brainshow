import { expect, test, vi } from 'vitest'
import {
  type Catalog,
  type CatalogImage,
  createBrainshowClient,
  createStore,
  findCatalogImage,
  getImageMenu,
  type ImageKind,
  type ImageOptions,
  isAtlas,
  showImage
} from '../src'

vi.stubGlobal('window', globalThis)

// Nothing is loaded
const openImage = () => () => {
  throw new Error()
}
const client = createBrainshowClient({ plugins: [{ name: 'test', openImage }] })

type Options = {
  topology?: string
  render?: ImageOptions['render']
  collection?: string
}

const image = (id: string, options: Options = {}): CatalogImage => {
  const { topology, render = { layer: 'background' }, collection } = options
  return {
    image: client.openImage({
      name: `${id}.nii`,
      url: id,
      space: 'MNI',
      topology,
      render
    }),
    name: id,
    collection: collection ?? 'anatomy',
    meshes: []
  }
}
const map = (id: string, options: Options = {}) =>
  image(id, { collection: 'maps', render: { layer: 'region' }, ...options })

const catalog: Catalog = {
  images: [
    image('T1w'),
    map('region'),
    image('sulc', { topology: 'fsLR' }),
    map('t', { render: { layer: 'overlay' }, collection: 'results' }),
    map('atlas', { render: { layer: 'region', atlas: true } })
  ],
  meshes: [],
  fiducials: []
}

test('each menu has a kind of images, by collection', () => {
  const getNames = (...options: [ImageKind, typeof isAtlas?]) =>
    getImageMenu(catalog, ...options).map(({ name, images }) => [
      name,
      ...images.map(({ name }) => name)
    ])
  expect(getNames('volumes')).toEqual([['anatomy', 'T1w']])
  expect(getNames('surfaces')).toEqual([['anatomy', 'sulc']])
  expect(getNames('maps')).toEqual([
    ['maps', 'region', 'atlas'],
    ['results', 't']
  ])
  expect(getNames('maps', isAtlas)).toEqual([['maps', 'atlas']])
})

test('images are found among those of their kind', () => {
  expect(findCatalogImage(catalog, 'maps', 'atlas')?.name).toBe('atlas')
  expect(findCatalogImage(catalog, 'volumes', 'atlas')).toBeUndefined()
  expect(findCatalogImage(catalog, 'maps')).toBeUndefined()
})

test('an image is shown as a clone, and only regions are atlases', () => {
  const [atlas] = getImageMenu(catalog, 'maps', isAtlas)[0]!.images
  const shown = showImage(atlas!, 'region')
  expect(shown).toMatchObject({ id: 'atlas', name: 'atlas', visible: true })
  expect(shown.image).not.toBe(atlas!.image)
  expect(shown.image.file).toBe(atlas!.image.file)
})

test('a store tells its changes, and only them', () => {
  const store = createStore(1)
  const listener = vi.fn()
  const stop = store.subscribe(listener)
  store.set(1)
  expect(listener).not.toHaveBeenCalled()
  store.set((value) => value + 1)
  expect(store.get()).toBe(2)
  expect(listener).toHaveBeenCalledOnce()
  stop()
  store.set(3)
  expect(listener).toHaveBeenCalledOnce()
})
