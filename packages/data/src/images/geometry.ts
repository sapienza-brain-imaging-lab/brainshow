import type { BrainLocation, NumberArray } from '#/core'

/** Applies the first three rows of a matrix, given by rows */
export function transform(
  matrix: ArrayLike<number>,
  [x, y, z]: BrainLocation
): BrainLocation {
  const row = (i: number) =>
    matrix[i]! * x + matrix[i + 1]! * y + matrix[i + 2]! * z + matrix[i + 3]!
  return [row(0), row(4), row(8)]
}

/** The inverse of an affine matrix, by rows; nothing if it has none */
export function invertAffine(
  matrix: NumberArray<16>
): NumberArray<16> | undefined {
  const [a, b, c, tx, d, e, f, ty, g, h, i, tz] = matrix
  const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g]
  const determinant = a * A + b * B + c * C
  if (!determinant || !Number.isFinite(determinant)) return
  const rows = [
    [A, c * h - b * i, b * f - c * e],
    [B, a * i - c * g, c * d - a * f],
    [C, b * g - a * h, a * e - b * d]
  ].map((row) => row.map((value) => value / determinant))
  const inverse = rows.flatMap(([x, y, z]) => [
    x!,
    y!,
    z!,
    -(x! * tx + y! * ty + z! * tz)
  ])
  return [...inverse, 0, 0, 0, 1] as NumberArray<16>
}
