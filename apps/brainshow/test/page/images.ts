import {
  type CatalogImage,
  createBrainshowClient,
  ImageDataType
} from '@brainshow/data'

/** The images of a window: another one would have its own client */
export function createImages() {
  const openImage = () => () => ({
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
  const client = createBrainshowClient({
    plugins: [{ name: 'test', openImage }]
  })
  const create =
    (collection: string, layer: 'background' | 'region') =>
    (id: string): CatalogImage => ({
      image: client.openImage({
        name: `${id}.nii`,
        url: id,
        space: 'MNI',
        render: { layer }
      }),
      name: id,
      collection,
      meshes: []
    })
  return {
    image: create('anatomy', 'background'),
    map: create('maps', 'region')
  }
}
