import type { AnyNumberArray, LUT, VoxelArray } from '@brainshow/data'

/**
 * Only the voxels at the border of what is shown, i.e. of the values that are
 * not below a minimum: the others are missing. As for atlases, the neighbors
 * are those that share a face.
 */
export function getBorder(
  values: VoxelArray,
  [nx, ny, nz]: readonly [number, number, number],
  min: number
) {
  const border = new Float32Array(values.length).fill(NaN)
  const isShown = (x: number, y: number, z: number) =>
    x >= 0 &&
    x < nx &&
    y >= 0 &&
    y < ny &&
    z >= 0 &&
    z < nz &&
    values[x + (y + z * ny) * nx]! >= min
  let i = 0
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++)
        if (
          values[i]! >= min &&
          !(
            isShown(x - 1, y, z) &&
            isShown(x + 1, y, z) &&
            isShown(x, y - 1, z) &&
            isShown(x, y + 1, z) &&
            isShown(x, y, z - 1) &&
            isShown(x, y, z + 1)
          )
        )
          border[i] = values[i]!
  return border
}

type LabelBorderOptions = {
  /** Of what is inside the borders, which are opaque */
  opacity: number
  /** Otherwise, they have the color of each label */
  isBlack: boolean
}

/**
 * The labels of a surface with their borders, i.e. the vertices next to another
 * label, or to the background: they become other labels, after the original ones.
 * The background has no border, while that of Niivue would be black.
 */
export function addLabelBorders(
  values: AnyNumberArray,
  indices: Uint32Array,
  { lut }: LUT,
  { opacity, isBlack }: LabelBorderOptions
): { values: Float32Array; labels: LUT } {
  const numLabels = lut.length / 4
  const isShown = (label: number) => lut[label * 4 + 3]! > 0
  // Hidden labels, and missing values, are like the background
  const shown = Float32Array.from(values, (v) => (isShown(v) ? v : -1))
  const result = shown.slice()
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.subarray(i, i + 3)
    const [a, b, c] = triangle
    if (shown[a!] === shown[b!] && shown[a!] === shown[c!]) continue
    for (const vertex of triangle)
      if (shown[vertex]! >= 0) result[vertex] = shown[vertex]! + numLabels
  }
  const colors = new Uint8ClampedArray(lut.length * 2)
  colors.set(lut)
  if (!isBlack) colors.set(lut, lut.length)
  for (let i = 3; i < lut.length; i += 4) {
    colors[i] = lut[i]! * opacity
    colors[lut.length + i] = 255
  }
  // One more, transparent, before the others
  const table = new Uint8ClampedArray(colors.length + 4)
  table.set(colors, 4)
  return { values: result, labels: { lut: table, min: -1 } }
}
