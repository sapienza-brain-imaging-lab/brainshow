import {
  type BrainImage,
  type BrainPosition,
  createBrainshowClient,
  getDefaultRenderOptions,
  getPointPosition,
  ImageDataType,
  type ShownImage,
  showImage
} from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import { selectCluster } from '#/react'
import { saveValues } from '#/state'
import { getRegionChanges } from '#/state/regionChanges'

vi.stubGlobal('window', globalThis)

/** Two clusters in a row of voxels */
const values = [5, 6, 0, 0, 7, 8]
const client = createBrainshowClient({
  plugins: [
    {
      name: 'test',
      openImage:
        ({ name }) =>
        () => ({
          dataType: ImageDataType.FLOAT32,
          numFrames: 1,
          volume: {
            dims: [6, 1, 1],
            pixdims: [1, 1, 1],
            affine: [
              1,
              0,
              0,
              name === 'far' ? 3 : 0,
              0,
              1,
              0,
              0,
              0,
              0,
              1,
              0,
              0,
              0,
              0,
              1
            ],
            loadData: async () => Float32Array.from(values)
          },
          surface: {}
        })
    }
  ]
})

async function overlay(id: string, heightThreshold?: number) {
  const image = client.openImage({ name: `${id}.nii`, url: id, space: 'MNI' })
  const entry = { image, name: id, collection: 'maps', meshes: [] }
  const item = showImage(entry, 'overlay', {
    ...getDefaultRenderOptions('overlay'),
    threshold: heightThreshold ? { heightThreshold } : {}
  })
  await item.image.load()
  return item
}

/** What is not in a region */
const _ = Number.NaN

const at = (x: number) => getPointPosition('MNI', [x, 0, 0])

function select(
  overlays: ShownImage[],
  regions: ShownImage[],
  x: number,
  options: Partial<Parameters<typeof selectCluster>[3]> = {}
) {
  const all = { extend: false, part: false, ...options }
  const result = selectCluster(client, { overlays, regions }, at(x), all)
  if ('problem' in result) throw new Error(result.problem)
  return result
}

const getValues = async ({ image }: ShownImage) => {
  await image.load()
  return [...image.getData()!.volume!.data.values]
}

test('a cluster becomes a region, that the next ones change', async () => {
  const overlays = [await overlay('a', 4)]
  const first = select(overlays, [], 0)
  const [region] = first.regions
  // The second one in the tables, as its peak is lower
  expect(region!.name).toBe('a Cluster 2')
  expect(region!.id).toBe(first.activeRegion)
  expect(await getValues(region!)).toEqual([5, 6, _, _, _, _])

  const { activeRegion } = first
  const change = async (x: number, extend: boolean, expected: number[]) => {
    const { regions } = select(overlays, [region!], x, { extend, activeRegion })
    expect(regions.map(({ id }) => id)).toEqual([region!.id])
    await vi.waitFor(async () =>
      expect(await getValues(region!)).toEqual(expected)
    )
  }
  await change(5, false, [_, _, _, _, 7, 8])
  await change(0, true, [5, 6, _, _, 7, 8])
  await change(4, true, [5, 6, _, _, _, _])
})

test('only the basins of a cluster can be selected', async () => {
  // Everything is a cluster, with two peaks
  const overlays = [await overlay('a', -1)]
  const { regions, activeRegion } = select(overlays, [], 0, { part: true })
  const region = regions[0]!
  expect(await getValues(region)).toEqual([5, 6, 0, _, _, _])
  const options = { part: true, extend: true, activeRegion }
  select(overlays, regions, 5, options)
  await vi.waitFor(async () =>
    expect(await getValues(region)).toEqual(values)
  )
  select(overlays, regions, 1, options)
  await vi.waitFor(async () =>
    expect(await getValues(region)).toEqual([_, _, _, 0, 7, 8])
  )
})

test('the filters of the overlay decide its basins', async () => {
  const all = await overlay('a', -1)
  const filtered = { ...all, basinFilters: { minPeakDistance: 5 } }
  const { regions } = select([filtered], [], 0, { part: true })
  expect(await getValues(regions[0]!)).toEqual(values)
})

test('only the border of a region is shown at first', async () => {
  const { regions } = select([await overlay('a', 1)], [], 0)
  const { render } = await regions[0]!.image.load()
  expect(render).toMatchObject({
    atlas: false,
    colormap: 'hot',
    opacity: 0,
    outline: 'black'
  })
})

test('another region starts if none can be changed', async () => {
  const near = await overlay('a', 4)
  const { regions, activeRegion } = select([near], [], 0)
  const names = (result: { regions: ShownImage[] }) =>
    result.regions.map(({ name }) => name)
  expect(names(select([near], regions, 0))).toEqual([
    'a Cluster 2',
    'a Cluster 2'
  ])
  // Its voxels are elsewhere
  const far = await overlay('far', 4)
  const options = { extend: true, activeRegion }
  expect(names(select([far], regions, 3, options))).toHaveLength(2)
  // The first overlay that is visible
  const hidden = { ...far, visible: false }
  expect(names(select([hidden, near], regions, 0, options))).toHaveLength(1)
  // It was removed from the list
  expect(names(select([near], [], 0, options))).toEqual(['a Cluster 2'])
})

test('a region has the name of what is selected, unless the user changes it', async () => {
  const overlays = [await overlay('a', 4)]
  let { regions, activeRegion } = select(overlays, [], 0)
  const next = (x: number, extend: boolean, part = false) => {
    const result = select(overlays, regions, x, { extend, part, activeRegion })
    regions = result.regions
    return regions[0]!.name
  }
  expect(next(5, true)).toBe('a Cluster 2')
  expect(next(5, false)).toBe('a Cluster 1')
  expect(next(0, false, true)).toBe('a Basin 2')
  regions = [{ ...regions[0]!, name: 'V6', hasOwnName: true }]
  expect(next(5, false)).toBe('V6')
})

test('an atlas tells where the peak of a region is', async () => {
  const image = {
    // The peaks are at 1 and 5
    getData: () => ({
      getValueAt: ({ points }: BrainPosition) => ({
        type: 'volume',
        label: points.MNI![0] === 5 ? 'Left precuneus' : '???'
      })
    })
  } as unknown as BrainImage
  const overlays = [await overlay('a', 4)]
  const getName = (x: number, part: boolean) =>
    select(overlays, [], x, { part, getAtlas: () => image }).regions[0]!.name
  expect(getName(4, false)).toBe('a Cluster 1 Left precuneus')
  expect(getName(4, true)).toBe('a Basin 1 Left precuneus')
  expect(getName(0, false)).toBe('a Cluster 2')
})

test('tells why nothing can be selected', async () => {
  const image = await overlay('a', 4)
  expect(() => select([], [], 0)).toThrow('no overlay')
  expect(() => select([{ ...image, visible: false }], [], 0)).toThrow(
    'no overlay'
  )
  expect(() => select([image], [], 2)).toThrow('No cluster')
  expect(() => select([image], [], 20)).toThrow('No cluster')
  const all = await overlay('b')
  expect(() => select([all], [], 0)).toThrow('Set a threshold')
})

test('regions without a file are not in links, nor in other windows', async () => {
  const image = await overlay('a', 4)
  const { regions } = select([image], [], 0)
  expect(getRegionChanges([], regions)).toEqual({ changed: [], removed: [] })
  expect(getRegionChanges(regions, [])).toEqual({ changed: [], removed: [] })
  const saved = saveValues({ overlays: [image], regions })
  expect(saved.overlays).toHaveLength(1)
  expect(saved.regions).toEqual([])
})
