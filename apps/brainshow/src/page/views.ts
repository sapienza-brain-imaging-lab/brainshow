import { cloneShownImage, createStore, type ShownImage } from '@brainshow/data'
import type {
  SharedName,
  SharedValues,
  SliceShape,
  Stores,
  SurfaceShape
} from '@brainshow/view'

/** What each view can share with the window */
export type LinkKey =
  | 'background'
  | 'overlays'
  | 'regions'
  | 'surfaceType'
  | 'location'
  | 'viewpoint'
  | 'zoom'

export type ViewKind = View['kind']

type LinkInfo = {
  key: LinkKey
  label: string
  /** The parameter of each kind of view, if it has one */
  surface: SharedName
  slice?: SharedName
}

const links: LinkInfo[] = [
  {
    key: 'background',
    label: 'Background',
    surface: 'surface',
    slice: 'volume'
  },
  {
    key: 'overlays',
    label: 'Overlays',
    surface: 'overlays',
    slice: 'overlays'
  },
  { key: 'regions', label: 'Regions', surface: 'regions', slice: 'regions' },
  { key: 'surfaceType', label: 'Surface type', surface: 'surfaceType' },
  {
    key: 'location',
    label: 'Location',
    surface: 'position',
    slice: 'position'
  },
  {
    key: 'viewpoint',
    label: 'Viewpoint',
    surface: 'camera',
    slice: 'sliceRolls'
  },
  { key: 'zoom', label: 'Zoom', surface: 'surfaceZoom', slice: 'sliceZoom' }
]

/** What a kind of view can share, with the name of the parameter */
export const getLinks = (kind: ViewKind) =>
  links.flatMap(({ key, label, [kind]: parameter }) =>
    parameter ? [{ key, label, parameter }] : []
  )

type CommonView = {
  id: string
  /** What is not shared with the window */
  unlinked: LinkKey[]
  /**
   * What is used instead of what is not shared. It is kept when it is shared
   * again, so as to find it later
   */
  own: Partial<Stores>
}

export type SurfaceView = CommonView & SurfaceShape
export type SliceView = CommonView & SliceShape

export type View = SurfaceView | SliceView

/** What a view shows: the stores of the window, except for its own ones */
export function getStores(shared: Stores, view: View): Stores {
  const own = getLinks(view.kind)
    .filter(({ key }) => view.unlinked.includes(key))
    .map(({ parameter }) => [parameter, view.own[parameter]])
  return { ...shared, ...Object.fromEntries(own) }
}

const isShownImage = (value: unknown): value is ShownImage =>
  typeof value === 'object' && value !== null && 'image' in value

/** The options of the images of a view must not change those of the window */
const copyParameter = (value: SharedValues[SharedName]) =>
  Array.isArray(value)
    ? value.map((item) => (isShownImage(item) ? cloneShownImage(item) : item))
    : isShownImage(value)
      ? cloneShownImage(value)
      : value

/**
 * Starts or stops sharing something with the window. The first time, a view
 * starts from what it was showing; then, from the last values of its own.
 */
export function toggleLink<T extends View>(
  view: T,
  key: LinkKey,
  shared: Stores
): T {
  if (view.unlinked.includes(key))
    return { ...view, unlinked: view.unlinked.filter((k) => k !== key) }
  const { parameter } = getLinks(view.kind).find((link) => link.key === key)!
  const own = {
    [parameter]: createStore(copyParameter(shared[parameter].get())),
    ...view.own
  }
  return { ...view, unlinked: [...view.unlinked, key], own }
}
