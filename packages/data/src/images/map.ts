import type { AnyNumberArray, Hemisphere } from "#/core"
import type { ImageFileInfo } from "./file"
import type { BrainImage, BrainImageController } from "./image"
import type { LUT } from "./lut"
import type { RenderState } from "./render"
import type { MapThresholder, Threshold } from "./thresholds"

export interface BrainMap<T extends BrainMapData = BrainMapData> {
  readonly type: "volume" | "surface"
  readonly image: BrainImage
  readonly data: T
  /** The one of the values */
  readonly frame: number
  /** How it is shown now */
  readonly render: RenderState
  readonly heightThreshold: number
  readonly extentThreshold: number
  /** Also those that the thresholds hide, which are NaN in the data */
  readonly allValues: AnyNumberArray
  /** All clusters above the height threshold, whatever their extent */
  readonly unfilteredClusterization?: Clusterization
  /** Only the clusters that also survive the extent threshold */
  readonly clusterization?: Clusterization
  /** Peaks of all clusters above the height threshold */
  readonly unfilteredLocalMaxima?: LocalMaxima
  /** Only the peaks of the clusters that survive the extent threshold */
  readonly localMaxima?: LocalMaxima
}

export type Clusterization = {
  readonly labels: Uint32Array
  readonly count: number
  readonly size: number[]
}

export type LocalMaxima = {
  readonly indices: number[]
  readonly values: number[]
}

/** The values of an image, and what its file says about how to show them */
export interface BrainMapData {
  readonly type: "volume" | "surface"
  readonly dimensions: readonly number[]
  readonly values: AnyNumberArray

  readonly colormapLabel?: LUT | null
  readonly colormapNegative?: string
  readonly colormapInvert?: boolean
  readonly global_min: number
  readonly global_max: number
  /** The range of colors, unless the options have another one */
  readonly cal_min: number
  readonly cal_max: number
  readonly cal_minNeg: number
  readonly cal_maxNeg: number

  getValue(x: number, y?: number, z?: number): number
}

/** The range of the finite values */
export function getRange(values: ArrayLike<number>): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < values.length; i++) {
    const value = values[i]!
    if (!Number.isFinite(value)) continue
    if (value < min) min = value
    if (value > max) max = value
  }
  return min > max ? [0, 0] : [min, max]
}

export abstract class BrainMapController<
  T extends BrainMapData = BrainMapData,
> {
  readonly type: "volume" | "surface"
  private readonly _thresholder: MapThresholder
  private _currentData: BrainMap<T>
  /** New values have been loaded, and no threshold has been applied to them */
  private _loaded = false
  /** Changes when the values that are being loaded cannot be used any more */
  private _version = 0
  private _extentThresholdUpdated = false
  private _heightThreshold = -Infinity
  private _extentThreshold = 0
  /** Only if the height threshold hides something */
  private _allValues?: AnyNumberArray
  private _heightThresholdedMap?: AnyNumberArray
  private _unfilteredClusterization?: Clusterization
  private _clusterization?: Clusterization
  private _unfilteredLocalMaxima?: LocalMaxima
  private _localMaxima?: LocalMaxima

  constructor(
    readonly imageController: BrainImageController,
    protected readonly info: ImageFileInfo,
    readonly mapData: T,
    readonly hemisphere?: Hemisphere,
  ) {
    this.type = hemisphere ? "surface" : "volume"
    this._currentData = new BrainMapImpl(this)
    this._thresholder = imageController.thresholder.mapThresholder(
      this._currentData,
    )
  }

  get data() {
    return this._currentData
  }

  /** Loads the values again, if the current ones cannot be used */
  async load(frame: number) {
    if (this._heightThresholdedMap) return
    const version = this._version
    await this.resetData(frame)
    if (version === this._version) this._loaded = true
  }

  /** Otherwise, in the meantime its values have changed: they must be loaded */
  get isReady() {
    return this._loaded || !!this._heightThresholdedMap
  }

  refresh() {
    this._currentData = new BrainMapImpl(this)
    this._thresholder.extendMap?.(this._currentData)
    return this._currentData
  }

  getValue(x: number, y: number = 0, z: number = 0): number {
    return x >= 0 && y >= 0 && z >= 0 ? this.mapData.getValue(x, y, z) : NaN
  }

  get heightThreshold() {
    return this._heightThreshold
  }

  get extentThreshold() {
    return this._extentThreshold
  }

  get allValues() {
    return this._allValues ?? this._heightThresholdedMap ?? this.mapData.values
  }

  get unfilteredClusterization() {
    // Not the other one, whose extent threshold may still have to be computed
    this._unfilteredClusterization ??= this.performClusterization()
    return this._unfilteredClusterization
  }

  get clusterization() {
    if (this._clusterization) return this._clusterization
    this.applyClusterization()
    return this._clusterization
  }

  get unfilteredLocalMaxima() {
    if (this._heightThresholdedMap)
      this._unfilteredLocalMaxima ??= this.computeLocalMaxima(
        this._heightThresholdedMap,
      )
    return this._unfilteredLocalMaxima
  }

  get localMaxima() {
    this._localMaxima ??= this.filterLocalMaxima()
    return this._localMaxima
  }

  invalidateHeightThreshold() {
    this._version++
    this._loaded = false
    this.clearHeightThreshold()
  }

  private clearHeightThreshold() {
    this._heightThresholdedMap = undefined
    this._unfilteredClusterization = undefined
    this._unfilteredLocalMaxima = undefined
    this.invalidateExtentThreshold()
  }

  invalidateExtentThreshold() {
    this._extentThresholdUpdated = false
    this._clusterization = undefined
    this._localMaxima = undefined
  }

  /** Only after loading all the maps of the image */
  applyHeightThreshold(threshold: Threshold) {
    if (!this._loaded) return
    this._loaded = false
    this.clearHeightThreshold()
    const u = this._thresholder.computeHeightThreshold(this.mapData, threshold)
    this._allValues = u > -Infinity ? this.mapData.values.slice() : undefined
    if (u > -Infinity) this.allowHiddenValues()
    const dataMatrix = this.mapData.values
    if (u > -Infinity) {
      for (let i = 0; i < dataMatrix.length; i++)
        if (dataMatrix[i]! < u) dataMatrix[i] = NaN
    }
    this._heightThreshold = u
    this._heightThresholdedMap = dataMatrix.slice()
  }

  /** Hidden values are NaN, which an array of integers would turn into zero */
  private allowHiddenValues() {
    const { values } = this.mapData
    if (
      Array.isArray(values) ||
      values instanceof Float32Array ||
      values instanceof Float64Array
    )
      return
    const mapData = this.mapData as { values: AnyNumberArray }
    mapData.values =
      // Integers of 32 bits would be rounded
      values.BYTES_PER_ELEMENT > 2
        ? Float64Array.from(values)
        : Float32Array.from(values)
  }

  /** Only after applying the height threshold to all the maps of the image */
  applyExtentThreshold(threshold: Threshold) {
    if (this._extentThresholdUpdated) return
    const k = this._thresholder.computeExtentThreshold(this.mapData, threshold)
    this._extentThreshold = k
    // They may have been asked for in the meantime, with the previous threshold
    this._clusterization = undefined
    this._localMaxima = undefined
    this._extentThresholdUpdated = true
    if (k > 0) this.allowHiddenValues()
    const dataMatrix = this.mapData.values
    for (let i = 0; i < dataMatrix.length; i++)
      dataMatrix[i] = this._heightThresholdedMap![i]!
    if (k > 0) {
      this.applyClusterization()
      const { labels } = this._clusterization!
      for (let i = 0; i < dataMatrix.length; i++)
        if (labels[i] === 0) dataMatrix[i] = NaN
    }
  }

  private filterLocalMaxima(): LocalMaxima | undefined {
    const maxima = this.unfilteredLocalMaxima
    if (!maxima || this._extentThreshold === 0) return maxima
    const { labels } = this.clusterization!
    const survives = (_: number, i: number) => labels[maxima.indices[i]!]! > 0
    return {
      indices: maxima.indices.filter(survives),
      values: maxima.values.filter(survives),
    }
  }

  private applyClusterization() {
    this._unfilteredClusterization ??= this.performClusterization()
    if (!this._clusterization) {
      if (this._extentThreshold === 0) {
        this._clusterization = {
          labels: this._unfilteredClusterization!.labels.slice(),
          count: this._unfilteredClusterization!.count,
          size: this._unfilteredClusterization!.size.slice(),
        }
      } else {
        this.filterClusterization(this._extentThreshold)
      }
    }
  }

  private filterClusterization(k: number) {
    const { labels, count, size } = this._unfilteredClusterization!
    const filter = size.map((s) => s >= k)
    const indices = new Array<number>(count + 1).fill(0)
    let lastCluster = 0
    for (let i = 0; i < count; ++i) {
      if (filter[i]) indices[i + 1] = ++lastCluster
    }

    const filteredLabels = labels.slice()
    for (let i = 0; i < filteredLabels.length; i++)
      filteredLabels[i] = indices[labels[i]!]!

    const filteredCount = filter.reduce((c, f) => (f ? c + 1 : c), 0)
    const filteredSize = size.filter((_, i) => filter[i])

    this._clusterization = {
      labels: filteredLabels,
      count: filteredCount,
      size: filteredSize,
    }
  }

  protected abstract resetData(frame: number): Promise<void>
  protected abstract performClusterization(): Clusterization
  protected abstract computeLocalMaxima(values: AnyNumberArray): LocalMaxima
}

class BrainMapImpl<T extends BrainMapData> implements BrainMap<T> {
  constructor(private readonly controller: BrainMapController<T>) {}

  get image() {
    return this.controller.imageController.image
  }

  get render() {
    return this.controller.imageController.props
  }

  get frame() {
    return this.controller.imageController.props.frame
  }

  get type() {
    return this.controller.type
  }

  get data() {
    return this.controller.mapData
  }

  get heightThreshold() {
    return this.controller.heightThreshold
  }

  get extentThreshold() {
    return this.controller.extentThreshold
  }

  get allValues() {
    return this.controller.allValues
  }

  get unfilteredClusterization() {
    return this.controller.unfilteredClusterization
  }

  get clusterization() {
    return this.controller.clusterization
  }

  get unfilteredLocalMaxima() {
    return this.controller.unfilteredLocalMaxima
  }

  get localMaxima() {
    return this.controller.localMaxima
  }
}
