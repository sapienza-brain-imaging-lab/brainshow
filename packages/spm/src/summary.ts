/**
 * How the signals of a region become one: as the first eigenvariate, i.e. what
 * most of them share, or as their mean
 */
export type SummaryMethod = 'eigenvariate' | 'mean'

/**
 * A single signal for all the voxels, or the vertices, of a region: those with
 * missing values are ignored. Nothing if no one is left.
 */
export function summarize(
  signals: ArrayLike<number>[],
  method: SummaryMethod = 'eigenvariate'
): number[] | undefined {
  const complete = signals.filter((signal) => {
    for (let i = 0; i < signal.length; i++)
      if (!Number.isFinite(signal[i]!)) return false
    return true
  })
  if (complete.length < 2) return complete[0] && Array.from(complete[0])
  return Array.from(
    method === 'mean' ? getMean(complete) : getEigenvariate(complete)
  )
}

function combine(
  signals: ArrayLike<number>[],
  getWeight: (index: number) => number
) {
  const sum = new Float64Array(signals[0]!.length)
  for (const [j, signal] of signals.entries()) {
    const weight = getWeight(j)
    for (let i = 0; i < sum.length; i++) sum[i]! += weight * signal[i]!
  }
  return sum
}

const getMean = (signals: ArrayLike<number>[]) =>
  combine(signals, () => 1 / signals.length)

function getProduct(a: ArrayLike<number>, b: ArrayLike<number>) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!
  return sum
}

/**
 * As in SPM, without subtracting the mean: the first left singular vector of the
 * signals, with their mean amplitude, and the sign of most of them. It is found
 * with the method of Lanczos, as regions can have thousands of vertices.
 */
function getEigenvariate(signals: ArrayLike<number>[]) {
  const length = signals[0]!.length
  const maxSteps = Math.min(length, signals.length)
  // Any vector that is not orthogonal to the result
  let next = combine(signals, (j) => 1 + ((j * 0.618) % 1))
  let norm = Math.sqrt(getProduct(next, next))
  if (norm === 0) return next
  const basis: Float64Array[] = []
  const diagonal: number[] = []
  const others: number[] = []
  for (;;) {
    const current = next.map((value) => value / norm)
    basis.push(current)
    const weights = signals.map((signal) => getProduct(signal, current))
    next = combine(signals, (j) => weights[j]!)
    diagonal.push(getProduct(next, current))
    // Twice, for the rounding errors
    for (const vector of [...basis, ...basis]) {
      const product = getProduct(next, vector)
      for (let i = 0; i < length; i++) next[i]! -= product * vector[i]!
    }
    norm = Math.sqrt(getProduct(next, next))
    const isLast = basis.length === maxSteps || norm <= 1e-12 * diagonal[0]!
    if (isLast || basis.length % 5 === 0) {
      const { value, vector } = getMainEigenvector(diagonal, others)
      if (isLast || norm * Math.abs(vector.at(-1)!) <= 1e-10 * value) {
        const result = combine(basis, (j) => vector[j]!)
        const sum = signals.reduce((sum, s) => sum + getProduct(s, result), 0)
        const scale = Math.sign(sum) * Math.sqrt(value / signals.length)
        return result.map((x) => x * scale)
      }
    }
    others.push(norm)
  }
}

/** Of a small tridiagonal matrix without negative eigenvalues, by squaring it */
function getMainEigenvector(diagonal: number[], others: number[]) {
  const size = diagonal.length
  const matrix = diagonal.map((value, i) =>
    diagonal.map((_, j) =>
      i === j ? value : Math.abs(i - j) === 1 ? others[Math.min(i, j)]! : 0
    )
  )
  let power = matrix
  for (let step = 0; step < 30; step++) {
    const largest = Math.max(...power.flat().map(Math.abs))
    const scaled = power.map((row) => row.map((value) => value / largest))
    power = scaled.map((row) => scaled.map((other) => getProduct(row, other)))
  }
  // All its rows are multiples of the eigenvector
  const row = power.reduce((a, b) =>
    getProduct(a, a) > getProduct(b, b) ? a : b
  )
  const norm = Math.sqrt(getProduct(row, row))
  const vector = row.map((value) => value / norm)
  let value = 0
  for (let i = 0; i < size; i++)
    value += vector[i]! * getProduct(matrix[i]!, vector)
  return { value, vector }
}
