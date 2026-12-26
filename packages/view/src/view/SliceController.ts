import type { BrainLocation } from '@brainshow/data'
import { difference, getRoll } from './angles'
import type { Tile, TileController } from './GestureController'
import type { SliceRolls } from './LayeredNiivue'
import type { Niivue } from './PanelController'
import type { Picker } from './Picker'
import { type Point, rotate } from './rotate'
import { Setting } from './Setting'

/** Position, in mm, and scale of the slices, as NiiVue keeps them */
export type PanZoom = readonly [x: number, y: number, z: number, zoom: number]

const minZoom = 0.25
const maxZoom = 10

/**
 * Zooms the slices while a point remains where it is on the screen. Smaller than
 * at first, they stay at the center of their tiles.
 */
export function zoomAround(
  [x, y, z, zoom]: PanZoom,
  factor: number,
  point: BrainLocation,
  center: BrainLocation
): PanZoom {
  const newZoom = Math.min(maxZoom, Math.max(minZoom, zoom * factor))
  if (newZoom <= 1) {
    const shift = 1 - newZoom
    return [center[0] * shift, center[1] * shift, center[2] * shift, newZoom]
  }
  const change = zoom - newZoom
  return [
    x + change * point[0],
    y + change * point[1],
    z + change * point[2],
    newZoom
  ]
}

/** Horizontal and vertical, of axial, coronal and sagittal slices */
const axes = [
  [0, 1],
  [0, 2],
  [1, 2]
] as const

/** Moves the slices by some pixels: only in the plane of the one in the tile */
export function panSlice(
  view: PanZoom,
  {
    axCorSag,
    leftTopWidthHeight,
    fovMM
  }: Pick<Tile, 'axCorSag' | 'leftTopWidthHeight' | 'fovMM'>,
  dx: number,
  dy: number
): PanZoom {
  const [horizontal, vertical] = axes[axCorSag as 0 | 1 | 2]
  const [x, y, z, zoom] = view
  const result = [x, y, z] as [number, number, number]
  result[horizontal] += (dx * fovMM[0]! * zoom) / leftTopWidthHeight[2]!
  result[vertical] -= (dy * fovMM[1]! * zoom) / leftTopWidthHeight[3]!
  return [...result, zoom]
}

/** The zoom, the position and the rotation of the slices */
export class SliceController implements TileController {
  readonly rolls = new Setting<SliceRolls>(
    () => this.niivue.sliceRolls,
    (rolls) => {
      this.niivue.sliceRolls = rolls
      this.niivue.drawScene()
    }
  )

  readonly zoom = new Setting<PanZoom>(
    () => [...this.niivue.scene.pan2Dxyzmm] as unknown as PanZoom,
    (view) => this.niivue.setPan2Dxyzmm([...view])
  )

  constructor(
    private readonly niivue: Niivue,
    private readonly picker: Picker
  ) {}

  /** Around the center of the tile */
  roll({ axCorSag, leftTopWidthHeight }: Tile, from: Point, to: Point) {
    const [left, top, width, height] = leftTopWidthHeight as [
      number,
      number,
      number,
      number
    ]
    const center = [left + width / 2, top + height / 2] as const
    const rolls = [...this.rolls.get()] as [number, number, number]
    const index = axCorSag as 0 | 1 | 2
    rolls[index] = difference(rolls[index] + getRoll(center, from, to), 0)
    this.rolls.change(rolls)
  }

  pan(tile: Tile, dx: number, dy: number) {
    // NiiVue moves the slices before they are turned
    const roll = this.niivue.sliceRolls[tile.axCorSag as 0 | 1 | 2]
    this.zoom.change(
      panSlice(this.zoom.get(), tile, ...rotate([dx, dy], -roll))
    )
  }

  zoomBy(factor: number, around: Point) {
    // Outside the volume, around the crosshair
    const point =
      this.picker.locate(around) ??
      this.niivue.frac2mm(this.niivue.scene.crosshairPos)
    const center = this.niivue.frac2mm([0.5, 0.5, 0.5])
    this.zoom.change(
      zoomAround(
        this.zoom.get(),
        factor,
        point as BrainLocation,
        center as unknown as BrainLocation
      )
    )
  }

  /** To the next slices, or to the previous ones */
  scroll(direction: 1 | -1, [x, y]: Point) {
    const dpr = this.niivue.uiData.dpr!
    // Only the sign matters
    this.niivue.sliceScroll2D(direction, x / dpr, y / dpr)
  }
}
