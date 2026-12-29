import {
  type BrainImage,
  type BrainPosition,
  type BrainshowClient,
  type BrainValue,
  findCluster,
  getBasin,
  getCluster,
  getClusters,
  getDefaultRenderOptions,
  getElement,
  getPlace,
  type RenderOptions,
  type ShownImage,
  showImage
} from '@brainshow/data'
import type { SelectionOptions } from '#/view'

/** An empty region with the voxels and the vertices of an overlay, and its colors */
function createRegionItem(
  client: BrainshowClient,
  { image, meshes }: ShownImage,
  name: string
): ShownImage {
  const region = client.createRegion(image)
  const entry = { image: region.image, name, collection: 'Selection', meshes }
  // Only its border, so that the values of the overlay can still be seen
  const item = showImage(entry, 'region', {
    ...getDefaultRenderOptions('region'),
    ...getColors(image),
    opacity: 0,
    outline: 'black'
  })
  return { ...item, region }
}

/** The same color is the same value in an overlay and in its regions */
function getColors(image: BrainImage) {
  const { colormap, range } = image.getData()!
  return { colormap, range }
}

/**
 * With the number that it has in the tables, and the place of its peak, e.g.
 * "coherent t Cluster 12 Left precuneus"
 */
function getName(
  { image, name, basinFilters }: ShownImage,
  value: BrainValue,
  part: boolean,
  atlas?: BrainImage
) {
  const clusters = getClusters(image.getData()!, basinFilters)
  const { cluster, basin } = findCluster(clusters, value)!
  const { source, basins } = clusters[cluster - 1]!
  const [main] = basins
  const { peak } = part
    ? clusters.flatMap(({ basins }) => basins)[basin - 1]!
    : main!
  const place = getPlace(source, peak, atlas?.getData())
  const kind = part ? `Basin ${basin}` : `Cluster ${cluster}`
  return [name, kind, place.name].filter(Boolean).join(' ')
}

type ClusterOptions = SelectionOptions & {
  /** The ID of the region to be changed; a new one is made if it is not there */
  activeRegion?: string
  /** Instead of the first one that is visible */
  overlay?: ShownImage
  /** That names the places of an overlay, if it has been loaded */
  getAtlas?: (overlay: ShownImage) => BrainImage | undefined
}

type Selection =
  | { overlay: ShownImage; regions: ShownImage[]; activeRegion: string }
  /** Why nothing can be selected */
  | { problem: string }

/**
 * Selects the cluster at a point of the first overlay that is visible or, if only
 * a part is wanted, its basin. Its values are copied into a region, which does not
 * follow the threshold any more, and has its name, unless the user has given
 * another one. If it extends the region, it is removed from there when the point
 * already is in it.
 */
export function selectCluster(
  client: BrainshowClient,
  { overlays, regions }: Record<'overlays' | 'regions', ShownImage[]>,
  position: BrainPosition,
  { extend, part, activeRegion, ...options }: ClusterOptions
): Selection {
  const overlay = options.overlay ?? overlays.find(({ visible }) => visible)
  if (!overlay) return { problem: 'There is no overlay to select from' }
  const value = overlay.image.getValueAt(position)
  if (value?.map.heightThreshold === -Infinity)
    return { problem: `Set a threshold for ${overlay.name} first` }
  const selected =
    value && (part ? getBasin(value, overlay.basinFilters) : getCluster(value))
  if (!selected) return { problem: `No cluster of ${overlay.name} here` }

  const active = regions.find(
    ({ id, region }) => id === activeRegion && region?.isLike(overlay.image)
  )
  const name =
    active && (extend || active.hasOwnName)
      ? active.name
      : getName(overlay, value, part, options.getAtlas?.(overlay))
  const item = active ?? createRegionItem(client, overlay, name)
  const region = item.region!
  if (!extend) {
    region.replace(selected)
    // The values may be those of another overlay
    const { range } = getColors(overlay.image)
    active?.image
      .getData()
      ?.setRenderOptions((options) => ({ ...options, range }) as RenderOptions)
  } else if (region.has(getElement(value))) region.remove(selected)
  else region.add(selected)
  return {
    overlay,
    regions: active
      ? regions.map((other) =>
          other === item ? { ...item, name, visible: true } : other
        )
      : [item, ...regions],
    activeRegion: item.id
  }
}
