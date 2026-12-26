/** Faces and edges, not corners: 18 neighbors */
const neighbors = [-1, 0, 1].flatMap((z) =>
  [-1, 0, 1].flatMap((y) =>
    [-1, 0, 1]
      .filter((x) => [1, 2].includes(Math.abs(x) + Math.abs(y) + Math.abs(z)))
      .map((x) => [x, y, z] as const)
  )
)

/** Calls a function for each neighbor of a voxel or of a vertex */
export type VisitNeighbors = (
  index: number,
  visit: (neighbor: number) => void
) => void

/** Those of another structure are not neighbors, if structures are given */
export const getVoxelNeighbors =
  (
    [nx, ny, nz]: readonly [number, number, number],
    structures?: Uint8Array
  ): VisitNeighbors =>
  (voxel, visit) => {
    const x = voxel % nx
    const y = Math.floor(voxel / nx) % ny
    const z = Math.floor(voxel / (nx * ny))
    for (const [dx, dy, dz] of neighbors) {
      if (x + dx < 0 || x + dx >= nx) continue
      if (y + dy < 0 || y + dy >= ny) continue
      if (z + dz < 0 || z + dz >= nz) continue
      const next = voxel + dx + (dy + dz * ny) * nx
      if (structures && structures[next] !== structures[voxel]) continue
      visit(next)
    }
  }

/**
 * Groups of adjacent voxels with a finite value. Labels start from 1, in the
 * order of the first voxel of each cluster; 0 is outside of all clusters.
 */
export function clusterizeVolume(
  values: ArrayLike<number>,
  dims: readonly [number, number, number],
  visitNeighbors = getVoxelNeighbors(dims)
) {
  const labels = new Uint32Array(dims[0] * dims[1] * dims[2])
  const size: number[] = []
  // Voxels are labeled when they are found, so that each is only added once
  const queue = new Uint32Array(labels.length)

  for (let start = 0; start < labels.length; start++) {
    if (labels[start] !== 0 || !Number.isFinite(values[start]!)) continue
    const label = size.length + 1
    labels[start] = label
    queue[0] = start
    let length = 1
    for (let i = 0; i < length; i++)
      visitNeighbors(queue[i]!, (next) => {
        if (labels[next] !== 0 || !Number.isFinite(values[next]!)) return
        labels[next] = label
        queue[length++] = next
      })
    size.push(length)
  }
  return { labels, count: size.length, size }
}
