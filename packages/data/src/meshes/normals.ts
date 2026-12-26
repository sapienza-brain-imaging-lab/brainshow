import type { BrainLocation } from '#/core'

/** Average of the normals of the triangles around each vertex */
export function getVertexNormals(
  positions: Float32Array,
  indices: Uint32Array
) {
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [
      indices[i]! * 3,
      indices[i + 1]! * 3,
      indices[i + 2]! * 3
    ]
    const ux = positions[b]! - positions[a]!
    const uy = positions[b + 1]! - positions[a + 1]!
    const uz = positions[b + 2]! - positions[a + 2]!
    const vx = positions[c]! - positions[a]!
    const vy = positions[c + 1]! - positions[a + 1]!
    const vz = positions[c + 2]! - positions[a + 2]!
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    for (const vertex of [a, b, c])
      for (let d = 0; d < 3; d++) normals[vertex + d]! += normal[d]!
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length =
      Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!) || 1
    for (let d = 0; d < 3; d++) normals[i + d]! /= length
  }
  return normals
}

/**
 * The direction that some vertices face: the mean of their normals, or nothing
 * if there are none
 */
export function getFacingDirection(
  /** Of all the vertices: see getVertexNormals() */
  normals: ArrayLike<number>,
  isIncluded: (vertex: number) => boolean
): BrainLocation | undefined {
  let [x, y, z] = [0, 0, 0]
  for (let vertex = 0; vertex < normals.length / 3; vertex++) {
    if (!isIncluded(vertex)) continue
    x += normals[vertex * 3]!
    y += normals[vertex * 3 + 1]!
    z += normals[vertex * 3 + 2]!
  }
  const length = Math.hypot(x, y, z)
  return length > 0 ? [x / length, y / length, z / length] : undefined
}
