import { Niivue, type NVImage } from '@niivue/niivue'
import { mat4, vec3 } from 'gl-matrix'
import { blackenTransparent, hideLabels, replaceMissing } from './layers'
import { type Point, rotate } from './rotate'
import type { VolumeLayer } from './VolumeLayer'

/** NIFTI_INTENT_LABEL */
const labelIntent = 1002

/** Counterclockwise, in degrees */
export type SliceRolls = readonly [
  axial: number,
  coronal: number,
  sagittal: number
]

/** What is at the top and on the left of axial, coronal and sagittal slices */
const orientationTexts = ['AL', 'SL', 'SP'] as const

/**
 * Niivue blends the layers of volumes and draws the borders of atlases with
 * the same settings for all of them: here each layer has its own. Values that
 * are missing, or hidden by a threshold, are transparent. Moreover, surfaces can
 * be moved on the screen, and both surfaces and slices can be turned around the
 * line of sight.
 */
export class LayeredNiivue extends Niivue {
  /** Of the surfaces, counterclockwise, in degrees */
  roll = 0
  /** Of the surfaces on the screen, in mm, to the right and upwards */
  pan: readonly [x: number, y: number] = [0, 0]
  sliceRolls: SliceRolls = [0, 0, 0]
  /** Flat surfaces are always seen from above, and can only be turned */
  isFlat = false

  override calculateMvpMatrix(
    ...[unused, tile, azimuth, elevation]: Parameters<
      Niivue['calculateMvpMatrix']
    >
  ) {
    const [mvp, model] = super.calculateMvpMatrix(
      unused,
      tile,
      ...(this.isFlat ? ([0, 90] as const) : ([azimuth, elevation] as const))
    ) as [mat4, mat4, mat4]
    const inverse = mat4.invert(mat4.create(), model)!
    const projection = mat4.multiply(mat4.create(), mvp, inverse)
    // The last transformation, when the center of the scene is at x = y = 0
    const moved = mat4.fromTranslation(mat4.create(), [...this.pan, 0])
    mat4.rotateZ(moved, moved, (this.roll * Math.PI) / 180)
    mat4.multiply(moved, moved, model)
    const normal = mat4.invert(mat4.create(), moved)!
    mat4.transpose(normal, normal)
    return [mat4.multiply(projection, projection, moved), moved, normal]
  }

  /** How much of the surfaces is in a pixel of the canvas, in a tile */
  getMmPerPixel(tile: ArrayLike<number>) {
    const [mvp] = this.calculateMvpMatrix(null, Array.from(tile), 0, 0)
    // Whatever the rotation
    return 2 / (tile[2]! * Math.hypot(mvp![0]!, mvp![4]!, mvp![8]!))
  }

  /** Slices are turned around the center of their tile, after everything else */
  override calculateMvpMatrix2D(
    ...args: Parameters<Niivue['calculateMvpMatrix2D']>
  ) {
    const result = super.calculateMvpMatrix2D(...args)
    const [tile, , , , , azimuth = 0, elevation = 0] = args
    const axCorSag = elevation !== 0 ? 0 : Math.abs(azimuth) === 90 ? 2 : 1
    const roll = this.sliceRolls[axCorSag]
    if (roll === 0) return result
    const [, , width, height] = tile as [number, number, number, number]
    const turned = mat4.fromScaling(mat4.create(), [1 / width, 1 / height, 1])
    mat4.rotateZ(turned, turned, (roll * Math.PI) / 180)
    mat4.scale(turned, turned, [width, height, 1])
    return {
      ...result,
      modelViewProjectionMatrix: mat4.multiply(
        turned,
        turned,
        result.modelViewProjectionMatrix
      )
    }
  }

  override screenXY2TextureFrac(
    x: number,
    y: number,
    index: number,
    restrict0to1 = true
  ) {
    const { axCorSag, leftTopWidthHeight } = this.screenSlices[index]!
    const roll = this.sliceRolls[axCorSag as 0 | 1 | 2]
    if (!roll) return super.screenXY2TextureFrac(x, y, index, restrict0to1)
    const outside = vec3.fromValues(-1, -1, -1)
    const [left, top, width, height] = leftTopWidthHeight as [
      number,
      number,
      number,
      number
    ]
    if (x < left || x > left + width || y < top || y > top + height)
      return outside
    const [dx, dy] = rotate([x - left - width / 2, y - top - height / 2], -roll)
    // Before turning it, the point can be outside the tile, where NiiVue finds
    // nothing: it is extrapolated from others, since the relation is linear
    const find = (right: number, down: number) =>
      super.screenXY2TextureFrac(
        left + width * (0.5 + right),
        top + height * (0.5 + down),
        index,
        false
      )
    const center = find(0, 0)
    const [right, down] = [find(0.25, 0), find(0, 0.25)]
    const result = [...center].map(
      (value, i) =>
        value +
        ((right[i]! - value) * dx) / (width * 0.25) +
        ((down[i]! - value) * dy) / (height * 0.25)
    ) as vec3
    return restrict0to1 && [...result].some((value) => value < 0 || value > 1)
      ? outside
      : result
  }

  override canvasPos2frac([x, y]: number[]) {
    for (const index of this.screenSlices.keys()) {
      const frac = this.screenXY2TextureFrac(x!, y!, index)
      if (frac[0] >= 0) return frac
    }
    return vec3.fromValues(-1, -1, -1)
  }

  /** The letters follow the slices, along the borders of the tile */
  override drawSliceOrientationText(
    ...args: Parameters<Niivue['drawSliceOrientationText']>
  ) {
    const [tile, axCorSag] = args
    const roll = this.sliceRolls[axCorSag as 0 | 1 | 2]
    if (!roll) {
      super.drawSliceOrientationText(...args)
      return
    }
    const [left, top, width, height] = tile as [number, number, number, number]
    // biome-ignore lint/complexity/useLiteralKeys: it is private
    const size = this['fontPx']
    const { canvas } = this.gl
    this.gl.viewport(0, 0, canvas.width, canvas.height)
    const [above, before] = orientationTexts[axCorSag as 0 | 1 | 2]
    const draw = (text: string, direction: Point) => {
      const [x, y] = rotate(direction, roll)
      const distance = Math.min(
        (width - size) / 2 / Math.abs(x),
        (height - size) / 2 / Math.abs(y)
      )
      this.drawText(
        [
          left + width / 2 + x * distance - this.textWidth(size, text) / 2,
          top + height / 2 + y * distance - size / 2
        ],
        text
      )
    }
    draw(above!, [0, -1])
    draw(before!, [-1, 0])
  }

  /**
   * Niivue ignores the transparency of the volume below all the others, whose
   * hidden values would have the first color of the map: here they are black
   */
  override colormap(name?: string, isInverted?: boolean) {
    return blackenTransparent(super.colormap(name, isInverted))
  }

  override refreshLayers(overlayItem: NVImage, layer: number): void {
    const { isAdditiveBlend, atlasOutline } = this.opts
    const data = overlayItem as VolumeLayer
    this.opts.isAdditiveBlend = data.isAdditiveBlend
    this.opts.atlasOutline = data.outlineBorder
    const { img } = data
    data.img = img && replaceMissing(img, data)
    const restore = prepareBorders(data)
    try {
      super.refreshLayers(overlayItem, layer)
    } finally {
      restore?.()
      data.img = img
      this.opts.isAdditiveBlend = isAdditiveBlend
      this.opts.atlasOutline = atlasOutline
    }
  }
}

/**
 * Niivue draws borders with another shader, only used for the images that are
 * declared as labels. It reads the table of colors from its first item,
 * whatever its minimum, and also draws the borders of transparent regions.
 */
function prepareBorders(data: VolumeLayer) {
  const { labels, hdr, colormapLabel, img, outlineBorder, opacity } = data
  // On opaque regions, borders of the same color cannot be seen
  const hasBorders = outlineBorder < 0 || (outlineBorder > 0 && opacity < 1)
  if (!labels || !hdr || !img || !hasBorders) return
  const { intent_code } = hdr
  hdr.intent_code = labelIntent
  data.colormapLabel = labels
  data.img = hideLabels(img, labels.lut)
  return () => {
    hdr.intent_code = intent_code
    data.colormapLabel = colormapLabel
    data.img = img
  }
}
