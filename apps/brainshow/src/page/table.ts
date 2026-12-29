import {
  type BrainImage,
  type BrainLocation,
  type BrainPosition,
  type Catalog,
  canShowInSlices,
  type Hemisphere,
  type ShownImage
} from '@brainshow/data'
import type { StatsPanelProps } from '@brainshow/spm/ui'
import {
  type Angles,
  getCloserView,
  isFlat,
  type Stores
} from '@brainshow/view'
import type { LayoutName } from './layouts'
import { getStores, type View, type ViewKind } from './views'

/**
 * The table of an image, or the signal of a source, and the only kind of views
 * above it
 */
export type OpenedTable = {
  image: BrainImage
  kind: ViewKind
  /** Of a table */
  rows?: StatsPanelProps['shown']
}

/**
 * What is shown above the table of an image: the surfaces, if it has a value on
 * the surface at a position, or if it cannot be in the slices; otherwise, these
 */
export function getTableViews(
  { space, topology, fiducials }: Catalog,
  { image }: ShownImage,
  position?: BrainPosition
): ViewKind {
  if (!space || !topology) return topology ? 'surface' : 'slice'
  const found = position && image.getValueAt(position)
  // Vertices without data are those of the medial wall
  const isOnSurface = found?.type === 'surface' && Number.isFinite(found.value)
  const isInSlices =
    image.getData()?.volume &&
    canShowInSlices(
      image.file,
      space,
      fiducials.map(({ file }) => file)
    )
  return isOnSurface || !isInSlices ? 'surface' : 'slice'
}

/** The only kind of views of a layout, if it has only one */
export const getLayoutViews = (name: LayoutName): ViewKind | undefined =>
  name === 'slices'
    ? 'slice'
    : name === 'surface+slices'
      ? undefined
      : 'surface'

/** Only the views of a kind, in their rows */
export const selectViews = (rows: View[][], kind: ViewKind) =>
  rows
    .map((row) => row.filter((view) => view.kind === kind))
    .filter((row) => row.length > 0)

/**
 * The camera of the window from which something on a hemisphere, that faces a
 * direction, can be seen; nothing if a view already shows it, or if none can
 */
export function getCameraTowards(
  stores: Stores,
  views: View[],
  hemisphere: Hemisphere,
  [x, y, z]: BrainLocation
): Angles | undefined {
  if (isFlat(stores.surfaceType.get())) return
  const side = hemisphere === 'L' ? 'left' : 'right'
  let camera: Angles | undefined
  for (const view of views) {
    if (view.kind !== 'surface') continue
    if (view.hemisphere !== 'both' && view.hemisphere !== side) continue
    // Cameras are those of the left hemisphere, unless both are shown
    const outwards = side === 'left' ? -x : x
    const direction: BrainLocation =
      view.hemisphere !== 'both'
        ? [-outwards, y, z]
        : // The other hemisphere hides the medial side
          [(side === 'left' ? -1 : 1) * Math.max(0.3, outwards), y, z]
    const current = getStores(stores, view).camera.get()
    const closer = getCloserView(current, direction)
    if (!closer) return
    if (!view.unlinked.includes('viewpoint'))
      camera ??= [closer[0], closer[1], current[2] ?? 0]
  }
  return camera
}
