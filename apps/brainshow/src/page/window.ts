import {
  type Catalog,
  findCatalogImage,
  getPointPosition,
  type ImageKind,
  showImage
} from '@brainshow/data'
import {
  createStores,
  defaultCamera,
  defaultSliceRolls,
  defaultSliceZoom,
  defaultSurfaceZoom,
  type Stores
} from '@brainshow/view'
import { createLayout, type LayoutName } from './layouts'
import type { View } from './views'

/** Everything in a window, apart from what the address already tells */
export type WindowState = {
  layout: LayoutName
  stores: Stores
  rows: View[][]
}

/** What must be shown at first */
export type WindowRequest = {
  /** Their IDs: for each background, and for the maps, the first one is shown */
  images?: string[]
  surfaceType?: string
}

/** What a window shows when it is opened */
export function createWindow(
  catalog: Catalog,
  space: string,
  { images = [], surfaceType = 'inflated' }: WindowRequest = {}
): WindowState {
  const find = (kind: ImageKind) =>
    images
      .map((id) => findCatalogImage(catalog, kind, id))
      .find((entry) => entry)
  const createBackground = (kind: 'volumes' | 'surfaces') => {
    const entry = find(kind)
    return entry && showImage(entry, 'background')
  }
  const map = find('maps')
  const createMaps = (layer: 'overlay' | 'region') =>
    map?.image.firstRender?.layer === layer ? [showImage(map, layer)] : []
  const layout = !catalog.topology
    ? 'slices'
    : catalog.space
      ? 'surface+slices'
      : 'split'
  return {
    layout,
    rows: createLayout(layout),
    stores: createStores({
      volume: createBackground('volumes'),
      surface: createBackground('surfaces'),
      overlays: createMaps('overlay'),
      regions: createMaps('region'),
      surfaceType,
      position: getPointPosition(space, [0, 0, 0]),
      camera: defaultCamera,
      sliceRolls: defaultSliceRolls,
      surfaceZoom: defaultSurfaceZoom,
      sliceZoom: defaultSliceZoom
    })
  }
}
