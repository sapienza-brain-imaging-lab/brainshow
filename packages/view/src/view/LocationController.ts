import type { BrainLocation, BrainPosition } from '@brainshow/data'
import type { Niivue, PanelController } from './PanelController'

/** The current position, and its crosshair */
export class LocationController {
  private location?: BrainPosition
  callback?: (position?: BrainPosition) => void

  constructor(
    private readonly controller: PanelController,
    private readonly niivue: Niivue
  ) {
    // When moving through the slices
    this.niivue.onLocationChange = ({ mm }) => this.setLocation(mm)
  }

  get() {
    return this.location
  }

  /** Even if it is the same, it must be placed again when the data change */
  set(location?: BrainPosition, hasNewData = false) {
    if (!hasNewData && location === this.location) return false
    this.location = location
    this.setCrossHair(
      location
        ? this.controller.toScene(location)
        : // Nobody has chosen a point yet
          this.controller.hasVolumes
          ? [0, 0, 0]
          : undefined
    )
    return true
  }

  /** On behalf of the user: a point of the scene, or nothing */
  choose(xyz?: BrainLocation) {
    this.setCrossHair(xyz)
    this.niivue.drawScene()
    this.setLocation(xyz)
  }

  private setLocation(mm?: BrainLocation) {
    this.location = mm && this.controller.fromScene([mm[0], mm[1], mm[2]])
    if (this.location) this.showCrossHair(true)
    this.callback?.(this.location)
  }

  private setCrossHair(xyz?: BrainLocation) {
    const isShown =
      !!xyz && (this.controller.hasVolumes || this.niivue.meshes.length > 0)
    if (isShown) this.niivue.scene.crosshairPos = this.niivue.mm2frac(xyz)
    this.showCrossHair(isShown)
  }

  /** Slices and surfaces have different options */
  private showCrossHair(isShown: boolean) {
    this.niivue.opts.show3Dcrosshair = isShown
    this.niivue.opts.crosshairWidth = isShown ? 1 : 0
  }
}
