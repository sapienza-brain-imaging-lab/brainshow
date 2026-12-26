import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { createBrainshowClient, ImageDataType } from '@brainshow/data'
import { BrainshowProvider, useLoadedImages } from '@brainshow/data/react'

vi.stubGlobal('window', globalThis)

test('an image that cannot be loaded does not hide the next ones', async () => {
  const client = createBrainshowClient({
    plugins: [
      {
        name: 'test',
        openImage: () => () => ({
          dataType: ImageDataType.FLOAT32,
          numFrames: 1,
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
  const images = ['first.nii', 'broken.nii', 'last.nii'].map((name) =>
    client.openImage({ name, url: name })
  )
  await images[0]!.load()
  await images[2]!.load()
  let loaded: string[] = []
  const Test = () => {
    loaded = useLoadedImages(images).map(({ file }) => file.name)
    return null
  }
  renderToString(
    createElement(BrainshowProvider, { client }, createElement(Test))
  )
  expect(loaded).toEqual(['first', 'last'])
})
