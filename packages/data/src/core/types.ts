export type NumberArray<
  N extends number,
  R extends number[] = []
> = R['length'] extends N ? R : NumberArray<N, [number, ...R]>
export type VoxelArray =
  | Uint8Array
  | Int16Array
  | Int32Array
  | Float32Array
  | Float64Array
  | Int8Array
  | Uint16Array
  | Uint32Array
export type AnyNumberArray = VoxelArray | number[]

export type Hemisphere = 'L' | 'R'

/** In mm, or in voxels */
export type BrainLocation = NumberArray<3>

export type TableColumns = Record<string, 'number' | 'string'>
export type TableRecord<T extends TableColumns> = {
  [key in keyof T]: T[key] extends 'number' ? number : string
}
