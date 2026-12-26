import type { BrainLocation, Hemisphere } from "#/core"
import { getFacingDirection, getVertexNormals } from "./normals"

export type VertexInfo = {
  distance: number
  pos: BrainLocation
  mesh: BrainMeshData
  vertex: number
}

type InternalVertexInfo = Omit<VertexInfo, "mesh"> & { mesh?: BrainMeshData }

export type VertexDistanceOptions = {
  minDistance?: number
  maxDistance?: number
  coords?: "real" | "mesh"
}

export class BrainMeshData {
  readonly numVertices: number
  /**
   * The surface that gives the coordinates of the vertices, if this one is not
   * where the cortex is, such as an inflated one
   */
  fiducial?: BrainMeshData
  /** That of the coordinates, which are those of the fiducial surface */
  space = ""
  /** That of the vertices */
  topology = ""
  /** RGBA values of each vertex, if it has colors of its own */
  colors?: Uint8Array

  constructor(
    readonly name: string,
    readonly hemisphere: Hemisphere,
    readonly positions: Float32Array,
    readonly indices: Uint32Array,
  ) {
    this.numVertices = positions.length / 3
  }

  /** Whether all the vertices are in a horizontal plane */
  get isFlat() {
    this._isFlat ??= this.positions.every(
      (value, i) => i % 3 < 2 || Math.abs(value - this.positions[2]!) < 1e-3,
    )
    return this._isFlat
  }
  private _isFlat?: boolean

  /** Of each vertex, one after the other */
  get normals() {
    this._normals ??= getVertexNormals(this.positions, this.indices)
    return this._normals
  }
  private _normals?: Float32Array

  /** The mean direction that some vertices face, if there is one */
  getFacingDirection(isIncluded: (vertex: number) => boolean) {
    return getFacingDirection(this.normals, isIncluded)
  }

  /** All of them, whatever is on the vertices */
  private _edges?: MeshEdges

  static nearestVertex(
    meshes: BrainMeshData[],
    target: BrainLocation,
    {
      minDistance = 1,
      maxDistance = 4,
      coords = "mesh",
    }: VertexDistanceOptions = {},
  ) {
    const options = { minDistance, maxDistance, coords }
    const info: InternalVertexInfo = {
      distance: Infinity,
      pos: [0, 0, 0],
      vertex: -1,
    }

    for (const mesh of meshes) {
      mesh.getNearestVertex(target, info, options)
      if (info.mesh && info.distance <= minDistance) break
    }

    return info.mesh ? (info as VertexInfo) : undefined
  }

  private getNearestVertex(
    target: BrainLocation,
    info: InternalVertexInfo,
    { minDistance, maxDistance, coords }: Required<VertexDistanceOptions>,
  ) {
    const fiducialPos = this.fiducial?.positions ?? this.positions
    const nativePts = coords === "real" ? fiducialPos : this.positions
    const targetPts = coords === "mesh" ? fiducialPos : this.positions

    let idx = 0
    for (let j = 0; j < this.numVertices; j++) {
      const dx =
        (nativePts[idx]! - target[0]) ** 2 +
        (nativePts[idx + 1]! - target[1]) ** 2 +
        (nativePts[idx + 2]! - target[2]) ** 2
      if (dx < maxDistance && dx < info.distance) {
        info.distance = dx
        info.pos = [targetPts[idx]!, targetPts[idx + 1]!, targetPts[idx + 2]!]
        info.mesh = this
        info.vertex = j
        if (info.distance <= minDistance) break
      }
      idx += 3
    }
  }

  /**
   * Groups of adjacent vertices with a finite value. Labels start from 1, in the
   * order of the first vertex of each cluster; 0 is outside of all clusters.
   */
  clusterize(map: ArrayLike<number>) {
    const edges = new MeshEdges(this.indices, map)
    const labels = new Uint32Array(map.length)
    const size: number[] = []

    for (let start = 0; start < map.length; start++) {
      if (labels[start] !== 0 || !Number.isFinite(map[start]!)) continue
      const label = size.length + 1
      // Vertices are labeled when they are found, so that each is only added once
      labels[start] = label
      const cluster = [start]
      for (let i = 0; i < cluster.length; i++)
        for (const vertex of edges.neighbors(cluster[i]!))
          if (labels[vertex] === 0) {
            labels[vertex] = label
            cluster.push(vertex)
          }
      size.push(cluster.length)
    }
    return { labels, count: size.length, size }
  }

  /** To visit the neighbors of a vertex: only those with a finite value */
  getNeighbors(map: ArrayLike<number>) {
    const edges = new MeshEdges(this.indices, map)
    return (vertex: number, visit: (neighbor: number) => void) => {
      for (const neighbor of edges.neighbors(vertex)) visit(neighbor)
    }
  }

  /** The vertices closer to one of them than a distance in mm, along the edges */
  findNear(vertex: number, distance: number) {
    const positions = this.fiducial?.positions ?? this.positions
    this._edges ??= new MeshEdges(this.indices, positions)
    const distances = new Map([[vertex, 0]])
    const queue = [vertex]
    for (const from of queue)
      for (const to of this._edges.neighbors(from)) {
        const length = Math.hypot(
          positions[to * 3]! - positions[from * 3]!,
          positions[to * 3 + 1]! - positions[from * 3 + 1]!,
          positions[to * 3 + 2]! - positions[from * 3 + 2]!,
        )
        const total = distances.get(from)! + length
        if (total >= distance || total >= (distances.get(to) ?? Infinity))
          continue
        // Again, if it had been reached through a longer path
        distances.set(to, total)
        queue.push(to)
      }
    return (other: number) => distances.has(other)
  }

  localMaxima(map: ArrayLike<number>) {
    const edges = new MeshEdges(this.indices, map)

    const isLocalMax = (value: number, index: number) => {
      if (!Number.isFinite(value)) return false
      for (const edge of edges.neighbors(index)) {
        if (map[edge]! > cv) return false
      }
      return true
    }

    const indices: number[] = []
    const values: number[] = []
    let cv: number = 0
    for (let index = 0; index < map.length; index++) {
      cv = map[index]!
      if (isLocalMax(cv, index)) {
        indices.push(index)
        values.push(cv)
      }
    }
    return { indices, values }
  }
}

const noNeighbors: ReadonlySet<number> = new Set()

class MeshEdges {
  private data = new Map<number, Set<number>>()

  /** Only the vertices with a finite value are connected */
  constructor(tris: Uint32Array, map: ArrayLike<number>) {
    const isIncluded = (vertex: number) => Number.isFinite(map[vertex]!)
    for (let i = 0; i < tris.length; i += 3) {
      const v1 = tris[i]!
      const v2 = tris[i + 1]!
      const v3 = tris[i + 2]!
      const has1 = isIncluded(v1)
      const has2 = isIncluded(v2)
      const has3 = isIncluded(v3)
      if (has1 && has2) this.addEdge(v1, v2)
      if (has1 && has3) this.addEdge(v1, v3)
      if (has2 && has3) this.addEdge(v2, v3)
    }
  }

  private addEdge(first: number, second: number) {
    let set = this.data.get(first)
    if (set) set.add(second)
    else this.data.set(first, new Set([second]))

    set = this.data.get(second)
    if (set) set.add(first)
    else this.data.set(second, new Set([first]))
  }

  neighbors(vertex: number): ReadonlySet<number> {
    return this.data.get(vertex) ?? noNeighbors
  }
}
