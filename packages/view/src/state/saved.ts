import {
  type Catalog,
  findCatalogImage,
  type ImageKind,
  type LayerKind,
  type RenderOptions,
  type ShownImage,
  showImage
} from '@brainshow/data'
import type { SharedValues } from './stores'

/** What is needed to show an image again */
export type SavedItem = Pick<ShownImage, 'id' | 'visible' | 'basinFilters'> & {
  render?: RenderOptions
  /** Of a time series, from 0 */
  frame?: number
}

/** What the contexts have, as it can be written in an address, or in a file */
export type SavedValues = Omit<
  SharedValues,
  'volume' | 'surface' | 'overlays' | 'regions'
> & {
  volume?: SavedItem
  surface?: SavedItem
  overlays: SavedItem[]
  regions: SavedItem[]
}

export const saveItem = ({
  id,
  visible,
  basinFilters,
  image
}: ShownImage): SavedItem => ({
  id,
  visible,
  basinFilters,
  render: image.getData()?.render,
  // Missing in the links of most images, which have only one
  frame: image.getData()?.frame || undefined
})

/** Those that can be found again */
const saveList = (items: ShownImage[]) =>
  items.filter(({ region }) => !region).map(saveItem)

export const saveValues = ({
  volume,
  surface,
  overlays,
  regions,
  ...others
}: Partial<SharedValues>): Partial<SavedValues> => ({
  ...others,
  ...(volume && { volume: saveItem(volume) }),
  ...(surface && { surface: saveItem(surface) }),
  ...(overlays && { overlays: saveList(overlays) }),
  ...(regions && { regions: saveList(regions) })
})

/** The values that were saved; images that are not available any more are skipped */
export function restoreValues(
  catalog: Catalog,
  { volume, surface, overlays, regions, ...others }: Partial<SavedValues>
) {
  let isComplete = true
  const restoreItem = (kind: ImageKind, layer: LayerKind, item: SavedItem) => {
    const entry = findCatalogImage(catalog, kind, item.id)
    if (!entry) {
      isComplete = false
      return
    }
    const { visible, basinFilters, render, frame } = item
    return {
      ...showImage(entry, layer, render, frame),
      visible,
      basinFilters
    }
  }
  const restoreList = (layer: LayerKind, items: SavedItem[]) =>
    items
      .map((item) => restoreItem('maps', layer, item))
      .filter((item) => item !== undefined)
  const values: Partial<SharedValues> = {
    ...others,
    ...(volume && { volume: restoreItem('volumes', 'background', volume) }),
    ...(surface && { surface: restoreItem('surfaces', 'background', surface) }),
    ...(overlays && { overlays: restoreList('overlay', overlays) }),
    ...(regions && { regions: restoreList('region', regions) })
  }
  return { values, isComplete }
}

/** The bytes of a stream, e.g. a compressed one */
const readAll = async (stream: ReadableStream<Uint8Array>) =>
  new Uint8Array(await new Response(stream as BodyInit).arrayBuffer())

const transform = (
  bytes: Uint8Array,
  through: CompressionStream | DecompressionStream
) => readAll(new Blob([bytes as BlobPart]).stream().pipeThrough(through))

/** As text that can be in an address */
export async function encodeText(value: unknown) {
  const bytes = await transform(
    new TextEncoder().encode(JSON.stringify(value)),
    new CompressionStream('deflate-raw')
  )
  const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** Undefined if the text does not come from encodeText() */
export async function decodeText(text: string): Promise<unknown> {
  try {
    const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = await transform(
      Uint8Array.from(binary, (character) => character.charCodeAt(0)),
      new DecompressionStream('deflate-raw')
    )
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return undefined
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isTuple = (value: unknown, length: number) =>
  Array.isArray(value) &&
  value.length === length &&
  value.every(Number.isFinite)

const isItem = (value: unknown) =>
  isObject(value) &&
  typeof value.id === 'string' &&
  typeof value.visible === 'boolean' &&
  (value.render === undefined || isObject(value.render)) &&
  (value.basinFilters === undefined ||
    (isObject(value.basinFilters) &&
      Object.values(value.basinFilters).every(Number.isFinite))) &&
  (value.frame === undefined ||
    (Number.isInteger(value.frame) && (value.frame as number) >= 0))

const isItemList = (value: unknown) =>
  Array.isArray(value) && value.every(isItem)

const checks: Record<keyof SharedValues, (value: unknown) => boolean> = {
  volume: isItem,
  surface: isItem,
  overlays: isItemList,
  regions: isItemList,
  surfaceType: (value) => typeof value === 'string',
  position: (value) =>
    isObject(value) &&
    isObject(value.points) &&
    Object.values(value.points).every((point) => isTuple(point, 3)) &&
    isObject(value.vertices) &&
    Object.values(value.vertices).every(
      (vertex) =>
        isObject(vertex) &&
        (vertex.hemisphere === 'L' || vertex.hemisphere === 'R') &&
        Number.isInteger(vertex.vertex)
    ),
  camera: (value) => isTuple(value, 2) || isTuple(value, 3),
  sliceRolls: (value) => isTuple(value, 3),
  surfaceZoom: (value) => isTuple(value, 3),
  sliceZoom: (value) => isTuple(value, 4)
}

/** Whoever makes a link can write anything in it */
export const areSavedValues = (value: unknown): value is Partial<SavedValues> =>
  isObject(value) &&
  Object.entries(value).every(([name, saved]) =>
    checks[name as keyof SharedValues]?.(saved)
  )
