import { expect, test } from 'vitest'
import { getCoordinateSpace, getTopology, type Scan } from '../src/shared'

const native = 'data/sub-1'
const file = (scan: Partial<Scan>) =>
  ({
    dataType: 'image',
    extension: 'dscalar.nii',
    type: 'anat',
    subject: '1',
    ...scan
  }) as Scan
const topology = (scan: Partial<Scan>) => getTopology(file(scan), native)
const surface = { dataType: 'surface', extension: 'surf.gii' } as const

test('the topology of a map is in its name', () => {
  expect(topology({ space: 'fsLR' })).toBe('fsLR-32k')
  expect(topology({ space: 'fsLR', density: '91k' })).toBe('fsLR-32k')
  expect(topology({ space: 'fsLR', density: '170k' })).toBe('fsLR-59k')
  expect(topology({ space: 'fsLR', density: '164k' })).toBe('fsLR-164k')
  expect(topology({ space: 'fsaverage5' })).toBe('fsaverage5')
  expect(topology({ space: 'fsnative' })).toBe(native)
  expect(topology({})).toBe(native)
  expect(topology({ extension: 'nii', space: 'MNI152' })).toBeUndefined()
})

test('the density tells the topology of surfaces with standard coordinates', () => {
  const space = 'MNI152NLin6Asym'
  expect(topology({ ...surface, space, density: '32k' })).toBe('fsLR-32k')
  expect(topology({ ...surface, space })).toBe(native)
  const own = { ...surface, space: 'fsaverage' }
  expect(getCoordinateSpace(file(own), native)).toBe(native)
})
