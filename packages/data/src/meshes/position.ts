import type { BrainLocation, Hemisphere } from '#/core'
import { BrainMeshData } from './mesh'

/** Vertices are numbered in each hemisphere */
export interface VertexLocation {
  readonly hemisphere: Hemisphere
  readonly vertex: number
}

/**
 * A point of the brain, in all the ways in which it is known: whoever receives
 * it uses the one that it understands, if there is any.
 */
export interface BrainPosition {
  /** In mm, for each space */
  readonly points: Readonly<Partial<Record<string, BrainLocation>>>
  /** For each topology */
  readonly vertices: Readonly<Partial<Record<string, VertexLocation>>>
}

/** A point of a volume */
export const getPointPosition = (
  space: string,
  point: BrainLocation
): BrainPosition => ({ points: { [space]: point }, vertices: {} })

/** A vertex and, through the fiducial surface, its coordinates */
export const getVertexPosition = (
  mesh: BrainMeshData,
  vertex: number
): BrainPosition => ({
  points: { [mesh.space]: getCoordinates(mesh.fiducial ?? mesh, vertex) },
  vertices: { [mesh.topology]: { hemisphere: mesh.hemisphere, vertex } }
})

const getCoordinates = ({ positions }: BrainMeshData, vertex: number) =>
  [...positions.subarray(vertex * 3, vertex * 3 + 3)] as BrainLocation

const isSameKind = (a: BrainMeshData, b: BrainMeshData) =>
  a.space === b.space &&
  a.topology === b.topology &&
  a.hemisphere === b.hemisphere

/**
 * Adds what some fiducial surfaces can tell. A point close to one of them, i.e.
 * within 2 mm, also has the closest vertex; a vertex also has its coordinates in
 * the space of each surface with the same topology. What is known is not changed.
 * Among similar surfaces, e.g. of two subjects, only the first one is used.
 */
export function completePosition(
  position: BrainPosition,
  allFiducials: readonly BrainMeshData[]
): BrainPosition {
  const fiducials = allFiducials.filter(
    (mesh, i) =>
      allFiducials.findIndex((other) => isSameKind(mesh, other)) === i
  )
  const points = { ...position.points }
  const vertices = { ...position.vertices }
  for (const { space, topology } of fiducials) {
    const point = position.points[space]
    if (!point || vertices[topology]) continue
    // Both hemispheres
    const meshes = fiducials.filter(
      (mesh) => mesh.space === space && mesh.topology === topology
    )
    const nearest = BrainMeshData.nearestVertex(meshes, point, {
      coords: 'real',
      minDistance: 0
    })
    if (!nearest) continue
    const { mesh, vertex } = nearest
    vertices[topology] = { hemisphere: mesh.hemisphere, vertex }
  }
  for (const mesh of fiducials) {
    const known = vertices[mesh.topology]
    if (known?.hemisphere !== mesh.hemisphere) continue
    if (known.vertex >= mesh.numVertices) continue
    points[mesh.space] ??= getCoordinates(mesh, known.vertex)
  }
  return { points, vertices }
}
