import { MantineProvider } from '@mantine/core'
import {
  type Catalog,
  createStore,
  type ShownImage,
  showImage
} from '@brainshow/data'
import {
  BrainshowProvider,
  CatalogProvider,
  OverlaysContext,
  RegionsContext,
  SurfaceTypeContext,
  VolumeContext
} from '@brainshow/data/react'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { NamingAtlasContext, useNamingAtlases, useShownData } from '#/react'
import { BrainView, Sidebar } from '#/ui'
import { BrainViewMode } from '#/view'
import { createImages } from './state/images'

vi.stubGlobal('window', globalThis)

const { client, image, map } = createImages()
const T1w = showImage(image('T1w'), 'background')
const [first, second] = ['first', 'second'].map((id) =>
  showImage(map(id), 'overlay')
) as [ShownImage, ShownImage]
const region = showImage(map('region'), 'region')

const surface = (type: string, hemisphere: string) =>
  ({ type, hemisphere, file: { hemisphere } }) as unknown as Catalog['meshes'][0]
const catalog: Catalog = {
  space: 'MNI',
  images: [],
  meshes: [
    surface('pial', 'L'),
    surface('pial', 'R'),
    surface('inflated', 'L')
  ],
  fiducials: []
}

const render = (overlays: ShownImage[], children: ReactNode) =>
  renderToStaticMarkup(
    [
      createElement(VolumeContext, { value: createStore(T1w) as never }),
      createElement(OverlaysContext, { value: createStore(overlays) }),
      createElement(RegionsContext, { value: createStore([region]) }),
      createElement(SurfaceTypeContext, { value: createStore('pial') })
    ].reduceRight<ReactNode>(
      (inner, { type, props }) =>
        createElement(type as never, props as object, inner),
      createElement(CatalogProvider, { catalog, children })
    )
  )

function getShown(view: BrainViewMode, overlays: ShownImage[]) {
  let shown: ReturnType<typeof useShownData> | undefined
  const Reader = () => {
    shown = useShownData(view)
    return null
  }
  render(overlays, createElement(Reader))
  return shown!
}

test('a view shows what the contexts tell, with the last images on top', () => {
  const slices = getShown(BrainViewMode.Orthogonal, [first, second])
  expect(slices.images).toEqual(
    [T1w, second, first, region].map(({ image }) => image)
  )
  expect(slices.meshes).toEqual([])
  const surfaces = getShown(BrainViewMode.LeftMesh, [
    { ...first, visible: false },
    second
  ])
  // Volumes are not the background of surfaces
  expect(surfaces.images).toEqual([second.image, region.image])
  expect(surfaces.meshes).toEqual(catalog.meshes.slice(0, 2))
})

const withMantine = (element: ReactNode) =>
  createElement(
    BrainshowProvider,
    { client },
    createElement(MantineProvider, null, element)
  )

test('a view with menus works on its own', () => {
  const view = createElement(BrainView, {
    view: { kind: 'slice', orientation: 'axial' },
    onChange: () => {}
  })
  const html = render([], withMantine(view))
  expect(html).toContain('aria-label="View options"')
  expect(html).toContain('axial')
  expect(html).toContain('T1w')
})

test('the controls work on their own', () => {
  const html = render([first], withMantine(createElement(Sidebar)))
  for (const name of ['T1w', 'first', 'region']) expect(html).toContain(name)
})

test('the catalog names the places until the user chooses an atlas', () => {
  const atlas = (id: string) =>
    map(id, { render: { layer: 'region', atlas: true } })
  const images = [atlas('one'), atlas('two')]
  const getNaming = (choice: object) => {
    let id: string | undefined
    const Reader = () => {
      id = useNamingAtlases()(first).id
      return null
    }
    renderToStaticMarkup(
      createElement(
        CatalogProvider,
        {
          catalog: { ...catalog, images, isNaming: ({ file }) => file.url === 'two' }
        },
        createElement(
          NamingAtlasContext,
          { value: createStore(choice) },
          createElement(Reader)
        )
      )
    )
    return id
  }
  expect(getNaming({})).toBe('two')
  expect(getNaming({ volume: 'one' })).toBe('one')
  expect(getNaming({ volume: null })).toBeUndefined()
  // The one of the images on surfaces is another one
  expect(getNaming({ surface: 'one' })).toBe('two')
})
