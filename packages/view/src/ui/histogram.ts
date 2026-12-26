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

/** A step that gives round values, with about the given number of steps */
export const getStep = (span: number, steps = 200) => {
  const raw = span / steps
  if (!(raw > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(raw))
  const multiple = [1, 2, 5, 10].find((m) => m * power >= raw)!
  return multiple * power
}
