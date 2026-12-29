import {
  type BrainImage,
  type Catalog,
  cloneShownImage,
  type Store
} from '@brainshow/data'
import type { SignalOptions } from '@brainshow/spm/ui'
import {
  createStores,
  getValues,
  type MissingImage,
  moveImageId,
  moveValues,
  type NamingAtlasChoice
} from '@brainshow/view'
import type { OpenedTable } from './table'
import type { View } from './views'
import type { WindowState } from './window'

/** A window before showing another subject, or other spaces */
export type LeftWindow = {
  catalog: Catalog
  state: WindowState
  tables: OpenedTable[]
  /** Of the table that is in front of the others */
  frontImage?: BrainImage
  /** The ID of a region */
  signalRegion?: string
  signalOptions?: SignalOptions
  namingAtlases: Store<NamingAtlasChoice>
  /** What was shown before, but not here */
  missing: MissingImage[]
}

const hasSameViews = (a: Catalog, b: Catalog) =>
  !a.space === !b.space && !a.topology === !b.topology

/**
 * A window with the images of another catalog, as similar as possible to the one
 * that is left. `fresh` has what to show if there is nothing similar.
 */
export function moveWindow(
  left: LeftWindow,
  catalog: Catalog,
  fresh: WindowState
) {
  const { state } = left
  const defaults = getValues(fresh.stores)
  const current = getValues(state.stores)
  const { values, missing, replaced } = moveValues(
    left.catalog,
    catalog,
    current,
    left.missing
  )
  const moveView = (view: View): View => {
    const own = getValues(view.own)
    const moved = moveValues(left.catalog, catalog, own).values
    const { volume, surface, position, surfaceType } = defaults
    const copy = (item: typeof volume) => item && cloneShownImage(item)
    const others = {
      volume: copy(volume),
      surface: copy(surface),
      position,
      surfaceType
    }
    const needed = Object.fromEntries(
      Object.entries(others).filter(([name]) => name in own)
    )
    return { ...view, own: createStores({ ...needed, ...moved }) } as View
  }
  const keepsViews = hasSameViews(left.catalog, catalog)
  const tables = left.tables.flatMap((table) => {
    const image = replaced.get(table.image)
    return image ? [{ ...table, image }] : []
  })
  const region = current.regions.find(({ id }) => id === left.signalRegion)
  const regionImage = region && replaced.get(region.image)
  // Those that are not here are chosen as at first
  const namingAtlases = Object.fromEntries(
    Object.entries(left.namingAtlases.get()).flatMap(([key, id]) => {
      const moved = id && moveImageId(left.catalog, catalog, 'maps', id)
      return id && !moved ? [] : [[key, moved]]
    })
  ) as NamingAtlasChoice
  const wasMissing = left.missing.map(({ item }) => item)
  return {
    state: {
      layout: keepsViews ? state.layout : fresh.layout,
      rows: keepsViews
        ? state.rows.map((row) => row.map(moveView))
        : fresh.rows,
      stores: createStores({ ...defaults, ...values })
    } satisfies WindowState,
    tables,
    frontImage: left.frontImage && replaced.get(left.frontImage),
    signalRegion: values.regions?.find(({ image }) => image === regionImage)
      ?.id,
    signalOptions: left.signalOptions,
    namingAtlases,
    missing,
    /** The names of what has just disappeared */
    gone: missing
      .filter(({ item }) => !wasMissing.includes(item))
      .map(({ item }) => item.name)
  }
}
