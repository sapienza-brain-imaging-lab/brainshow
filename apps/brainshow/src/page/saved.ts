import type { Catalog } from '@brainshow/data'
import {
  areSavedValues,
  createStores,
  decodeText,
  encodeText,
  getValues,
  restoreValues,
  type SavedValues,
  type SharedValues,
  saveValues
} from '@brainshow/view'
import { type LayoutName, layouts, newViewId } from './layouts'
import { getLinks, type View } from './views'
import type { WindowState } from './window'

type SavedView = Omit<View, 'id' | 'own'> & { own: Partial<SavedValues> }

export type SavedWindow = {
  /** To be increased if older links cannot be read any more */
  version: 4
  layout: LayoutName
  values: SavedValues
  rows: SavedView[][]
}

export const saveWindow = (state: WindowState): SavedWindow => ({
  version: 4,
  layout: state.layout,
  values: saveValues(getValues(state.stores)) as SavedValues,
  rows: state.rows.map((row) =>
    row.map(({ id: _, own, ...view }) => ({
      ...view,
      own: saveValues(getValues(own))
    }))
  )
})

/** What was in a window; images that are not available any more are skipped */
export function restoreWindow(catalog: Catalog, saved: SavedWindow) {
  let isComplete = true
  const restore = (saved: Partial<SavedValues>) => {
    const restored = restoreValues(catalog, saved)
    isComplete &&= restored.isComplete
    return restored.values
  }
  // Backgrounds are not saved if there are none
  const restoreOwn = ({ kind, unlinked, own }: SavedView) =>
    createStores({
      ...Object.fromEntries(
        getLinks(kind)
          .filter(({ key }) => unlinked.includes(key))
          .map(({ parameter }) => [parameter, undefined])
      ),
      ...restore(own)
    })
  const values = {
    volume: undefined,
    surface: undefined,
    ...restore(saved.values)
  } as SharedValues
  const state: WindowState = {
    layout: saved.layout,
    stores: createStores(values),
    rows: saved.rows.map((row) =>
      row.map(
        (view) => ({ ...view, id: newViewId(), own: restoreOwn(view) }) as View
      )
    )
  }
  return { state, isComplete }
}

export const encodeWindow = (saved: SavedWindow) => encodeText(saved)

/** Undefined if the text is not a window saved by this app */
export async function decodeWindow(text: string) {
  const saved = await decodeText(text)
  return isSavedWindow(saved) ? saved : undefined
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Only backgrounds can be missing */
const requiredValues = [
  'overlays',
  'regions',
  'surfaceType',
  'position',
  'camera',
  'sliceRolls',
  'surfaceZoom',
  'sliceZoom'
]

/** Whoever makes a link can write anything in it */
function isSavedWindow(value: unknown): value is SavedWindow {
  if (!isObject(value) || value.version !== 4) return false
  const { layout, values, rows } = value
  return (
    layouts.some(({ value }) => value === layout) &&
    areSavedValues(values) &&
    requiredValues.every((name) => name in values) &&
    Array.isArray(rows) &&
    rows.every((row) => Array.isArray(row) && row.every(isView))
  )
}

/** Only backgrounds can be missing */
const hasOwnValues = ({ kind, unlinked, own }: SavedView) =>
  getLinks(kind).every(
    ({ key, parameter }) =>
      !unlinked.includes(key) ||
      parameter in own ||
      parameter === 'volume' ||
      parameter === 'surface'
  )

const isView = (view: unknown) =>
  isObject(view) &&
  (view.kind === 'surface' || view.kind === 'slice') &&
  Array.isArray(view.unlinked) &&
  areSavedValues(view.own) &&
  hasOwnValues(view as SavedView) &&
  (view.kind === 'surface'
    ? ['left', 'right', 'both'].includes(view.hemisphere as string)
    : ['sagittal', 'coronal', 'axial'].includes(view.orientation as string))
