import type { BrainLocation, Hemisphere, NumberArray, VoxelArray } from '#/core'
import type { BrainMeshData } from '#/meshes'
import type { ColorMap, LUT } from './lut'
import type { PartialRenderOptions } from './render'
import type { BrainSurfaceMap } from './surface'
import type { BrainVolumeMap } from './volume'

export interface ImageOptions {
  /**
   * How the image is shown at first: its layer, with any of its options. The
   * plugin and the load hooks can change them. If it is missing, atlases are
   * regions and maps are backgrounds.
   */
  readonly render?: PartialRenderOptions
  readonly frame?: number
  readonly colormapLabel?: ColorMap | LUT | null
  /** Values are labels: if their names are not known, colors are generated */
  readonly discrete?: boolean
}

export enum ImageDataType {
  UINT8 = 2,
  INT16 = 4,
  INT32 = 8,
  FLOAT32 = 16,
  FLOAT64 = 64,
  INT8 = 256,
  UINT16 = 512,
  UINT32 = 768
}

export interface VolumeInfo {
  readonly dims: NumberArray<3>
  readonly pixdims: NumberArray<3>
  readonly affine: NumberArray<16>
  /**
   * The anatomical structure of each voxel, if the file tells it: clusters and
   * basins never cross the border between two structures
   */
  readonly structures?: {
    /** From 1, in the order of the names; 0 if there is none */
    readonly labels: Uint8Array
    readonly names: readonly string[]
  }
  loadData(frame: number, output?: VoxelArray): Promise<VoxelArray>
  /**
   * The values of an element in all the frames, if the file has it; missing if the
   * format makes it slow
   */
  getSeries?(index: number): VoxelArray | undefined
}

export interface SurfaceInfo {
  readonly numVertices: number
  loadData(frame: number, output?: VoxelArray): Promise<VoxelArray>
  /** As in volumes */
  getSeries?(index: number): VoxelArray | undefined
}

/** Some of the voxels, or of the vertices of a surface */
export interface BrainModel {
  /** As in CIFTI files, e.g. `CIFTI_STRUCTURE_THALAMUS_LEFT` */
  readonly structure: string
  /** Missing for the surfaces that are not shown, e.g. that of the cerebellum */
  readonly part?: Hemisphere | 'volume'
  readonly indices: readonly number[]
  /** Missing for voxels */
  readonly numVertices?: number
}

export interface ImageFileContents {
  dataType: ImageDataType
  numFrames: number
  volume?: VolumeInfo
  surface: {
    [P in Hemisphere]?: SurfaceInfo
  }
  /** What has a value, in the order of the file, if it is not everything */
  models?: readonly BrainModel[]

  colormapNegative?: string
  colormapInvert?: boolean
  colormapLabel?: ColorMap | LUT | null
  /**
   * How the image is shown, instead of the options that the plugin has
   * received. They are checked, and completed with the default ones.
   */
  render?: PartialRenderOptions
  global_min?: number
  global_max?: number
  cal_min?: number
  cal_max?: number
  cal_minNeg?: number
  cal_maxNeg?: number
}

/** What is needed to create a map of a kind */
export type MapContents<K extends 'volume' | 'surface'> = Pick<
  ImageFileContents,
  | K
  | 'dataType'
  | 'colormapLabel'
  | 'colormapNegative'
  | 'colormapInvert'
  | 'cal_minNeg'
  | 'cal_maxNeg'
>

/** The size of the maps of an image, and where they are */
export interface ImageGrid {
  readonly volume?: Omit<VolumeInfo, 'loadData' | 'getSeries'>
  readonly surface: {
    readonly [P in Hemisphere]?: Omit<SurfaceInfo, 'loadData' | 'getSeries'>
  }
  readonly models?: readonly BrainModel[]
}

export type BrainValue = (
  | {
      type: 'volume'
      map: BrainVolumeMap
      voxel: BrainLocation
    }
  | {
      type: 'surface'
      mesh: BrainMeshData
      map: BrainSurfaceMap
      vertex: number
    }
) & {
  pos: BrainLocation
  value: number
  label?: string
}
