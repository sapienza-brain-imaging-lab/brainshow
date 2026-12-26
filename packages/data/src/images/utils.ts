import type { VoxelArray } from "#/core"
import type { ImageDataType } from "./types"

export function createImageDataArray(
  dims: number[],
  datatypeCode: ImageDataType,
): VoxelArray {
  const numElements = dims.reduce((n, d) => n * d, 1)
  switch (datatypeCode) {
    case 2:
      return new Uint8Array(numElements).fill(NaN)
    case 4:
      return new Int16Array(numElements).fill(NaN)
    case 8:
      return new Int32Array(numElements).fill(NaN)
    case 16:
      return new Float32Array(numElements).fill(NaN)
    case 64:
      return new Float64Array(numElements).fill(NaN)
    case 256:
      return new Int8Array(numElements).fill(NaN)
    case 512:
      return new Uint16Array(numElements).fill(NaN)
    case 768:
      return new Uint32Array(numElements).fill(NaN)
    default:
      throw new Error(`Datatype ${datatypeCode} not supported`)
  }
}
