import type { BrainshowClientImpl } from "#/client/client"
import {
  type BrainFileData,
  type Hemisphere,
  type LoadBrainFileOptions,
  Query,
  type VoxelArray,
} from "#/core"
import { BrainMeshData, type BrainPosition, getVertexPosition } from "#/meshes"
import { ImageFile, type ImageFileInfo } from "./file"
import { runLoadHooks } from "./hooks"
import {
  type LabelColorMap,
  type LabelTable,
  labelColorMap,
} from "./lut"
import type { BrainMapController } from "./map"
import type { MapElements, MapSource } from "./region"
import {
  createFile,
  type ExportedFile,
  filterFile,
  type PartValues,
} from "#/export"
import { type BrainSurfaceMap, SurfaceMapController } from "./surface"
import {
  changeRenderOptions,
  checkRenderOptions,
  getRenderState,
  type PartialRenderOptions,
  type RenderOptions,
  RenderOptionsError,
  type RenderState,
} from "./render"
import type { Threshold, Thresholder } from "./thresholds"
import type {
  BrainValue,
  ImageDataType,
  ImageFileContents,
  ImageGrid,
  ImageOptions,
} from "./types"
import { type BrainVolumeMap, isSameGrid, VolumeMapController } from "./volume"

interface ImageImmutableProps {
  readonly file: BrainFileData
  readonly dataType: ImageDataType
  readonly numFrames: number
}

interface ImageMutableProps extends RenderState {
  /** The options of the layer: all the other settings follow from them */
  readonly render: RenderOptions
  readonly frame: number
  readonly colormapLabel: LabelColorMap
}

interface ImageSetters {
  /** Loads the values of another frame, if it exists */
  setFrame(frame: number): void
  /**
   * How the image is shown, in a layer: atlases can only be regions, and
   * other images cannot use the options of atlases. The layer cannot change:
   * see `clone()`. A new threshold may reload the data.
   */
  setRenderOptions(
    options: RenderOptions | ((current: RenderOptions) => RenderOptions),
  ): void
  setThreshold(
    threshold: Threshold | ((oldThreshold: Threshold) => Threshold),
  ): void
  getValueAt(position: BrainPosition): BrainValue | undefined
  /**
   * The values of all the frames in some voxels, or vertices, of another image:
   * one series for each of those that this one has too, if they are the same.
   * Only for CIFTI files.
   */
  getSeries(elements: MapElements): VoxelArray[]
}

export type BrainImageData = ImageImmutableProps &
  ImageMutableProps &
  ImageSetters & {
    readonly image: BrainImage
    readonly volume: BrainVolumeMap | undefined
    readonly surface: Record<Hemisphere, BrainSurfaceMap | undefined>
  }

/**
 * What is shown of a file is kept with its contents, for each clone: images
 * that open the same file again, as when a page is shown twice, share it
 */
const controllers = new WeakMap<
  ImageFileInfo,
  Map<number, BrainImageController>
>()

/** The options of a file, the first time that it is opened */
export interface FirstOptions {
  requested?: PartialRenderOptions
  /** Those with which it is shown at first, since it has been loaded */
  render?: RenderOptions
}

/** If the kind of the image is not given, it is checked when it is loaded */
const isSameLayer = (a: PartialRenderOptions, b: PartialRenderOptions) =>
  a.layer === b.layer &&
  (a.atlas === undefined || b.atlas === undefined || a.atlas === b.atlas)

/** A file has only one image, except for its clones, and only one layer */
function checkFirstOptions(
  first: FirstOptions,
  render: PartialRenderOptions | undefined,
  name: string,
) {
  if (!render) return
  const known = [first.requested, first.render].filter((o) => o !== undefined)
  if (known.length === 0) first.requested = render
  else if (!known.some((options) => isSameLayer(options, render)))
    throw new RenderOptionsError(
      `${name} has already been opened in the ${known.at(-1)!.layer} layer: to also show it in the ${render.layer} one, clone it`,
    )
}

let numClones = 1

export class BrainImage extends Query<BrainImageData> {
  readonly file: BrainFileData
  /** The last one that this image has created */
  private ownController?: BrainImageController

  private _meshes: BrainMeshData[] = []

  static open(
    client: BrainshowClientImpl,
    {
      frame,
      render,
      colormapLabel,
      discrete,
      ...fileOptions
    }: LoadBrainFileOptions & ImageOptions,
  ) {
    const imageOptions = { frame, render, colormapLabel, discrete }
    const imageFile = ImageFile.open(client, fileOptions, imageOptions)
    const { file } = imageFile
    checkFirstOptions(client.getFirstOptions(file), render, file.name)
    return new BrainImage(client, imageFile, imageOptions, 1)
  }

  /** An image without a file: see BrainRegion */
  static create(
    client: BrainshowClientImpl,
    fileOptions: LoadBrainFileOptions,
    contents: ImageFileContents,
  ) {
    const imageFile = ImageFile.create(client, fileOptions, contents)
    return new BrainImage(client, imageFile, {}, 1)
  }

  private constructor(
    client: BrainshowClientImpl,
    private readonly imageFile: ImageFile,
    private readonly options: ImageOptions,
    private readonly imageClone: number,
    /** Those of the image that was cloned, if it had already been loaded */
    private readonly initial?: RenderOptions,
    /** What clones have changed, in order */
    private readonly changes: readonly PartialRenderOptions[] = [],
  ) {
    super(
      client,
      ["image", imageClone.toString()],
      async () =>
        (this.controller ?? (await this.createController())).update(),
      imageFile,
    )
    this.file = imageFile.file
  }

  private get controller() {
    const info = this.imageFile.getData()
    return info && controllers.get(info)?.get(this.imageClone)
  }

  private async createController() {
    const info = this.imageFile.getData()!
    const first = this.client.getFirstOptions(this.file)
    const found = await runLoadHooks(
      info,
      this.client.imageLoadHooks,
      first.requested,
    )
    first.render = found.render
    // In the meantime, it may have been created by another request
    if (this.controller) return this.controller
    // If the file is loaded again, this image is shown as it was
    const last = this.ownController
    const { frame } = last?.props ?? this.options
    const meshes = [last?.getMesh("L"), last?.getMesh("R")].filter((m) => !!m)
    const controller = new BrainImageController(
      this,
      found.thresholder,
      // Each clone has its own table of colors
      { ...info },
      last?.props.render ??
        this.changes.reduce(changeRenderOptions, this.initial ?? found.render),
      frame,
      [...meshes, ...this._meshes],
    )
    this._meshes = []
    this.ownController = controller
    if (!controllers.has(info)) controllers.set(info, new Map())
    controllers.get(info)!.set(this.imageClone, controller)
    return controller
  }

  /**
   * The same file, with its own options: at first, those of this image, except
   * for the given ones. It can be in another layer, with its default options.
   */
  clone(changes?: PartialRenderOptions, frame?: number) {
    const props = this.controller?.props
    const current = props?.render
    const given = changes ? [changes] : []
    return new BrainImage(
      this.client,
      this.imageFile,
      { ...this.options, frame: frame ?? props?.frame ?? this.options.frame },
      ++numClones,
      current ?? this.initial,
      current ? given : [...this.changes, ...given],
    )
  }

  /**
   * How the file is shown at first, which is known before loading it if it was
   * given when it was opened
   */
  get firstRender(): PartialRenderOptions | undefined {
    const { requested, render } = this.client.getFirstOptions(this.file)
    return requested ?? render
  }

  /** How this image is shown or, before loading it, what is known of it */
  get render(): PartialRenderOptions | undefined {
    const { render } = this.controller?.props ?? {}
    if (render) return render
    const given = [this.initial, ...this.changes].filter((o) => o !== undefined)
    return given.length > 0
      ? (Object.assign({}, ...given) as PartialRenderOptions)
      : undefined
  }

  /** The size of its maps, and where they are, after loading it */
  get grid(): ImageGrid | undefined {
    return this.imageFile.getData()
  }

  /** The values of this image, and of all its clones, are not the same any more */
  reloadValues() {
    const info = this.imageFile.getData()
    const all = info && controllers.get(info)?.values()
    for (const controller of all ?? []) controller.reload()
  }

  /** Without those that the thresholds hide, which are NaN */
  getShownValues(): PartValues {
    const { file, grid } = this
    const data = this.getData()
    if (!data || !grid) throw new Error(`${file.name} has not been loaded`)
    const { L, R } = data.surface
    if ((grid.surface.L && !L) || (grid.surface.R && !R))
      throw new Error(`The surfaces of ${file.name} have not been loaded`)
    return {
      volume: data.volume?.data.values,
      L: L?.data.values,
      R: R?.data.values,
    }
  }

  /**
   * The current frame, without the values that the thresholds hide. The format is
   * that of the original file, if it is NIfTI or CIFTI with a single frame;
   * otherwise, it is one of these.
   */
  export(): ExportedFile {
    const { file } = this
    const values = this.getShownValues()
    const grid = this.grid!
    if (!/(^|\.)nii$/.test(file.extension) || this.getData()!.numFrames > 1)
      return createFile(grid, values, file)
    const { signal } = new AbortController()
    const original = this.client.createLoaders(signal).loadFile(file.url)
    return filterFile(file, original, grid, values)
  }

  getValueAt(position: BrainPosition): BrainValue | undefined {
    return this.controller?.getValueAt(position)
  }

  getMesh(hemisphere: Hemisphere) {
    const { controller } = this
    if (controller) return controller.getMesh(hemisphere)
    for (const mesh of this._meshes) {
      if (mesh.hemisphere === hemisphere) return mesh
    }
    return
  }

  addMesh(...meshes: BrainMeshData[]) {
    const { controller } = this
    if (controller) controller.addMesh(...meshes)
    else this._meshes.push(...meshes)
  }
}

export class BrainImageController {
  private readonly immutableProps: ImageImmutableProps
  private mutableProps: ImageMutableProps
  private readonly setters: ImageSetters
  private readonly labels: LabelTable
  private readonly volume?: VolumeMapController
  private readonly surface: Record<
    Hemisphere,
    SurfaceMapController | undefined
  > = {
    L: undefined,
    R: undefined,
  }
  private readonly meshes: Record<Hemisphere, BrainMeshData | undefined> = {
    L: undefined,
    R: undefined,
  }

  constructor(
    readonly image: BrainImage,
    readonly thresholder: Thresholder,
    readonly imageFileInfo: ImageFileInfo,
    render: RenderOptions,
    frame: number | undefined,
    meshes: BrainMeshData[],
  ) {
    this.labels = labelColorMap(
      imageFileInfo,
      this.setColormapLabel.bind(this),
    )
    this.immutableProps = {
      file: image.file,
      dataType: imageFileInfo.dataType,
      numFrames: imageFileInfo.numFrames,
    }
    const state = getRenderState(render)
    this.labels.apply(state.labels)
    this.mutableProps = {
      ...state,
      render,
      frame: Math.min(frame ?? 0, imageFileInfo.numFrames - 1),
      colormapLabel: this.labels.colormap,
    }
    if (this.imageFileInfo.volume) {
      this.volume = new VolumeMapController(this, this.imageFileInfo)
    }
    this.addMeshTo(meshes, "L")
    this.addMeshTo(meshes, "R")
    this.setters = {
      setFrame: this.setFrame.bind(this),
      setRenderOptions: this.setRenderOptions.bind(this),
      setThreshold: this.setThreshold.bind(this),
      getValueAt: this.getValueAt.bind(this),
      getSeries: this.getSeries.bind(this),
    }
  }

  get props() {
    return this.mutableProps
  }

  async update(): Promise<BrainImageData> {
    // One step at a time for all the maps: a threshold can depend on all their
    // values, and on all the clusters above the height threshold
    const { maps } = this
    const { frame } = this.mutableProps
    await Promise.all(maps.map((map) => map.load(frame)))
    // In the meantime, a mesh has been added, or the frame or the values have
    // changed
    if (
      maps.length !== this.maps.length ||
      frame !== this.mutableProps.frame ||
      maps.some((map) => !map.isReady)
    )
      return this.update()
    this.shareRange()
    const { threshold } = this.mutableProps
    for (const map of maps) map.applyHeightThreshold(threshold)
    for (const map of maps) map.applyExtentThreshold(threshold)
    return this.getImageData()
  }

  /** The same color is the same value in both hemispheres */
  private shareRange() {
    const { L, R } = this.surface
    if (!L || !R) return
    const maps = [L.mapData, R.mapData]
    const min = Math.min(...maps.map(({ cal_min }) => cal_min))
    const max = Math.max(...maps.map(({ cal_max }) => cal_max))
    for (const map of maps) {
      map.global_min = map.cal_min = min
      map.global_max = map.cal_max = max
    }
  }

  private getImageData(): BrainImageData {
    return {
      image: this.image,
      ...this.immutableProps,
      ...this.mutableProps,
      ...this.setters,
      volume: this.volume?.refresh(),
      surface: {
        L: this.surface.L?.refresh(),
        R: this.surface.R?.refresh(),
      },
    }
  }

  reload() {
    for (const map of this.maps) map.invalidateHeightThreshold()
    this.image.refetch("all")
  }

  triggerRender() {
    this.image.setData(this.getImageData())
  }

  setFrame(value: number) {
    if (
      value < 0 ||
      value >= this.immutableProps.numFrames ||
      value === this.mutableProps.frame
    )
      return
    for (const map of this.maps) map.invalidateHeightThreshold()
    this.setMutableProp("frame", value)
    this.image.refetch()
  }

  setRenderOptions(
    options: RenderOptions | ((current: RenderOptions) => RenderOptions),
  ) {
    const render =
      typeof options === "function"
        ? options(this.mutableProps.render)
        : options
    const { layer } = this.mutableProps.render
    if (render.layer !== layer)
      throw new RenderOptionsError(
        `The layer of ${this.image.file.name} is ${layer}: to show it in the ${render.layer} one, clone it`,
      )
    checkRenderOptions(render, this.mutableProps.render.atlas)
    const { threshold, ...state } = getRenderState(render)
    this.labels.apply(state.labels)
    this.mutableProps = {
      ...this.mutableProps,
      ...state,
      render,
      colormapLabel: this.labels.colormap,
    }
    this.triggerRender()
    this.setThreshold(threshold)
  }

  setColormapLabel(value: LabelColorMap) {
    this.setMutableProp("colormapLabel", value)
    this.triggerRender()
  }

  setThreshold(
    threshold: Threshold | ((oldThreshold: Threshold) => Threshold),
  ) {
    const value =
      typeof threshold === "function"
        ? threshold({ ...this.mutableProps.threshold })
        : threshold
    const { render } = this.mutableProps
    if ("threshold" in render)
      this.setMutableProp("render", { ...render, threshold: value })
    if (
      this.thresholder.heightThresholdChanged(this.mutableProps.threshold, value)
    ) {
      for (const map of this.maps) map.invalidateHeightThreshold()
      this.setMutableProp("threshold", { ...value })
      this.image.refetch()
    } else if (
      this.thresholder.extentThresholdChanged(this.mutableProps.threshold, value)
    ) {
      for (const map of this.maps) map.invalidateExtentThreshold()
      this.setMutableProp("threshold", { ...value })
      this.image.refetch()
    }
  }

  private setMutableProp<K extends keyof ImageMutableProps>(
    key: K,
    value: ImageMutableProps[K],
  ) {
    this.mutableProps = {
      ...this.mutableProps,
      [key]: value,
    }
  }

  /**
   * On the surfaces, at the given vertex or at the one closest to the point; in
   * the volume, at the point. Nothing if the position has other coordinates. In
   * files with both, a point in a structure of the volume is not of the surface,
   * even if there is a vertex nearby.
   */
  getValueAt(position: BrainPosition): BrainValue | undefined {
    const { colormapLabel } = this.mutableProps
    const found = this.findVertex(position)
    if (found && !this.isInStructure(position, found)) {
      const { map, vertex } = found
      const mesh = map.mesh!
      const value = map.getValue(vertex)
      return {
        type: "surface",
        map: map.data,
        mesh,
        vertex,
        pos: getVertexPosition(mesh, vertex).points[mesh.space]!,
        value,
        label: colormapLabel.getLabel(value),
      }
    }

    const point = position.points[this.image.file.space]
    const voxel = point && this.volume?.mapData.mm2vox(point)
    if (!voxel) return
    const value = this.volume!.getValue(...voxel)
    return {
      type: "volume",
      map: this.volume!.data,
      voxel,
      pos: point,
      value,
      label: colormapLabel.getLabel(value),
    }
  }

  getSeries(elements: MapElements): VoxelArray[] {
    const info = this.getInfoLike(elements)
    return elements.indices.flatMap((index) => info?.getSeries?.(index) ?? [])
  }

  /** The volume or the surface with the same voxels, or vertices, if any */
  private getInfoLike(source: MapSource) {
    const { space, topology } = this.image.file
    const { volume, surface } = this.imageFileInfo
    const { file } = source.map.image
    if (source.type === "volume")
      return volume &&
        file.space === space &&
        isSameGrid(volume, source.map.data)
        ? volume
        : undefined
    const info = surface[source.mesh.hemisphere]
    return file.topology === topology &&
      info?.numVertices === source.map.data.dimensions[0]
      ? info
      : undefined
  }

  /** Unless the point is where the vertex is, as after choosing that vertex */
  private isInStructure(
    { points }: BrainPosition,
    { map, vertex }: { map: SurfaceMapController; vertex: number },
  ) {
    const { space } = this.image.file
    const point = points[space]
    const voxel = point && this.volume?.mapData.mm2vox(point)
    if (!voxel || !this.volume!.mapData.getStructure(voxel)) return false
    const mesh = map.mesh!
    const location = getVertexPosition(mesh, vertex).points[mesh.space]!
    return (
      mesh.space === space &&
      Math.hypot(...location.map((value, i) => value - point[i]!)) > 1e-3
    )
  }

  private findVertex({ points, vertices }: BrainPosition) {
    const known = vertices[this.image.file.topology]
    if (known) {
      const map = this.surface[known.hemisphere]
      return map && { map, vertex: known.vertex }
    }
    for (const map of [this.surface.L, this.surface.R]) {
      const point = map?.mesh && points[map.mesh.space]
      const nearest =
        point && BrainMeshData.nearestVertex([map!.mesh!], point)
      if (nearest) return { map: map!, vertex: nearest.vertex }
    }
    return
  }

  private get maps(): BrainMapController<any>[] {
    return [this.volume, this.surface.L, this.surface.R].filter((m) => !!m)
  }

  getMesh(hemisphere: Hemisphere) {
    return this.meshes[hemisphere]
  }

  addMesh(...meshes: BrainMeshData[]) {
    const lh = this.addMeshTo(meshes, "L")
    const rh = this.addMeshTo(meshes, "R")
    if (!lh && !rh) return
    // The thresholds of a hemisphere can depend on the other one
    this.surface.L?.invalidateHeightThreshold()
    this.surface.R?.invalidateHeightThreshold()
    this.image.refetch()
  }

  private addMeshTo(meshes: BrainMeshData[], hemisphere: Hemisphere) {
    if (this.meshes[hemisphere]) return false
    const surfaceInfo = this.imageFileInfo.surface[hemisphere]
    if (!surfaceInfo) return false
    for (const mesh of meshes) {
      if (
        mesh.hemisphere === hemisphere &&
        mesh.topology === this.image.file.topology &&
        mesh.numVertices === surfaceInfo.numVertices
      ) {
        this.meshes[hemisphere] = mesh.fiducial ?? mesh
        this.surface[hemisphere] = new SurfaceMapController(
          this,
          this.imageFileInfo,
          this.meshes[hemisphere],
        )
        return true
      }
    }
    return false
  }
}
