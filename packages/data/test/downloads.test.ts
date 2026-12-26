import { expect, test, vi } from 'vitest'
import {
  BrainMeshData,
  createBrainshowClient,
  ImageDataType,
  type OverlayOptions
} from '../src'

vi.stubGlobal('window', globalThis)

const site = 'http://localhost'
vi.stubGlobal('location', new URL(site))

/** Gives the addresses of the files that are downloaded, one for each time */
const recordDownloads = () => {
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    return new Response(new ArrayBuffer(8))
  })
  return urls
}

const createClient = () =>
  createBrainshowClient({
    plugins: [
      {
        name: 'test',
        openImage:
          ({ url }) =>
          async (_, { loadFile }) => {
            await loadFile(url)
            return {
              dataType: ImageDataType.FLOAT32,
              numFrames: 3,
              surface: {},
              volume: {
                dims: [2, 2, 2],
                pixdims: [1, 1, 1],
                affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
                loadData: async (frame) =>
                  Float32Array.from({ length: 8 }, (_, i) => i + frame)
              }
            }
          },
        openMesh:
          ({ url }) =>
          async (_, { loadFile }) => {
            await loadFile(url)
            return new BrainMeshData(
              url,
              'L',
              Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
              Uint32Array.of(0, 1, 2)
            )
          }
      }
    ]
  })

test('an image is downloaded once, whatever changes in the way it is shown', async () => {
  const downloads = recordDownloads()
  const client = createClient()
  const image = client.openImage({
    url: `${site}/map.nii`,
    render: { layer: 'overlay' }
  })
  await Promise.all([image.load(), client.openImage({ url: `${site}/map.nii` }).load()])
  const data = image.getData()!
  data.setThreshold({ heightThreshold: 3, extentThreshold: 2 })
  await image.load()
  data.setRenderOptions((options) => ({
    ...(options as OverlayOptions),
    colormap: 'viridis',
    range: [1, 2],
    opacity: 0.5
  }))
  data.setFrame(2)
  await image.load()
  await image.clone({ layer: 'region', atlas: false }).load()
  expect(downloads).toEqual([`${site}/map.nii`])
})

test('a surface is downloaded once, also to inflate it or to find its vertices', async () => {
  const downloads = recordDownloads()
  const client = createClient()
  const folded = { url: `${site}/mid.surf.gii` }
  const [inflated, mesh, flat] = await Promise.all(
    [
      { ...folded, inflated: true },
      folded,
      { url: `${site}/flat.surf.gii`, additionalUrl: folded.url }
    ].map((options) => client.openMesh(options).load())
  )
  expect(inflated!.fiducial).toBe(mesh)
  expect(flat!.fiducial).toBe(mesh)
  expect(downloads.sort()).toEqual([`${site}/flat.surf.gii`, `${site}/mid.surf.gii`])
})
