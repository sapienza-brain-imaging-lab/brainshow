import type { Hemisphere } from '#/core'
import type { BrainMesh } from './file'

const fiducialType = 'midthickness'
const inflatedType = 'inflated'

type Typed = Pick<BrainMesh, 'type'>

/** Whether a surface is where the cortex is, halfway through it */
export const isFiducial = ({ type }: Typed) => type === fiducialType

/** The types of some surfaces, and of those that can be computed from them */
export function getSurfaceTypes(meshes: readonly Typed[]) {
  const types = new Set(meshes.map(({ type }) => type))
  if (types.has(fiducialType)) types.add(inflatedType)
  return [...types].filter((type) => type !== undefined)
}

/** The surface of a type: the inflated one is computed, if it is missing */
export function findSurface(
  meshes: readonly BrainMesh[],
  type: string,
  hemisphere: Hemisphere
) {
  const find = (type: string) =>
    meshes.find((mesh) => mesh.type === type && mesh.hemisphere === hemisphere)
  return (
    find(type) ??
    (type === inflatedType ? find(fiducialType)?.inflate() : undefined)
  )
}
