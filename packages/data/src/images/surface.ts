import type { AnyNumberArray, Hemisphere, VoxelArray } from "#/core"
import type { BrainMeshData } from "#/meshes"
import type { ImageFileInfo } from "./file"
import type { MapContents } from "./types"
import type { BrainImageController } from "./image"
import type { LUT } from "./lut"
import {
  type BrainMap,
  BrainMapController,
  type BrainMapData,
  getRange,
} from "./map"
import { ImageDataType } from "./types"
import { createImageDataArray } from "./utils"

export type BrainSurfaceMap = BrainMap<SurfaceData>

export class SurfaceMapController extends BrainMapController<SurfaceData> {
  readonly type = "surface"
  private _mesh?: BrainMeshData

  constructor(
    controller: BrainImageController,
    imageFileInfo: ImageFileInfo,
    mesh: BrainMeshData,
  ) {
    super(
      controller,
      imageFileInfo,
      new SurfaceData(imageFileInfo, mesh.hemisphere),
      mesh.hemisphere,
    )
    this._mesh = mesh
  }

  get mesh() {
    return this._mesh
  }

  protected async resetData(frame: number) {
    const { mapData } = this
    await this.info.surface[this.hemisphere!]!.loadData(
      frame,
      mapData.values as VoxelArray,
    )
    // Vertices without data are NaN
    const [min, max] = getRange(mapData.values)
    mapData.global_min = mapData.cal_min = mapData.colormapLabel?.min ?? min
    mapData.global_max = mapData.cal_max = mapData.colormapLabel?.max ?? max
  }

  protected performClusterization() {
    return this._mesh!.clusterize(this.mapData.values)
  }

  protected computeLocalMaxima(values: AnyNumberArray) {
    return this._mesh!.localMaxima(values)
  }
}

export class SurfaceData implements BrainMapData {
  readonly type = "surface" as const
  readonly dimensions: readonly [number]
  readonly values: AnyNumberArray

  readonly colormapLabel: LUT | null
  readonly colormapNegative?: string
  readonly colormapInvert?: boolean
  global_min = 0
  global_max = 0
  cal_min = 0
  cal_max = 0
  readonly cal_minNeg = NaN
  readonly cal_maxNeg = NaN

  constructor(info: MapContents<"surface">, hemisphere: Hemisphere) {
    this.dimensions = [info.surface[hemisphere]!.numVertices]
    this.values = createImageDataArray(
      [...this.dimensions],
      ImageDataType.FLOAT32,
    )
    this.colormapLabel = (info.colormapLabel as LUT | null | undefined) ?? null
    this.colormapNegative = info.colormapNegative
    this.colormapInvert = info.colormapInvert
  }

  getValue(x: number): number {
    return this.values[x] ?? NaN
  }
}
