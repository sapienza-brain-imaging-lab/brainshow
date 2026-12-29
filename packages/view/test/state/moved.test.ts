import {
  type Catalog,
  type CatalogImage,
  type OverlayOptions,
  type ShownImage,
  showImage
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { moveValues } from '#/state'
import { createImages } from './images'

vi.stubGlobal('window', globalThis)

const { client, image, map } = createImages()

const overlay = (id: string, name: string) =>
  map(id, { name, render: { layer: 'overlay' } })

const open = (images: CatalogImage[], space = 'MNI'): Catalog => ({
  space,
  images,
  meshes: [],
  fiducials: []
})

const common = map('all/atlas', { name: 'atlas', collection: 'maps (all)' })
const first = open([
  image('1/T1w', { name: 'T1w' }),
  overlay('1/faces', 'faces'),
  overlay('1/houses', 'houses'),
  common
])
const second = open([
  image('2/T1w', { name: 'T1w' }),
  overlay('2/faces', 'faces'),
  map('2/atlas', { name: 'atlas' }),
  common
])

const show = ({ images }: Catalog, id: string, layer: 'overlay' | 'region') =>
  showImage(images.find(({ image }) => image.file.url === id)!, layer)

const getIds = (items: ShownImage[] = []) => items.map(({ id }) => id)

test('images are replaced by those with the same name', async () => {
  const faces = show(first, '1/faces', 'overlay')
  faces.visible = false
  faces.basinFilters = { minPeakDistance: 8 }
  const data = await faces.image.load()
  data.setRenderOptions({
    ...(data.render as OverlayOptions),
    colormap: 'cool',
    opacity: 0.5,
    range: [2, 7],
    threshold: { heightThreshold: 3 }
  })
  const { values, missing, replaced } = moveValues(first, second, {
    overlays: [faces]
  })
  const [moved] = values.overlays!
  expect(moved).toMatchObject({
    id: '2/faces',
    visible: false,
    basinFilters: { minPeakDistance: 8 }
  })
  expect(missing).toEqual([])
  expect(replaced.get(faces.image)).toBe(moved!.image)
  const expected = {
    colormap: 'cool',
    opacity: 0.5,
    range: [2, 7],
    threshold: { heightThreshold: 3 }
  }
  // Also before it is loaded, if the subject changes again
  expect(moved!.image.render).toMatchObject(expected)
  expect((await moved!.image.load()).render).toMatchObject(expected)
})

test('an automatic range is computed again', async () => {
  const faces = show(first, '1/faces', 'overlay')
  const data = await faces.image.load()
  // All the values are zero
  data.setRenderOptions({
    ...(data.render as OverlayOptions),
    colormap: 'cool',
    range: [0, 1]
  })
  const { values } = moveValues(first, second, { overlays: [faces] })
  const { render } = await values.overlays![0]!.image.load()
  expect(render).toMatchObject({ colormap: 'cool' })
  expect((render as OverlayOptions).range).toBeUndefined()
})

test('the images of everybody are still the same', () => {
  const regions = [show(first, 'all/atlas', 'region')]
  const { values } = moveValues(first, second, { regions })
  expect(getIds(values.regions)).toEqual(['all/atlas'])
  // Those that were of whom was shown are replaced, if possible
  const everybody = open([{ ...common, collection: 'maps' }])
  const own = [show(everybody, 'all/atlas', 'region')]
  expect(
    getIds(moveValues(everybody, second, { regions: own }).values.regions)
  ).toEqual(['2/atlas'])
  expect(
    getIds(moveValues(everybody, first, { regions: own }).values.regions)
  ).toEqual(['all/atlas'])
})

test('the anatomy of a group is not kept for a subject', () => {
  const brain = image('all/brain', { name: 'brain' })
  const volume = showImage(brain, 'background')
  const inOthers = { ...brain, collection: 'anatomy (all)' }
  const subject = open([...second.images, inOthers])
  const everybody = open([brain])
  expect(moveValues(everybody, subject, { volume }).values).toEqual({})
  // It was chosen while looking at another subject
  const chosen = { volume: showImage(inOthers, 'background') }
  const { values } = moveValues(first, subject, chosen)
  expect(values.volume?.id).toBe('all/brain')
})

test('what is missing comes back in its place', () => {
  const overlays = [
    show(first, '1/houses', 'overlay'),
    show(first, '1/faces', 'overlay')
  ]
  const { values, missing } = moveValues(first, second, { overlays })
  expect(getIds(values.overlays)).toEqual(['2/faces'])
  expect(missing).toMatchObject([
    { list: 'overlays', index: 0, item: { id: '1/houses' } }
  ])
  const back = moveValues(second, first, values, missing)
  expect(getIds(back.values.overlays)).toEqual(['1/houses', '1/faces'])
  expect(back.missing).toEqual([])
  // Unless it has been chosen again
  const chosen = { overlays: [show(first, '1/houses', 'overlay')] }
  expect(
    getIds(moveValues(first, first, chosen, missing).values.overlays)
  ).toEqual(['1/houses'])
})

test('regions that were made here stay in the same space', async () => {
  const faces = show(first, '1/faces', 'overlay')
  await faces.image.load()
  const region = client.createRegion(faces.image)
  const entry = { ...faces, image: region.image, name: 'Cluster 1' }
  const item = { ...showImage(entry, 'region'), region }
  const regions = [item]
  expect(moveValues(first, second, { regions }).values.regions).toEqual([item])
  const native = open([], 'native')
  const { values, missing } = moveValues(first, native, { regions })
  expect(values.regions).toEqual([])
  expect(missing.map((image) => image.item)).toEqual([item])
})

test('only what has a match is given', () => {
  const position = { points: { MNI: [1, 2, 3] as const }, vertices: {} }
  const volume = showImage(first.images[0]!, 'background')
  const current = { volume, position, surfaceType: 'flat', camera: [1, 2] } as const
  const { values } = moveValues(first, second, current as never)
  expect(values).toMatchObject({ volume: { id: '2/T1w' }, position })
  expect('surfaceType' in values).toBe(false)
  const native = moveValues(first, open([], 'native'), current as never).values
  expect(native).toEqual({ camera: [1, 2] })
})
