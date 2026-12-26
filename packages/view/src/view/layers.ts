import type {
  AnyNumberArray,
  BrainImage,
  BrainImageData,
  LayerKind,
  LUT,
  OutlineMode
} from '@brainshow/data'

export type LayerMap<T> = { map: T; layer: LayerKind }

/** The maps of the images that are loaded, from the bottom: see BrainDataProps */
export function getLayers<T>(
  images: BrainImage[],
  getMaps: (data: BrainImageData) => T[]
): LayerMap<T>[] {
  const layers: Record<LayerKind, LayerMap<T>[]> = {
    background: [],
    overlay: [],
    region: []
  }
  for (const image of images) {
    const data = image.getData()
    if (!data) continue
    const { layer } = data.render
    layers[layer].push(...getMaps(data).map((map) => ({ map, layer })))
  }
  return [...layers.background.slice(0, 1), ...layers.overlay, ...layers.region]
}

/** As Niivue expects it: 0 for none, 1 in the color of each region, -1 black */
export function getOutlineBorder(outline: OutlineMode) {
  if (outline === 'none') return 0
  return outline === 'color' ? 1 : -1
}

/**
 * Niivue draws all the values in the first 2/256 of a table with the same
 * color, so that in large tables many labels, and the background, would be
 * wrong. Here the table is preceded by enough unused items.
 */
export function padLut(table: LUT): LUT {
  const size = table.lut.length / 4
  const padding = Math.ceil(size / 127) + 1
  const lut = new Uint8ClampedArray((size + padding) * 4)
  lut.set(table.lut, padding * 4)
  return { ...table, lut, min: (table.min ?? 0) - padding }
}

/** The values of an image, where transparent labels become zero */
export function hideLabels<T extends AnyNumberArray>(
  values: T,
  lut: Uint8ClampedArray
): T {
  const isHidden = (value: number) => lut[value * 4 + 3] === 0
  let result: T | undefined
  for (let i = 0; i < values.length; i++) {
    if (values[i] === 0 || !isHidden(values[i]!)) continue
    // Copied only if needed
    result ??= values.slice() as T
    result[i] = 0
  }
  return result ?? values
}

type Range = { cal_min?: number; cal_minNeg: number; cal_maxNeg: number }

/**
 * The color of NaN depends on the graphics card: they are replaced by a value
 * that has no color, because it is below the minimum. If negative values have
 * their own colors, it must be between the two ranges.
 */
export function replaceMissing<T extends ArrayLike<number>>(
  values: T,
  { cal_minNeg, cal_maxNeg }: Range
): T | Float32Array | Float64Array {
  if (!(values instanceof Float32Array || values instanceof Float64Array))
    return values
  if (!values.some(Number.isNaN)) return values
  const missing = cal_minNeg < cal_maxNeg ? cal_maxNeg : -1e30
  return values.map((value) => (Number.isNaN(value) ? missing : value))
}

/** The colors of a table that are completely transparent become black */
export function blackenTransparent(lut: Uint8ClampedArray) {
  const result = lut.slice()
  for (let i = 0; i < result.length; i += 4)
    if (result[i + 3] === 0) result.fill(0, i, i + 3)
  return result
}
