import {
  isAdditive,
  type LayerKind,
  type ShownMap,
  type SurfaceData
} from '@brainshow/data'
import type { NVMesh } from '@niivue/niivue'
import { addLabelBorders } from './borders'
import { getOutlineBorder } from './layers'
import { prepareColormap } from './solidColors'

/** A layer of a mesh, as Niivue expects it */
export type SurfaceLayer = NVMesh['layers'][number] & {
  /** Used by LayeredMesh, as the mesh is seen through a lower opacity */
  brightness: number
}

export function createSurfaceLayer(
  { data, render }: ShownMap<SurfaceData>,
  layer: LayerKind,
  /** The triangles of the surface */
  indices: Uint32Array
): SurfaceLayer {
  const { colormapLabel } = data
  const { opacity, outline } = render
  const bordered =
    colormapLabel && outline !== 'none'
      ? addLabelBorders(data.values, indices, colormapLabel, {
          opacity,
          isBlack: outline === 'black'
        })
      : undefined
  const outlineBorder = bordered ? 0 : getOutlineBorder(outline)
  const range = colormapLabel ? undefined : render.range
  const [min, cal_max] = range ?? [data.cal_min, data.cal_max]
  // As precise as the values, so that none is below it by mistake
  const cal_min = Math.fround(min)
  // Of a background, only the missing values are transparent, as in slices
  const values =
    range && layer === 'background'
      ? Float32Array.from(data.values, (value) => Math.max(value, cal_min))
      : data.values
  return {
    values: bordered?.values ?? values,
    nFrame4D: 1,
    frame4D: 0,
    colormap: prepareColormap(render.colormap),
    colormapNegative: data.colormapNegative,
    colormapInvert: data.colormapInvert,
    colormapLabel: bordered?.labels ?? colormapLabel ?? undefined,
    global_min: data.global_min,
    global_max: data.global_max,
    cal_min,
    cal_max,
    cal_minNeg: data.cal_minNeg,
    cal_maxNeg: data.cal_maxNeg,
    // Niivue skips transparent layers, also if they have a border
    opacity: bordered ? 1 : outlineBorder ? Math.max(opacity, 1e-3) : opacity,
    brightness: render.brightness,
    outlineBorder,
    // The layer decides how colors are blended, whatever the image
    isAdditiveBlend: isAdditive(layer)
  }
}
