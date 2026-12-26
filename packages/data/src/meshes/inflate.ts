import { BrainMeshData } from "./mesh"

/**
 * Inflates a folded surface by smoothing it, so that also the bottom of sulci
 * can be seen. Sulci are shown in a darker gray. The original surface becomes
 * the fiducial one, i.e. the one that defines the coordinates.
 */
export function inflateMesh(mesh: BrainMeshData) {
  const { positions, indices, numVertices } = mesh
  // A finer mesh needs more steps to get equally smooth
  const steps = Math.round((150 * numVertices) / 32492)

  // Neighbors of each vertex, one after the other
  const offsets = new Uint32Array(numVertices + 1)
  for (const vertex of indices) offsets[vertex + 1]! += 2
  for (let i = 0; i < numVertices; i++) offsets[i + 1]! += offsets[i]!
  const neighbors = new Uint32Array(indices.length * 2)
  const next = offsets.slice()
  for (let i = 0; i < indices.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const vertex = indices[i + j]!
      neighbors[next[vertex]!++] = indices[i + ((j + 1) % 3)]!
      neighbors[next[vertex]!++] = indices[i + ((j + 2) % 3)]!
    }

  let current = positions.slice()
  let output = new Float32Array(positions.length)
  for (let step = 0; step < steps; step++) {
    for (let vertex = 0; vertex < numVertices; vertex++) {
      const start = offsets[vertex]!
      const end = offsets[vertex + 1]!
      let x = 0
      let y = 0
      let z = 0
      for (let i = start; i < end; i++) {
        const neighbor = neighbors[i]! * 3
        x += current[neighbor]!
        y += current[neighbor + 1]!
        z += current[neighbor + 2]!
      }
      const count = end - start
      const i = vertex * 3
      output[i] = count ? x / count : current[i]!
      output[i + 1] = count ? y / count : current[i + 1]!
      output[i + 2] = count ? z / count : current[i + 2]!
    }
    ;[current, output] = [output, current]
  }

  // Smoothing also shrinks the surface: back to the original size and center
  const before = center(positions)
  const after = center(current)
  const scale = before.size / (after.size || 1)
  for (let i = 0; i < current.length; i++)
    current[i] =
      (current[i]! - after.mean[i % 3]!) * scale + before.mean[i % 3]!

  // Sulci are the parts that moved outwards
  const { normals } = mesh
  const colors = new Uint8Array(numVertices * 4).fill(255)
  for (let i = 0; i < numVertices; i++) {
    let depth = 0
    for (let d = i * 3; d < i * 3 + 3; d++)
      depth += (current[d]! - positions[d]!) * normals[d]!
    colors.fill(depth > 0 ? 130 : 200, i * 4, i * 4 + 3)
  }

  // Hemispheres must not overlap
  let edge = mesh.hemisphere === "L" ? -Infinity : Infinity
  const innermost = mesh.hemisphere === "L" ? Math.max : Math.min
  for (let i = 0; i < current.length; i += 3) edge = innermost(edge, current[i]!)
  for (let i = 0; i < current.length; i += 3) current[i]! -= edge

  const inflated = new BrainMeshData(
    mesh.name,
    mesh.hemisphere,
    current,
    indices,
  )
  inflated.fiducial = mesh.fiducial ?? mesh
  inflated.space = mesh.space
  inflated.topology = mesh.topology
  inflated.colors = colors
  return inflated
}

function center(positions: Float32Array) {
  const mean = [0, 0, 0]
  const count = positions.length / 3
  for (let i = 0; i < positions.length; i++) mean[i % 3]! += positions[i]! / count
  let size = 0
  for (let i = 0; i < positions.length; i++)
    size += (positions[i]! - mean[i % 3]!) ** 2
  return { mean, size: Math.sqrt(size / count) }
}
