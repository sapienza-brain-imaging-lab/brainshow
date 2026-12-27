import type {
  AnyNumberArray,
  BrainLocation,
  NumberArray,
  VoxelArray,
} from "#/core"
import { clusterizeVolume, getVoxelNeighbors } from "./clusters"
import type { ImageFileInfo } from "./file"
import type { MapContents, VolumeInfo } from "./types"
import { invertAffine, transform } from "./geometry"
import type { BrainImageController } from "./image"
import type { LUT } from "./lut"
import {
  type BrainMap,
  BrainMapController,
  type BrainMapData,
  getRange,
} from "./map"
import { createImageDataArray } from "./utils"

export type BrainVolumeMap = BrainMap<VolumeData>

export class VolumeMapController extends BrainMapController<VolumeData> {
  constructor(controller: BrainImageController, fileInfo: ImageFileInfo) {
    super(controller, fileInfo, new VolumeData(fileInfo))
  }

  protected async resetData(frame: number) {
    const { mapData, info } = this
    mapData.values = await info.volume!.loadData(frame, mapData.values)
    mapData.setRange(info)
  }

  protected performClusterization() {
    const { values, dimensions } = this.mapData
    return clusterizeVolume(values, dimensions, this.mapData.getNeighbors())
  }

  /** The voxels without any higher neighbor */
  protected computeLocalMaxima(img: AnyNumberArray) {
    const visitNeighbors = this.mapData.getNeighbors()
    const indices: number[] = []
    const values: number[] = []
    for (let i = 0; i < img.length; i++) {
      const value = img[i]!
      if (!Number.isFinite(value)) continue
      let isPeak = true
      visitNeighbors(i, (next) => {
        if (img[next]! > value) isPeak = false
      })
      if (!isPeak) continue
      indices.push(i)
      values.push(value)
    }
    return { indices, values }
  }
}

export class VolumeData implements BrainMapData {
  readonly type = "volume" as const
  readonly dimensions: NumberArray<3>
  readonly pixdims: NumberArray<3>
  /** From voxels to mm, by rows */
  readonly affine: NumberArray<16>
  private readonly inverse?: NumberArray<16>
  private readonly structures?: VolumeInfo["structures"]
  values: VoxelArray

  readonly colormapLabel: LUT | null
  readonly colormapNegative?: string
  readonly colormapInvert?: boolean
  global_min = 0
  global_max = 0
  cal_min = 0
  cal_max = 0
  readonly cal_minNeg: number
  readonly cal_maxNeg: number

  constructor(info: MapContents<"volume">) {
    const { dims, pixdims, affine, structures } = info.volume!
    this.structures = structures
    this.dimensions = dims
    this.pixdims = pixdims
    this.affine = affine
    this.inverse = invertAffine(affine)
    this.values = createImageDataArray(dims, info.dataType)
    this.colormapLabel = (info.colormapLabel as LUT | null | undefined) ?? null
    this.colormapNegative = info.colormapNegative
    this.colormapInvert = info.colormapInvert
    this.cal_minNeg = info.cal_minNeg ?? NaN
    this.cal_maxNeg = info.cal_maxNeg ?? NaN
  }

  /** The range given by the file or, if it has none, that of the values */
  setRange({ cal_min = NaN, cal_max = NaN, ...info }: ImageFileInfo) {
    const [min, max] = getRange(this.values)
    this.global_min = info.global_min ?? min
    this.global_max = info.global_max ?? max
    const isGiven =
      Number.isFinite(cal_min) && Number.isFinite(cal_max) && cal_min < cal_max
    this.cal_min = isGiven ? cal_min : min
    this.cal_max = isGiven ? cal_max : max
  }

  /** Those of the same structure, if the file tells them */
  getNeighbors() {
    return getVoxelNeighbors(this.dimensions, this.structures?.labels)
  }

  /** The name of the anatomical structure of a voxel, if the file tells it */
  getStructure(voxel: BrainLocation): string | undefined {
    const index = getVoxelIndex(this.dimensions, ...voxel)
    return this.structures?.names[(this.structures.labels[index] ?? 0) - 1]
  }

  /** From the index of a value */
  getVoxel(index: number): BrainLocation {
    const [nx, ny] = this.dimensions
    return [
      index % nx,
      Math.floor(index / nx) % ny,
      Math.floor(index / (nx * ny)),
    ]
  }

  vox2mm(voxel: BrainLocation): BrainLocation {
    return transform(this.affine, voxel)
  }

  /** The closest voxel, if inside the volume */
  mm2vox(mm: BrainLocation): BrainLocation | undefined {
    if (!this.inverse) return
    const voxel = transform(this.inverse, mm).map(Math.round) as BrainLocation
    return getVoxelIndex(this.dimensions, ...voxel) >= 0 ? voxel : undefined
  }

  /**
   * The average of the voxels around a point, weighted by their distance. Those
   * without a value are ignored, unless they are the closest one.
   */
  interpolate(mm: BrainLocation): number {
    const voxel = this.mm2vox(mm)
    const nearest = voxel ? this.getValue(...voxel) : NaN
    if (Number.isNaN(nearest)) return nearest
    const [x, y, z] = transform(this.inverse!, mm)
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)]
    let sum = 0
    let total = 0
    for (let corner = 0; corner < 8; corner++) {
      const [a, b, c] = [corner & 1, (corner >> 1) & 1, corner >> 2]
      const value = this.getValue(i + a, j + b, k + c)
      if (Number.isNaN(value)) continue
      const weight =
        (a ? x - i : 1 - x + i) *
        (b ? y - j : 1 - y + j) *
        (c ? z - k : 1 - z + k)
      sum += weight * value
      total += weight
    }
    return total > 0 ? sum / total : nearest
  }

  getValue(x: number, y: number, z: number): number {
    return this.values[getVoxelIndex(this.dimensions, x, y, z)] ?? NaN
  }
}

function getVoxelIndex(dims: number[], x: number, y: number, z: number) {
  return x >= 0 &&
    x < dims[0]! &&
    y >= 0 &&
    y < dims[1]! &&
    z >= 0 &&
    z < dims[2]!
    ? x + y * dims[0]! + z * dims[0]! * dims[1]!
    : -1
}

/** The affine matrices of two files can have a different precision */
export const isSameGrid = (
  { dims, affine }: Pick<VolumeInfo, "dims" | "affine">,
  data: VolumeData,
) =>
  dims.every((size, i) => size === data.dimensions[i]) &&
  affine.every((value, i) => Math.abs(value - data.affine[i]!) < 1e-3)
