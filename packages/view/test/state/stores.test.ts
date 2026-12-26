import { createStore } from '@brainshow/data'
import { PositionContext, useShared } from '@brainshow/data/react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { CameraContext } from '#/react'
import { defaultCamera, getCamera } from '#/view'
import { createStores, type Stores, StoresProvider } from '#/state'

const Camera = () => {
  const [camera] = useShared(CameraContext)
  const [position] = useShared(PositionContext)
  return createElement('i', null, JSON.stringify([camera, position ?? null]))
}

test('a view shows the values of the nearest provider', () => {
  const position = { points: { MNI: [1, 2, 3] as const }, vertices: {} }
  const shared = {
    ...createStores({ camera: [1, 2] as const }),
    position: createStore(position)
  } as unknown as Stores
  const render = (stores: Stores) =>
    renderToStaticMarkup(
      createElement(StoresProvider, { stores }, createElement(Camera))
    ).replaceAll('&quot;', '"')
  const place = JSON.stringify(position)
  expect(render(shared)).toBe(`<i>[[1,2],${place}]</i>`)
  // It has its own viewpoint, but the same crosshair
  const camera = getCamera('medial')
  const own = { ...shared, ...createStores({ camera }) }
  expect(render(own)).toBe(`<i>[${JSON.stringify(camera)},${place}]</i>`)
})

test('outside of any provider there are the default values', () => {
  const html = renderToStaticMarkup(createElement(Camera))
  expect(html).toBe(`<i>${JSON.stringify([defaultCamera, null])}</i>`)
})
