import {
  ImageDataType,
  isAdditive,
  type LayerKind,
  type LUT,
  type ShownMap,
  type VolumeData,
  type VoxelArray
} from '@brainshow/data'
import { NVImage } from '@niivue/niivue'
import { getBorder } from './borders'
import { getOutlineBorder, padLut } from './layers'
import { prepareColormap } from './solidColors'

/** Niivue only draws some types of data: the others are converted */
function toImage(
  values: VoxelArray,
  labels?: LUT | null
): [NVImage['img'], ImageDataType] {
  // It only draws the borders of labels that are small integers
  if (
    labels &&
    labels.lut.length / 4 <= 32768 &&
    !(values instanceof Uint8Array || values instanceof Uint16Array)
  )
    values = values instanceof Int16Array ? values : new Int16Array(values)
  if (values instanceof Uint8Array) return [values, ImageDataType.UINT8]
  if (values instanceof Int16Array) return [values, ImageDataType.INT16]
  if (values instanceof Uint16Array) return [values, ImageDataType.UINT16]
  if (values instanceof Float32Array) return [values, ImageDataType.FLOAT32]
  if (values instanceof Float64Array) return [values, ImageDataType.FLOAT64]
  if (values instanceof Int8Array)
    return [Int16Array.from(values), ImageDataType.INT16]
  return [Float64Array.from(values), ImageDataType.FLOAT64]
}

/** Black, over a transparent background */
const singleLabel: LUT = {
  lut: Uint8ClampedArray.of(0, 0, 0, 0, 0, 0, 0, 255),
  min: 0,
  max: 1
}

/**
 * A volume, as Niivue expects it. Each view has its own ones, while the values
 * are those of the image, without copying them.
 */
export class VolumeLayer extends NVImage {
  isAdditiveBlend = false
  outlineBorder = 0
  /** The table without the unused items of `colormapLabel`: see `padLut` */
  labels?: LUT

  constructor(data: VolumeData) {
    super()
    const { dimensions, pixdims, affine, values } = data
    const [img, dataType] = toImage(values, data.colormapLabel)
    this.hdr = NVImage.createNiftiHeader(
      dimensions,
      pixdims,
      affine,
      dataType as number
    )
    this.dims = [...dimensions]
    this.img = img
    this.nFrame4D = this.nTotalFrame4D = 1
    this.nVox3D = dimensions.reduce((product, size) => product * size, 1)
    this.calculateRAS()
    this.originalAffine = this.hdr.affine.map((row) => [...row])
  }

  update({ data, render, image }: ShownMap<VolumeData>, layer: LayerKind) {
    const { colormapLabel } = data
    this.name = image.file.name
    this.url = image.file.url
    // Integers become floating point numbers when some of them are hidden
    const [img, dataType] = toImage(data.values, colormapLabel)
    this.setImage(img, dataType)
    // The setter would also evaluate the range again, which takes time
    this._colormap = prepareColormap(render.colormap)
    this.outlineBorder = colormapLabel ? getOutlineBorder(render.outline) : 0
    // Below there is black, whatever Niivue does with transparency
    const opacity = render.opacity * render.brightness
    // It ignores the images that are fully transparent, even their borders
    this.opacity = this.outlineBorder ? Math.max(opacity, 1e-3) : opacity
    // The layer decides how colors are blended, whatever the image
    this.isAdditiveBlend = isAdditive(layer)

    this.labels = colormapLabel ?? undefined
    this.colormapLabel = colormapLabel && padLut(colormapLabel)
    this.colormapNegative = data.colormapNegative ?? ''
    this.colormapInvert = data.colormapInvert ?? false
    this.global_min = data.global_min
    this.global_max = data.global_max
    this.cal_min = data.cal_min
    this.cal_max = data.cal_max
    this.cal_minNeg = data.cal_minNeg
    this.cal_maxNeg = data.cal_maxNeg
    if (colormapLabel) {
      this.cal_min = colormapLabel.min ?? data.cal_min
      this.cal_max = colormapLabel.max ?? data.cal_max
    } else if (render.range) [this.cal_min, this.cal_max] = render.range
    return this
  }

  /**
   * Only the border of a map, whatever its opacity. Niivue can only draw those
   * of labels: this is another layer, on top of the map.
   */
  updateBorder(map: ShownMap<VolumeData>, layer: LayerKind) {
    this.update(map, layer)
    const { data, render } = map
    const min = this.cal_min!
    if (render.outline === 'black') {
      // As the only label of an atlas, whose border is thinner than a voxel: it
      // does not hide the values of small regions
      const values = Uint8Array.from(data.values, (v) => (v >= min ? 1 : 0))
      this.setImage(values, ImageDataType.UINT8)
      this.labels = singleLabel
      this.colormapLabel = padLut(singleLabel)
      this.outlineBorder = getOutlineBorder('black')
      this.opacity = 1e-3
      return this
    }
    const border = getBorder(data.values, data.dimensions, min)
    this.setImage(border, ImageDataType.FLOAT32)
    this.opacity = 1
    return this
  }

  private setImage(img: NVImage['img'], dataType: ImageDataType) {
    this.img = img
    this.hdr!.datatypeCode = dataType
    this.hdr!.numBitsPerVoxel = img!.BYTES_PER_ELEMENT * 8
  }
}
