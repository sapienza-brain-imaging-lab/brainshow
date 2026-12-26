import { expect, test, vi } from 'vitest'
import {
  areLinked,
  type BrainMesh,
  canShowInSlices,
  canShowOnSurface,
  createBrainshowClient,
  findSurface,
  getSurfaceTypes
} from '../src'

vi.stubGlobal('window', globalThis)

const fiducial = { space: 'native', topology: 'fsLR' }
const volume = { space: 'native', topology: '' }
const map = { topology: 'fsLR' }

test('images can be shown where they are', () => {
  expect(canShowInSlices(volume, 'native', [])).toBe(true)
  expect(canShowInSlices(volume, 'MNI', [fiducial])).toBe(false)
  expect(canShowOnSurface(map, 'fsLR', [])).toBe(true)
  expect(canShowOnSurface(map, 'fsaverage', [fiducial])).toBe(false)
  // The volume of a CIFTI file is in the slices, even without its surfaces
  const cifti = { space: 'MNI', topology: 'fsLR' }
  expect(canShowInSlices(cifti, 'MNI', [])).toBe(true)
  // But it is not moved to the surfaces with other vertices
  const other = { space: 'MNI', topology: 'fsaverage' }
  expect(canShowOnSurface(cifti, 'fsaverage', [other])).toBe(false)
})

test('a fiducial surface takes images from slices to surfaces, and back', () => {
  expect(areLinked({ space: 'native', topology: 'fsLR' }, [fiducial])).toBe(true)
  expect(areLinked({ space: 'MNI', topology: 'fsLR' }, [fiducial])).toBe(false)

  expect(canShowOnSurface(volume, 'fsLR', [fiducial])).toBe(true)
  expect(canShowOnSurface(volume, 'fsLR', [])).toBe(false)
  expect(canShowOnSurface(volume, 'fsaverage', [fiducial])).toBe(false)
  expect(canShowInSlices(map, 'native', [fiducial])).toBe(true)
  expect(canShowInSlices(map, 'native', [])).toBe(false)
  expect(canShowInSlices(map, 'MNI', [fiducial])).toBe(false)
})

test('inflated surfaces can be computed from midthickness ones', () => {
  // Nothing is loaded
  const openMesh = () => () => {
    throw new Error()
  }
  const client = createBrainshowClient({ plugins: [{ name: 'test', openMesh }] })
  const [midthickness, flat, inflated] = (
    ['midthickness', 'flat', 'inflated'] as const
  ).map((type) => {
    const name = `${type}.surf.gii`
    return client.openMesh({ url: name, name, type, hemisphere: 'L' })
  }) as [BrainMesh, BrainMesh, BrainMesh]
  const meshes = [midthickness, flat]
  expect(getSurfaceTypes(meshes)).toEqual(['midthickness', 'flat', 'inflated'])
  expect(getSurfaceTypes([flat])).toEqual(['flat'])
  expect(findSurface(meshes, 'flat', 'L')).toBe(flat)
  const computed = findSurface(meshes, 'inflated', 'L')
  expect(computed).toMatchObject({ type: 'inflated', hemisphere: 'L' })
  expect(computed!.file).toBe(midthickness.file)
  expect(findSurface([...meshes, inflated], 'inflated', 'L')).toBe(inflated)
  expect(findSurface(meshes, 'flat', 'R')).toBeUndefined()
  expect(findSurface([flat], 'inflated', 'L')).toBeUndefined()
})
