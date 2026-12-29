import type { Result, Scan } from '@brainshow/bids/client'
import { createBrainshowClient } from '@brainshow/data'
import { expect, test, vi } from 'vitest'
import {
  createCatalog,
  filterMaps,
  getFirstBackgrounds,
  getNames,
  getSpaceOptions
} from '../src/catalog'

vi.stubGlobal('window', globalThis)

const places = { space: 'MNI', topology: 'fsLR' }

/** Nothing is loaded */
const load = () => {
  throw new Error()
}
const createClient = () =>
  createBrainshowClient({
    plugins: [{ name: 'test', openImage: () => load, openMesh: () => load }]
  })

const create = (fileId: string, changes: Partial<Scan>) =>
  ({
    id: `scan-${fileId}`,
    fileId,
    path: `${fileId}.nii`,
    extension: 'nii',
    dataType: 'image',
    derivative: 'anatomy',
    subject: '1',
    coordinateSpace: 'MNI',
    sidecarIds: [],
    ...changes
  }) as Scan

const image = (suffix: string, changes: Partial<Scan> = {}) =>
  create(suffix, { suffix, layer: 'background', ...changes })

const map = (fileId: string, changes: Partial<Scan> = {}) =>
  create(fileId, {
    suffix: 'dseg',
    layer: 'atlas',
    derivative: 'maps',
    segmentation: fileId,
    ...changes
  })

const surface = (suffix: string, changes: Partial<Scan> = {}) =>
  create(suffix, {
    suffix,
    dataType: 'surface',
    extension: 'surf.gii',
    hemisphere: 'L',
    topology: 'fsLR',
    ...changes
  })

const onSurface = { topology: 'fsLR', extension: 'dlabel.nii' }
const common = { subject: undefined, group: 'all' }

test('names only have what makes a difference', () => {
  const segmentation = 'x'
  expect(
    getNames([
      map('a', { segmentation, resolution: 1 }),
      map('b', { segmentation, resolution: 2 }),
      map('c', { segmentation: 'other', resolution: 1 })
    ])
  ).toEqual(['x res-1', 'x res-2', 'other'])
  // The type is needed if there are more, or if there is nothing else
  expect(
    getNames([
      map('a', { segmentation, suffix: 'mask' }),
      map('b', { segmentation: undefined })
    ])
  ).toEqual(['x mask', 'dseg'])
  expect(
    getNames([
      map('a', { segmentation }),
      map('b', { segmentation, ...onSurface })
    ])
  ).toEqual(['x (volume)', 'x (surface)'])
})

test('images are those of a space or a topology, by owner', () => {
  const scans = [
    map('common', common),
    map('own'),
    map('elsewhere', { coordinateSpace: 'native' }),
    map('surface', { ...onSurface, coordinateSpace: undefined }),
    map('other vertices', { ...onSurface, topology: 'fsaverage' })
  ]
  const { images } = createCatalog(createClient(), scans, 'sub-1', places)
  expect(images.map(({ collection, name }) => [collection, name])).toEqual([
    ['maps', 'own'],
    ['maps', 'surface'],
    ['maps (group-all)', 'common']
  ])
})

test('the functional maps of everybody are only shown with "group-all"', () => {
  const common = { subject: undefined, group: 'all' }
  const scans = [
    map('contrast', { ...common, suffix: 'boldmap', layer: 'overlay' }),
    map('atlas', common)
  ]
  const count = (owner: string) =>
    createCatalog(createClient(), scans, owner, places).images.length
  expect(count('group-all')).toBe(2)
  expect(count('group-control')).toBe(1)
  expect(count('sub-1')).toBe(1)
})

test('a filter only leaves some of the functional maps in the menus', () => {
  const own = { suffix: 'boldmap', layer: 'overlay' } as const
  const scans = [
    map('a', { ...own, derivative: 'first' }),
    map('b', { ...own, derivative: 'second' }),
    map('atlas'),
    image('T1w')
  ]
  const client = createClient()
  const all = createCatalog(client, scans, 'sub-1', places)
  const { images, isListed } = filterMaps(
    client,
    all,
    scans,
    ({ derivative }) => derivative === 'first'
  )
  expect(images).toBe(all.images)
  const list = (layer: 'background' | 'overlay' | 'region') =>
    images
      .filter((entry) => isListed!(entry, layer))
      .map(({ image }) => image.file.url.replace('/bids/files/', ''))
  expect(list('overlay')).toEqual(['a'])
  expect(list('region')).toEqual(['a', 'atlas', 'T1w'])
})

test('images of everybody are told apart from the own ones', () => {
  const scans = [
    map('all', { subject: undefined, group: 'all', segmentation: 'x' }),
    map('other', { subject: undefined, group: 'all', segmentation: 'y' }),
    map('own', { segmentation: 'x' })
  ]
  const names = (owner: string) =>
    createCatalog(createClient(), scans, owner, places).images.map(
      ({ name }) => name
    )
  expect(names('sub-1')).toEqual(['x', 'x (group-all)', 'y'])
})

test('the files of the two hemispheres are a single image', () => {
  const scans = (['L', 'R'] as const).map((hemisphere, i, all) =>
    image(`sulc-${hemisphere}`, {
      ...onSurface,
      suffix: 'sulc',
      hemisphere,
      otherHemisphereId: `sulc-${all[1 - i]}`
    })
  )
  const { images } = createCatalog(createClient(), scans, 'sub-1', places)
  expect(images.map(({ name }) => name)).toEqual(['sulc'])
})

test('the first background is the best one, among the own ones', () => {
  const find = (...scans: Scan[]) =>
    getFirstBackgrounds(createClient(), scans, 'sub-1', places)[0]
  const bold = image('bold')
  const T1w = image('T1w')
  const T2w = image('T2w')
  const other = image('T1w', { ...common, fileId: 'common' })
  expect(find(bold, T2w, T1w, other)).toBe('/bids/files/T1w')
  expect(find(other, T2w)).toBe('/bids/files/T2w')
  expect(find(bold, other)).toBe('/bids/files/common')
  expect(find(bold)).toBeUndefined()
  // It is lighter
  const low = image('T1w', { fileId: 'low', resolution: 1 })
  expect(find(T1w, low)).toBe('/bids/files/low')
})

test('surfaces that are missing are replaced by those of others', () => {
  const catalog = createCatalog(
    createClient(),
    [
      surface('flat', { ...common, fileId: 'common flat' }),
      surface('midthickness', { ...common, fileId: 'common midthickness' }),
      surface('midthickness', { fileId: 'own midthickness' }),
      surface('flat', { fileId: 'other vertices', topology: 'fsaverage' })
    ],
    'sub-1',
    places
  )
  const { meshes, fiducials, getOwner } = catalog
  expect(meshes.map((mesh) => [mesh.file.url, getOwner!(mesh)])).toEqual([
    ['/bids/files/own midthickness', undefined],
    ['/bids/files/common flat', 'group-all']
  ])
  expect(fiducials.map(({ file }) => file.url)).toEqual([
    '/bids/files/own midthickness'
  ])
})

test('spaces that can be linked come first, then the standard ones', () => {
  const getSpaces = (...images: Scan[]) =>
    getSpaceOptions(
      [...images, surface('midthickness', { coordinateSpace: 'native' })],
      'sub-1'
    ).spaces
  const native = image('a', { coordinateSpace: 'native' })
  const MNI = image('b')
  const raw = image('c', { coordinateSpace: 'native', derivative: 'raw' })
  const other = image('d', { coordinateSpace: 'other', ...common })
  expect(getSpaces(other, MNI, native)).toEqual(['native', 'MNI', 'other'])
  expect(getSpaces(raw, MNI)).toEqual(['MNI', 'native'])
  expect(getSpaces(other)).toEqual(['other'])
})

test('maps of the same model have the same source, if its data are there', () => {
  const resultId = 'model'
  const data = map('data', { resultId })
  const scans = [map('a', { resultId }), map('b', { resultId }), data]
  const open = (scans: Scan[]) =>
    createCatalog(createClient(), [...scans, map('c')], 'sub-1', places, [
      { id: resultId, resultType: 'glm', files: { data: data.fileId }, derivative: 'x' } as unknown as Result
    ]).images.map(({ source }) => source)
  const [a, b, , c] = open(scans)
  expect(a?.name).toBe('Signal x')
  expect(a?.image.file.url).toContain('data')
  expect(b).toBe(a)
  expect(c).toBeUndefined()
  expect(open(scans.slice(0, 2)).every((source) => !source)).toBe(true)
})
