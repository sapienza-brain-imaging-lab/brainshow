import {
  type BrainImage,
  type Catalog,
  findCatalogImage,
  getImageMenu,
  type RenderOptions,
  type ShownImage,
  showImage
} from '@brainshow/data'
import { type SavedItem, saveItem } from './saved'

/** Another subject can have the same region, in a file with another ID */
type RegionName = { id: string; collection: string; name: string }

export type RegionChanges = {
  /** Added, or shown in another way */
  changed: (RegionName & SavedItem)[]
  removed: RegionName[]
}

const getName = ({ id, name, collection }: ShownImage): RegionName => ({
  id,
  name,
  collection
})

export const describeRegion = (item: ShownImage) => ({
  ...getName(item),
  ...saveItem(item)
})

/** What has changed in the list of regions; their order does not matter */
export function getRegionChanges(
  allBefore: ShownImage[],
  allAfter: ShownImage[]
): RegionChanges {
  // The others only are in this window
  const hasFile = ({ region }: ShownImage) => !region
  const before = allBefore.filter(hasFile)
  const after = allAfter.filter(hasFile)
  const isIn = (items: ShownImage[], { id }: ShownImage) =>
    items.some((item) => item.id === id)
  return {
    changed: after
      .filter(({ id, visible }) => {
        const old = before.find((item) => item.id === id)
        return !old || old.visible !== visible
      })
      .map(describeRegion),
    removed: before.filter((item) => !isIn(after, item)).map(getName)
  }
}

/** The same region or, if there is none, that of another subject */
const findSame = (items: ShownImage[], { id, collection, name }: RegionName) =>
  items.find((item) => item.id === id) ??
  items.find((item) => item.collection === collection && item.name === name)

/**
 * The regions after the changes made in another window. Those that cannot be
 * shown here are ignored. `onOptions` is called before changing the options of a
 * region that was already shown.
 */
export function applyRegionChanges(
  catalog: Catalog,
  regions: ShownImage[],
  { changed, removed }: RegionChanges,
  onOptions: (image: BrainImage, render: RenderOptions) => void
): ShownImage[] {
  const gone = removed.map((name) => findSame(regions, name))
  let items = regions.filter((item) => !gone.includes(item))
  for (const change of changed) {
    const known = findSame(items, change)
    const { render, visible } = change
    const data = known?.image.getData()
    if (known && (data || !render)) {
      items = items.map((item) =>
        item === known ? { ...known, visible } : item
      )
      if (!data || !render) continue
      onOptions(known.image, render)
      data.setRenderOptions(render)
      continue
    }
    const entry =
      findCatalogImage(catalog, 'maps', change.id) ??
      getImageMenu(catalog, 'maps')
        .find(({ name }) => name === change.collection)
        ?.images.find(({ name }) => name === change.name)
    if (!entry) continue
    const item = showImage(entry, 'region', render)
    items = [{ ...item, visible }, ...items.filter((i) => i !== known)]
  }
  return items
}
