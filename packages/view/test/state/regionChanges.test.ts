import {
  type Catalog,
  type CatalogImage,
  findCatalogImage,
  showImage
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { applyRegionChanges, getRegionChanges } from '#/state/regionChanges'
import { createImages } from './images'

vi.stubGlobal('window', globalThis)

/** A window, with some of its regions */
function open(names: Record<string, string>) {
  const { map } = createImages()
  const images = Object.entries(names).map(
    ([id, name]): CatalogImage => map(id, { name })
  )
  const catalog: Catalog = { space: 'MNI', images, meshes: [], fiducials: [] }
  const create = (id: string) =>
    showImage(findCatalogImage(catalog, 'maps', id)!, 'region')
  return { catalog, create }
}

const ignore = () => {}

test('only what has changed is sent', () => {
  const { create } = open({ a: 'a', b: 'b' })
  const [a, b] = [create('a'), create('b')]
  const names = ({ changed, removed }: ReturnType<typeof getRegionChanges>) => [
    changed.map(({ id }) => id),
    removed.map(({ id }) => id)
  ]
  expect(names(getRegionChanges([a], [b, a]))).toEqual([['b'], []])
  expect(names(getRegionChanges([a, b], [b]))).toEqual([[], ['a']])
  expect(names(getRegionChanges([a, b], [b, a]))).toEqual([[], []])
  const hidden = { ...a, visible: false }
  expect(names(getRegionChanges([a, b], [hidden, b]))).toEqual([['a'], []])
})

test('another subject has the regions with the same name', () => {
  const here = open({ 1: 'V1', 2: 'V2' })
  const there = open({ 3: 'V1' })
  const apply = (
    regions: Parameters<typeof applyRegionChanges>[2],
    changes: ReturnType<typeof getRegionChanges>
  ) => applyRegionChanges(there.catalog, regions, changes, ignore)
  const both = [here.create('1'), here.create('2')]
  // V2 does not exist there
  const added = apply([], getRegionChanges([], both))
  expect(added.map(({ id }) => id)).toEqual(['3'])
  expect(apply(added, getRegionChanges(both, []))).toEqual([])
})

test('the options of a region that is already shown change', async () => {
  const { catalog, create } = open({ a: 'a' })
  const item = create('a')
  const data = await item.image.load()
  const other = open({ a: 'a' }).create('a')
  const otherData = await other.image.load()
  otherData.setRenderOptions((options) => ({ ...options, colormap: 'cool' }))
  const changes = getRegionChanges([], [{ ...other, visible: false }])
  const onOptions = vi.fn()
  const [changed] = applyRegionChanges(catalog, [item], changes, onOptions)
  expect(changed).toMatchObject({ id: 'a', visible: false })
  expect(changed!.image).toBe(item.image)
  expect(data.render).not.toMatchObject({ colormap: 'cool' })
  const { render } = item.image.getData()!
  expect(render).toMatchObject({ colormap: 'cool' })
  expect(onOptions).toHaveBeenCalledWith(item.image, render)
})
