/** By rows, without pivoting: the matrix is that of a model, which is positive definite */
function invert(matrix: number[][]): number[][] | undefined {
  const size = matrix.length
  const rows = matrix.map((row, i) => [
    ...row,
    ...row.map((_, j) => (i === j ? 1 : 0))
  ])
  for (let i = 0; i < size; i++) {
    const pivot = rows[i]![i]!
    // Some columns of the design are the sum of others
    if (!(pivot > 1e-10 * matrix[i]![i]!)) return
    rows[i] = rows[i]!.map((value) => value / pivot)
    for (let j = 0; j < size; j++) {
      const factor = rows[j]![i]!
      if (j !== i)
        rows[j] = rows[j]!.map((value, k) => value - factor * rows[i]![k]!)
    }
  }
  return rows.map((row) => row.slice(size))
}

const sumProducts = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + value * b[i]!, 0)

/**
 * The parameters of a linear model, and their standard errors: nothing if they
 * cannot be estimated. The data and the design, by rows, are used as they are.
 */
export function estimate(
  data: number[],
  design: number[][],
  degreesOfFreedom = design.length - (design[0]?.length ?? 0)
) {
  if (data.length !== design.length || !(degreesOfFreedom > 0)) return
  const columns = design[0]!.map((_, i) => design.map((row) => row[i]!))
  const inverse = invert(
    columns.map((a) => columns.map((b) => sumProducts(a, b)))
  )
  if (!inverse) return
  const products = columns.map((column) => sumProducts(column, data))
  const means = inverse.map((row) => sumProducts(row, products))
  const variance =
    data.reduce(
      (sum, value, i) => sum + (value - sumProducts(design[i]!, means)) ** 2,
      0
    ) / degreesOfFreedom
  return means.map((mean, i) => ({
    mean,
    error: Math.sqrt(inverse[i]![i]! * variance)
  }))
}
