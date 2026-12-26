import { expect, test, vi } from "vitest"
import {
  BrainMeshData,
  getDefaultRenderOptions,
  getPointPosition,
  ImageDataType,
  type ImageOpener,
  type MeshOpener,
} from "../src"
import { BrainshowClientImpl } from "#/client/client"

vi.stubGlobal("window", globalThis)

let numLoaded = 0

const openImage: ImageOpener = (file) => {
  if (file.extension !== "reopen") return
  return () => {
    numLoaded++
    file.metadata.ContrastName = "test"
    return {
      dataType: ImageDataType.FLOAT32,
      numFrames: 1,
      volume: {
        dims: [2, 2, 2],
        pixdims: [1, 1, 1],
        affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        loadData: async (_frame, output = new Float32Array(8)) =>
          output.fill(numLoaded),
      },
      surface: {},
    }
  }
}

const openMesh: MeshOpener = (file) => {
  if (file.extension !== "reopen") return
  return () =>
    new BrainMeshData(file.name, "R", new Float32Array(9), new Uint32Array(3))
}

const client = new BrainshowClientImpl({
  plugins: [{ name: "test", openImage, openMesh }],
})

const open = (name: string) => client.openImage({ name, url: name })
const viridis = {
  ...getDefaultRenderOptions("background"),
  colormap: "viridis",
}

test("a file that is opened twice is the same image", async () => {
  // As React does in strict mode: both are opened before loading
  const [first, second] = [open("twice.reopen"), open("twice.reopen")]
  const count = numLoaded
  await Promise.all([first.load(), second.load()])
  const third = open("twice.reopen")
  await third.load()
  expect(numLoaded).toBe(count + 1)

  for (const image of [first, second, third]) {
    expect(image.file.metadata).toEqual({ ContrastName: "test" })
    expect(image.getValueAt(getPointPosition("", [0, 0, 0]))?.value).toBe(numLoaded)
  }
  third.getData()!.setRenderOptions(viridis)
  expect(first.getData()!.render).toEqual(viridis)
})

test("each clone has its own options, starting from those of the image", async () => {
  const image = open("clones.reopen")
  await image.load()
  image.getData()!.setRenderOptions(viridis)
  const [first, second] = [image.clone(), image.clone()]
  await Promise.all([first.load(), second.load()])
  first.getData()!.setRenderOptions({ ...viridis, colormap: "hot" })
  expect(
    [image, first, second].map((image) => image.getData()!.colormap),
  ).toEqual(["viridis", "hot", "viridis"])
})

test("when a file is loaded again, its image keeps the options", async () => {
  const image = open("again.reopen")
  await image.load()
  image.getData()!.setRenderOptions(viridis)
  const count = numLoaded
  // As after some minutes without being shown
  client.queryClient.removeQueries({ queryKey: image.parent!.queryParams.queryKey })
  expect(image.getData()).toBeUndefined()
  await image.load()
  expect(numLoaded).toBe(count + 1)
  expect(image.getValueAt(getPointPosition("", [0, 0, 0]))?.value).toBe(numLoaded)
  expect(image.getData()!.render).toEqual(viridis)
})

test("the hemisphere of a mesh is known even if another one loaded it", async () => {
  const open = () =>
    client.openMesh({ name: "mesh.reopen", url: "mesh.reopen" })
  const [first, second] = [open(), open()]
  expect(second.hemisphere).toBeUndefined()
  await first.load()
  expect(second.hemisphere).toBe("R")
})
