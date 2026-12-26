import type { BrainLocation } from '@brainshow/data'
import {
  type Angles,
  difference,
  getAngles,
  getCloserView,
  getRoll,
  interpolateAngles
} from './angles'
import type { Tile, TileController } from './GestureController'
import type { Niivue } from './PanelController'
import type { Point } from './rotate'
import { Setting } from './Setting'

/** Position on the screen, in mm, and scale of the surfaces */
export type MeshPanZoom = readonly [x: number, y: number, zoom: number]

const minZoom = 0.5
const maxZoom = 5

/** The point of view of meshes and renderings, with their zoom and position */
export class CameraController
  extends Setting<Angles>
  implements TileController
{
  private frame?: number

  readonly zoom = new Setting<MeshPanZoom>(
    () => [...this.niivue.pan, this.niivue.scene.volScaleMultiplier],
    ([x, y, scale]) => {
      this.niivue.pan = [x, y]
      this.niivue.setScale(scale)
    }
  )

  constructor(private readonly niivue: Niivue) {
    super(
      () => {
        const { renderAzimuth, renderElevation } = niivue.scene
        return [renderAzimuth, renderElevation, niivue.roll]
      },
      ([azimuth, elevation, roll = 0]) => {
        niivue.roll = roll
        niivue.setRenderAzimuthElevation(azimuth, elevation)
      }
    )
  }

  /** Whoever sets the point of view must not fight against the animation */
  override set([azimuth, elevation, roll = 0]: Angles) {
    this.stop()
    return super.set([azimuth, elevation, difference(roll, 0)])
  }

  lookFrom(direction: BrainLocation, duration: number) {
    this.turn(getAngles(direction), duration)
  }

  turnTowards(direction: BrainLocation, duration: number) {
    // Even if this interrupts a rotation towards something else
    this.stop()
    const view = getCloserView(this.get(), direction)
    if (view) this.turn([view[0], view[1], this.niivue.roll], duration)
  }

  /** In 3D, by some pixels of the canvas: one degree for each pixel of the page */
  rotate(dx: number, dy: number) {
    const dpr = this.niivue.uiData.dpr!
    const [azimuth, elevation, roll] = this.get()
    this.change([
      (((azimuth + dx / dpr) % 360) + 360) % 360,
      elevation + dy / dpr,
      roll
    ])
  }

  roll({ leftTopWidthHeight }: Tile, from: Point, to: Point) {
    const [left, top, width, height] = leftTopWidthHeight as [
      number,
      number,
      number,
      number
    ]
    const [x, y] = this.niivue.pan
    const scale = this.niivue.getMmPerPixel(leftTopWidthHeight)
    const center = [
      left + width / 2 + x / scale,
      top + height / 2 - y / scale
    ] as const
    const [azimuth, elevation, roll = 0] = this.get()
    this.change([azimuth, elevation, roll + getRoll(center, from, to)])
  }

  pan({ leftTopWidthHeight }: Tile, dx: number, dy: number) {
    const scale = this.niivue.getMmPerPixel(leftTopWidthHeight)
    const [x, y, zoom] = this.zoom.get()
    this.zoom.change([x + dx * scale, y - dy * scale, zoom])
  }

  zoomBy(factor: number) {
    const [x, y, zoom] = this.zoom.get()
    this.zoom.change([
      x,
      y,
      Math.min(maxZoom, Math.max(minZoom, zoom * factor))
    ])
  }

  private turn(to: Angles, duration: number) {
    this.stop()
    const from = this.get()
    if (
      duration <= 0 ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      this.change(to)
      return
    }
    let start: number | undefined
    const step = (time: number) => {
      start ??= time
      const progress = Math.min(1, (time - start) / duration)
      this.change(progress < 1 ? interpolateAngles(from, to, progress) : to)
      if (progress < 1) this.frame = requestAnimationFrame(step)
    }
    this.frame = requestAnimationFrame(step)
  }

  /** Of the animation */
  stop() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.frame = undefined
  }
}
