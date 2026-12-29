import type { BrainImageData, LayerKind } from '@brainshow/data'

/** How many elements of an image fall in each of equal bins */
export type Histogram = {
  /** Lower end of the first bin */
  min: number
  /** Upper end of the last bin */
  max: number
  counts: number[]
}

/** Of the finite values only */
export const computeHistogram = (
  values: ArrayLike<number>,
  bins = 128
): Histogram => {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < values.length; i++) {
    const value = values[i]!
    if (!Number.isFinite(value)) continue
    if (value < min) min = value
    if (value > max) max = value
  }
  if (min > max) return { min: 0, max: 1, counts: new Array(bins).fill(0) }
  if (min === max) max = min + 1
  const counts = new Array<number>(bins).fill(0)
  const scale = bins / (max - min)
  for (let i = 0; i < values.length; i++) {
    const value = values[i]!
    if (Number.isFinite(value))
      counts[Math.min(Math.floor((value - min) * scale), bins - 1)]!++
  }
  return { min, max, counts }
}

/** The value below which a fraction of the elements falls */
export const getPercentile = (
  { min, max, counts }: Histogram,
  fraction: number
) => {
  const total = counts.reduce((sum, count) => sum + count, 0)
  const width = (max - min) / counts.length
  let sum = 0
  for (const [i, count] of counts.entries()) {
    if (sum + count >= fraction * total) {
      const inside = count > 0 ? (fraction * total - sum) / count : 0
      return min + (i + inside) * width
    }
    sum += count
  }
  return max
}

/**
 * A range that leaves out the extreme values. Images without negative values
 * start from zero.
 */
export const getAutoRange = (histogram: Histogram): [number, number] => [
  histogram.min >= 0 ? 0 : getPercentile(histogram, 0.01),
  getPercentile(histogram, 0.99)
]

/**
 * Of all its maps together, if there are any, and also of the values that the
 * thresholds hide. For time series, it is that of a frame.
 */
export function getHistogram({ volume, surface }: BrainImageData) {
  const maps = [volume, surface.L, surface.R]
    .map((map) => map?.allValues)
    .filter((values) => values !== undefined)
  if (maps.length === 0) return
  if (maps.length === 1) return computeHistogram(maps[0]!)
  const values = new Float32Array(
    maps.reduce((total, { length }) => total + length, 0)
  )
  let start = 0
  for (const map of maps) {
    values.set(map, start)
    start += map.length
  }
  return computeHistogram(values)
}

/** With which an image is shown, unless another range is given */
export const getFirstRange = (
  layer: LayerKind,
  histogram: Histogram
): [number, number] =>
  layer !== 'background' && histogram.max > 0
    ? [0, histogram.max]
    : getAutoRange(histogram)

/** Whether the range follows from the values: nobody has chosen another one */
export function hasAutoRange(data: BrainImageData) {
  const { render } = data
  if (render.atlas || !render.range) return true
  const { range, layer } = render
  const histogram = getHistogram(data)
  if (!histogram) return false
  return [getFirstRange(layer, histogram), getAutoRange(histogram)].some(
    (auto) => auto.every((value, i) => value === range[i])
  )
}

/** A step that gives round values, with about the given number of steps */
export const getStep = (span: number, steps = 200) => {
  const raw = span / steps
  if (!(raw > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(raw))
  const multiple = [1, 2, 5, 10].find((m) => m * power >= raw)!
  return multiple * power
}

/** Round values in a range, with about the given number of steps */
export function getTicks(min: number, max: number, steps: number) {
  const step = getStep(max - min, Math.max(1, steps))
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const first = Math.ceil(min / step - 1e-9)
  const last = Math.floor(max / step + 1e-9)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    // Without a negative zero
    const value = (first + i) * step || 0
    return { value, label: value.toFixed(digits) }
  })
}
