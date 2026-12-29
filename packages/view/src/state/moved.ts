import {
  type BrainImage,
  type BrainPosition,
  type Catalog,
  findCatalogImage,
  findImageByName,
  getImageId,
  getSurfaceTypes,
  type ImageKind,
  isAtlas,
  isOnSurface,
  type LayerKind,
  locate,
  type RenderOptions,
  type ShownImage,
  showImage
} from '@brainshow/data'
import { hasAutoRange } from '../ui/histogram'
import type { SharedValues } from './stores'

/** What had no match in a catalog, and where it was: another one can have it */
export type MissingImage = {
  list: 'overlays' | 'regions'
  index: number
  item: ShownImage
}

export type MovedValues = {
  /** Backgrounds, positions and types of surfaces are left out without a match */
  values: Partial<SharedValues>
  missing: MissingImage[]
  /** What replaces each of the images that were shown, and of their sources */
  replaced: Map<BrainImage, BrainImage>
}

const layers = { overlays: 'overlay', regions: 'region' } as const

/**
 * The image with the same name of whom is shown now or, if there is none, the same
 * file: the images of others, e.g. the atlases of a group, are in other collections.
 * The anatomy of a group is not kept for a subject, unless it was already chosen as
 * that of others.
 */
function findMatch(
  catalog: Catalog,
  kind: ImageKind,
  item: Pick<ShownImage, 'id' | 'collection' | 'name'>
) {
  const same = findCatalogImage(catalog, kind, item.id)
  if (same?.collection === item.collection) return same
  const found = findImageByName(catalog, kind, item)
  return found ?? (kind === 'maps' ? same : undefined)
}

/** The ID, in another catalog, of an image that was chosen in this one */
export function moveImageId(
  from: Catalog,
  to: Catalog,
  kind: ImageKind,
  id: string
) {
  const entry = findCatalogImage(from, kind, id)
  const match = entry && findMatch(to, kind, { ...entry, id })
  return match && getImageId(match.image)
}

/** A region that was made here can be shown where its voxels, or vertices, are */
const canStay = ({ space, topology }: Catalog, { image }: ShownImage) =>
  isOnSurface(image)
    ? image.file.topology === topology
    : image.file.space === space

/** The options of an image, for another one: an automatic range is not among them */
function getOptions({ image }: ShownImage, isForAtlas: boolean) {
  const data = image.getData()
  const { render } = image
  if (!render || !!render.atlas !== isForAtlas) return
  if (!data || !hasAutoRange(data)) return render as RenderOptions
  return { ...render, range: undefined } as RenderOptions
}

function moveImage(
  catalog: Catalog,
  kind: ImageKind,
  layer: LayerKind,
  item: ShownImage
): ShownImage | undefined {
  if (item.region) return canStay(catalog, item) ? item : undefined
  const entry = findMatch(catalog, kind, item)
  if (!entry) return
  const options = getOptions(item, layer === 'region' && isAtlas(entry.image))
  const frame = item.image.getData()?.frame
  return {
    ...showImage(entry, layer, options, frame),
    visible: item.visible,
    basinFilters: item.basinFilters
  }
}

/**
 * A position in another brain: the same vertex, if it is exactly there, as it is
 * the same place of the cortex; otherwise, the same coordinates
 */
function movePosition(
  from: Catalog,
  to: Catalog,
  { points, vertices }: BrainPosition
): BrainPosition | undefined {
  const { space, topology } = to
  const vertex = topology ? vertices[topology] : undefined
  const onVertex = vertex && { points: {}, vertices: { [topology!]: vertex } }
  const point = from.space ? points[from.space] : undefined
  const known = onVertex && locate(from, onVertex).points[from.space ?? '']
  if (onVertex && (!point || point.every((x, i) => x === known?.[i])))
    return onVertex
  const spaces = [space, ...to.fiducials.map(({ file }) => file.space)]
  const shared = Object.entries(points).filter(([name]) =>
    spaces.includes(name)
  )
  return shared.length > 0
    ? { points: Object.fromEntries(shared), vertices: {} }
    : onVertex
}

/**
 * What was shown with a catalog, with the images of another one, e.g. of another
 * subject or in another space, that have the same names, or that still are there.
 * What was missing until now comes back, if it is there again.
 */
export function moveValues(
  from: Catalog,
  to: Catalog,
  current: Partial<SharedValues>,
  alreadyMissing: MissingImage[] = []
): MovedValues {
  const { volume, surface, position, surfaceType, ...others } = current
  const values: Partial<SharedValues> = { ...others }
  const missing: MissingImage[] = []
  const replaced: MovedValues['replaced'] = new Map()
  const move = (kind: ImageKind, layer: LayerKind, item: ShownImage) => {
    const moved = moveImage(to, kind, layer, item)
    if (!moved) return
    replaced.set(item.image, moved.image)
    if (item.source && moved.source)
      replaced.set(item.source.image, moved.source.image)
    return moved
  }
  const moveList = (list: MissingImage['list']) => {
    const all = (current[list] ?? []).map((item) => ({ item, isBack: false }))
    for (const { index, item } of alreadyMissing.filter((m) => m.list === list))
      all.splice(index, 0, { item, isBack: true })
    const found = all.flatMap(({ item, isBack }, index) => {
      const moved = move('maps', layers[list], item)
      if (!moved) missing.push({ list, index, item })
      return moved ? [{ moved, isBack }] : []
    })
    // In the meantime, it may have been chosen again
    return found
      .filter(
        ({ moved, isBack }) =>
          !isBack ||
          !found.some((other) => !other.isBack && other.moved.id === moved.id)
      )
      .map(({ moved }) => moved)
  }
  if (volume) values.volume = move('volumes', 'background', volume)
  if (surface) values.surface = move('surfaces', 'background', surface)
  if (current.overlays) values.overlays = moveList('overlays')
  if (current.regions) values.regions = moveList('regions')
  if (position) values.position = movePosition(from, to, position)
  if (surfaceType && getSurfaceTypes(to.meshes).includes(surfaceType))
    values.surfaceType = surfaceType
  // Without a match
  for (const name of ['volume', 'surface', 'position'] as const)
    if (!values[name]) delete values[name]
  return { values, missing, replaced }
}
