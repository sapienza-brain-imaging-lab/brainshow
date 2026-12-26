import { expect, test, vi } from "vitest"
import {
  BrainMeshData,
  createBrainshowClient,
  getDefaultRenderOptions,
  ImageDataType,
  type ImageOpener,
} from "../src"

// NiiVue looks for it
vi.stubGlobal("window", globalThis)

/** A flat square of n x n vertices: each square of the grid is two triangles */
function createGrid(n: number) {
  const positions = new Float32Array(n * n * 3)
  for (let i = 0; i < n * n; i++)
    positions.set([i % n, Math.floor(i / n), 0], i * 3)
  const indices: number[] = []
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const i = x + y * n
      indices.push(i, i + 1, i + n, i + 1, i + n + 1, i + n)
    }
  return new BrainMeshData("grid", "L", positions, new Uint32Array(indices))
}

const n = 10
const mesh = createGrid(n)

/** Vertices without a value are below the threshold */
function createMap(values: Record<number, number>) {
  const map = new Float32Array(n * n).fill(Number.NaN)
  for (const [vertex, value] of Object.entries(values))
    map[Number(vertex)] = value
  return map
}

test("finds the clusters of a surface", () => {
  const first = [11, 12, 21, 22]
  const second = [77, 78, 88]
  const { labels, count, size } = mesh.clusterize(
    createMap(Object.fromEntries([...first, ...second].map((i) => [i, 5]))),
  )
  expect(count).toBe(2)
  expect(size).toEqual([4, 3])
  for (const [i, label] of labels.entries())
    expect(label).toBe(first.includes(i) ? 1 : second.includes(i) ? 2 : 0)
})

test("finds nothing, everything, and the first vertex", () => {
  expect(mesh.clusterize(createMap({}))).toMatchObject({ count: 0, size: [] })
  const all = mesh.clusterize(new Float32Array(n * n))
  expect(all).toMatchObject({ count: 1, size: [n * n] })
  const corner = mesh.clusterize(createMap({ 0: 5, 1: 5, 50: 5 }))
  expect(corner).toMatchObject({ count: 2, size: [2, 1] })
  expect(corner.labels[0]).toBe(1)
})

test("a vertex close to a zero is not a peak, if it is lower", () => {
  expect(mesh.localMaxima(createMap({ 11: -1, 12: 0, 55: 3 }))).toEqual({
    indices: [12, 55],
    values: [0, 3],
  })
})

test("is fast enough for a hemisphere", { timeout: 5000 }, () => {
  const large = createGrid(400)
  const map = Float32Array.from({ length: 400 * 400 }, (_, i) =>
    i % 400 === 200 ? Number.NaN : 1,
  )
  expect(large.clusterize(map).size).toEqual([200 * 400, 199 * 400])
})

test("applies the extent threshold to a surface map", async () => {
  const openImage: ImageOpener = (file) => {
    if (file.extension !== "surface") return
    return () => ({
      dataType: ImageDataType.FLOAT32,
      numFrames: 1,
      surface: {
        L: {
          numVertices: n * n,
          loadData: async (_frame, output = new Float32Array(n * n)) => {
            output.fill(1)
            for (const i of [11, 12, 21, 22, 77, 78]) output[i] = 5
            return output
          },
        },
      },
    })
  }
  const client = createBrainshowClient({
    plugins: [{ name: "test", openImage }],
  })
  const image = client.openImage({
    name: "map.surface",
    url: "map.surface",
    render: {
      ...getDefaultRenderOptions("overlay"),
      threshold: { heightThreshold: 3, extentThreshold: 3 },
    },
  })
  image.addMesh(mesh)
  const { surface } = await image.load()
  const { clusterization, unfilteredClusterization, localMaxima, data } =
    surface.L!
  expect(unfilteredClusterization!.size).toEqual([4, 2])
  expect(clusterization!.size).toEqual([4])
  expect(localMaxima!.indices).toEqual([11, 12, 21, 22])
  expect(data.values[22]).toBe(5)
  expect(data.values[77]).toBeNaN()
})
