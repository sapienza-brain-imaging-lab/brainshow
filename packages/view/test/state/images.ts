import {
  type CatalogImage,
  createBrainshowClient,
  ImageDataType,
  type ImageOptions
} from '@brainshow/data'

const createClient = () =>
  createBrainshowClient({
    plugins: [
      {
        name: 'test',
        openImage: () => () => ({
          dataType: ImageDataType.FLOAT32,
          numFrames: 3,
          volume: {
            dims: [1, 1, 1],
            pixdims: [1, 1, 1],
            affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
            loadData: async () => new Float32Array(1)
          },
          surface: {}
        })
      }
    ]
  })

type Options = Partial<CatalogImage> & {
  topology?: string
  render?: ImageOptions['render']
}

/** The images of a window: another one would have its own client */
export function createImages(space = 'MNI') {
  const client = createClient()
  const image = (
    id: string,
    { topology, render = { layer: 'background' }, ...entry }: Options = {}
  ): CatalogImage => ({
    image: client.openImage({
      name: `${id}.nii`,
      url: id,
      space,
      topology,
      render
    }),
    name: id,
    collection: 'anatomy',
    meshes: [],
    ...entry
  })
  const map = (id: string, options: Options = {}) =>
    image(id, {
      collection: 'maps',
      render: { layer: 'region' },
      ...options
    })
  return { client, image, map }
}
