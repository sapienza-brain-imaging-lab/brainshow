import {
  type BrainImage,
  type BrainLocation,
  type BrainMeshData,
  type BrainPosition,
  completePosition,
  getPointPosition,
  getSurfaceMap,
  getVertexPosition,
  getVolumeMaps
} from '@brainshow/data'
import { SHOW_RENDER, SLICE_TYPE } from '@niivue/niivue'
import { arrayEqual } from './arrayEqual'
import { CameraController } from './CameraController'
import { GestureController } from './GestureController'
import { LayeredNiivue } from './LayeredNiivue'
import { LocationController } from './LocationController'
import { MeshController, type MeshInstance } from './MeshController'
import { Picker } from './Picker'
import { SliceController } from './SliceController'
import {
  type BrainshowPanelController,
  type BrainshowRenderProps,
  BrainViewLayout,
  BrainViewMode,
  type BrainViewProps
} from './types'
import { VolumeController } from './VolumeController'
import type { VolumeLayer } from './VolumeLayer'

export type Niivue = Omit<
  LayeredNiivue,
  'volumes' | 'back' | 'overlays' | 'meshes' | 'onLocationChange'
> & {
  volumes: VolumeLayer[]
  back: VolumeLayer | undefined
  overlays: VolumeLayer[]
  meshes: MeshInstance[]
  onLocationChange(location: { mm?: BrainLocation }): void
  controller: PanelController
}

let canvasId = 0

export class PanelController implements BrainshowPanelController {
  readonly id = `Brainshow controller ${++canvasId}`
  private readonly niivue: Niivue
  readonly location: LocationController
  readonly hover: BrainshowPanelController['hover'] = {}
  readonly rest: BrainshowPanelController['rest'] = {}
  readonly selection: BrainshowPanelController['selection'] = {}
  readonly picker: Picker
  readonly volumes: VolumeController
  readonly meshes: MeshController
  readonly camera: CameraController
  readonly slices: SliceController
  private readonly gestures: GestureController

  private view: BrainViewMode = BrainViewMode.Orthogonal
  private layout: BrainViewLayout = BrainViewLayout.ROW
  private meshThicknessOn2D: number = 0
  private fiducials: BrainMeshData[] = []
  private mustRefresh = true
  private isClosed = false

  constructor() {
    this.niivue = new LayeredNiivue({
      loadingText: 'Loading...',
      isSliceMM: true,
      sliceType: 3,
      multiplanarLayout: 3,
      backColor: [0, 0, 0],
      isAlphaClipDark: false,
      // See GestureController
      interactive: false
    }) as unknown as Niivue
    this.niivue.controller = this
    this.location = new LocationController(this, this.niivue)
    this.picker = new Picker(this.niivue)
    this.volumes = new VolumeController(this.niivue)
    this.meshes = new MeshController(this.niivue)
    this.camera = new CameraController(this.niivue)
    this.slices = new SliceController(this.niivue, this.picker)
    this.gestures = new GestureController(this.niivue, this)
  }

  get attached() {
    return !!this.niivue.canvas
  }

  async attach(canvas: HTMLCanvasElement) {
    if (!this.attached) {
      await this.niivue.attachToCanvas(canvas)
      if (this.isClosed) return
      this.picker.initialize()
      this.meshes.initialize()
      this.gestures.initialize()
    }
  }

  cleanup() {
    this.isClosed = true
    this.camera.stop()
    this.gestures.cleanup()
    if (!this.attached) return
    this.niivue.cleanup()
    // Browsers only allow a few of them, and are slow in freeing their memory
    this.niivue.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  render({
    view,
    layout,
    meshThicknessOn2D,
    meshColor,
    vividMeshes,
    location,
    setLocation,
    setHoverLocation,
    onSelect,
    images = [],
    volumes = [],
    meshes = [],
    fiducials = []
  }: BrainshowRenderProps) {
    this.location.callback = setLocation
    this.hover.callback = setHoverLocation
    this.selection.callback = onSelect
    const known = fiducials
      .map((mesh) => mesh.getData())
      .filter((mesh) => mesh !== undefined)
    const hasNewFiducials = !arrayEqual(known, this.fiducials)
    this.fiducials = known
    this.meshes.setAppearance({ meshColor, vividMeshes })
    const hasNewData = [
      hasNewFiducials,
      this.volumes.set(volumes, known),
      this.meshes.set('L', meshes, images, known),
      this.meshes.set('R', meshes, images, known)
    ].some(Boolean)
    const shown = this.meshes.data
    this.niivue.isFlat =
      !this.hasVolumes && shown.length > 0 && shown.every((mesh) => mesh.isFlat)
    this.mustRefresh = [
      hasNewData,
      this.setView({ view, layout, meshThicknessOn2D }),
      // Its position on the screen depends on the data
      this.location.set(location, hasNewData)
    ].some(Boolean)
    this.commit()
  }

  setView({
    view = this.view,
    layout = this.layout,
    meshThicknessOn2D = this.meshThicknessOn2D
  }: BrainViewProps) {
    if (
      view !== this.view ||
      layout !== this.layout ||
      meshThicknessOn2D !== this.meshThicknessOn2D
    ) {
      this.view = view
      this.layout = layout
      this.meshThicknessOn2D = meshThicknessOn2D

      if (view <= 3) {
        this.niivue.opts.sliceType = Math.min(3, view)
        this.niivue.opts.multiplanarShowRender = SHOW_RENDER.NEVER
        this.niivue.opts.multiplanarLayout = layout
        this.niivue.opts.meshThicknessOn2D = meshThicknessOn2D
      } else if (view === BrainViewMode.OrthognonalAndRender) {
        this.niivue.opts.sliceType = SLICE_TYPE.MULTIPLANAR
        this.niivue.opts.multiplanarShowRender = SHOW_RENDER.ALWAYS
        this.niivue.opts.multiplanarLayout = layout
        this.niivue.opts.meshThicknessOn2D = 0
      } else {
        this.niivue.opts.sliceType = SLICE_TYPE.RENDER
        this.niivue.opts.meshThicknessOn2D = 0
      }
      return true
    }
    return false
  }

  commit() {
    if (this.meshes.commit()) this.mustRefresh = true
    if (this.mustRefresh) this.niivue.updateGLVolume()
    this.mustRefresh = false
  }

  lookFrom(direction: BrainLocation, duration = 0) {
    this.camera.lookFrom(direction, duration)
  }

  turnTowards(direction: BrainLocation, duration = 0) {
    this.camera.turnTowards(direction, duration)
  }

  get zoom() {
    return { meshes: this.camera.zoom, slices: this.slices.zoom }
  }

  get sliceRolls() {
    return this.slices.rolls
  }

  resetZoom(meshScale = 1) {
    this.camera.zoom.set([0, 0, meshScale])
    this.slices.zoom.set([0, 0, 0, 1])
    this.slices.rolls.set([0, 0, 0])
  }

  getPicture() {
    // The browser empties the canvas after showing it: it is drawn again
    const { show3Dcrosshair, crosshairWidth } = this.niivue.opts
    this.niivue.opts.show3Dcrosshair = false
    this.niivue.opts.crosshairWidth = 0
    this.niivue.drawScene()
    // The content of the canvas is read at once, and converted later
    const picture = new Promise<Blob>((resolve, reject) =>
      this.niivue.canvas!.toBlob((blob) =>
        blob ? resolve(blob) : reject(new Error('The picture is too large'))
      )
    )
    this.niivue.opts.show3Dcrosshair = show3Dcrosshair
    this.niivue.opts.crosshairWidth = crosshairWidth
    this.niivue.drawScene()
    return picture
  }

  /** Otherwise, only surfaces are shown */
  get hasVolumes() {
    return !!this.niivue.back
  }

  getValues(image: BrainImage, xyz: BrainLocation): number[] {
    const data = image.getData()
    if (!data) return []
    if (this.hasVolumes)
      return getVolumeMaps(data, this.volumes.space, this.fiducials).map(
        ({ data }) => {
          const voxel = data.mm2vox(xyz)
          return voxel ? data.getValue(...voxel) : Number.NaN
        }
      )
    const found = this.meshes.findVertex(xyz)
    const map = found && getSurfaceMap(data, found.mesh, this.fiducials)
    return map ? [map.data.getValue(found.vertex)] : []
  }

  toScene(position: BrainPosition): BrainLocation | undefined {
    if (this.hasVolumes) {
      const { space } = this.volumes
      return (
        position.points[space] ??
        completePosition(position, this.fiducials).points[space]
      )
    }
    const shown = this.meshes.data
    const topology = shown[0]?.topology
    if (topology === undefined) return
    const vertex =
      position.vertices[topology] ??
      completePosition(position, [
        ...this.fiducials,
        ...shown.map((mesh) => mesh.fiducial ?? mesh)
      ]).vertices[topology]
    return vertex && this.meshes.locate(vertex)
  }

  fromScene(xyz: BrainLocation): BrainPosition | undefined {
    if (this.hasVolumes)
      return completePosition(
        getPointPosition(this.volumes.space, xyz),
        this.fiducials
      )
    const found = this.meshes.findVertex(xyz)
    if (!found) return
    const { mesh, vertex } = found
    const { vertices } = getVertexPosition(mesh, vertex)
    // What is drawn can be the surface of somebody else
    return completePosition({ points: {}, vertices }, [
      ...this.fiducials,
      mesh.fiducial ?? mesh
    ])
  }
}
