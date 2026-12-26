import type { ColorMap, ImageOptions } from '@brainshow/data'
import type { Scan } from '../../shared'

type Render = NonNullable<ImageOptions['render']>

/** Whether a scan is a mask defined on the cortical surface */
export const isSurfaceMask = ({ dataType, suffix, extension }: Scan) =>
  dataType === 'image' && suffix === 'mask' && extension !== 'nii'

/** The layer is given by the server; the rest depends on the kind of image */
function getDefaultOptions(scan: Scan): ImageOptions & { render: Render } {
  const { layer = 'background', suffix } = scan
  if (layer === 'atlas')
    return suffix === 'dseg'
      ? getLabelOptions(scan)
      : // The labels of a file have their own colors
        { render: { layer: 'region', atlas: true } }
  if (layer !== 'region') return { render: { layer } }
  if (suffix === 'probseg')
    return { render: { layer, atlas: false, colormap: 'gray' } }
  // Coloured, and without hiding what is below where the mask is zero
  if (suffix === 'mask')
    return {
      render: {
        layer,
        atlas: false,
        colormap: 'warm',
        threshold: { heightThreshold: Number.MIN_VALUE }
      }
    }
  return { render: { layer, atlas: false } }
}

/** Standard labels of BIDS, for segmentations that do not define their own */
const tissues: [name: string, color: [number, number, number]][] = [
  ['Background', [0, 0, 0]],
  ['Gray matter', [205, 62, 78]],
  ['White matter', [245, 245, 245]],
  ['Cerebrospinal fluid', [70, 130, 180]],
  ['Bone', [230, 200, 120]],
  ['Soft tissue', [220, 150, 130]],
  ['Non-brain', [120, 120, 120]],
  ['Lesion', [255, 60, 255]],
  ['Cortical gray matter', [225, 100, 60]],
  ['Subcortical gray matter', [236, 170, 30]],
  ['Brainstem', [119, 159, 176]],
  ['Cerebellum', [60, 170, 90]]
]

function getLabelOptions(scan: Scan) {
  const render = { layer: 'region', atlas: true } as const
  const isStandard = !scan.labelsId && !scan.description && !scan.segmentation
  if (!isStandard) return { render, discrete: true }
  const colormapLabel: ColorMap = {
    R: tissues.map(([, color]) => color[0]),
    G: tissues.map(([, color]) => color[1]),
    B: tissues.map(([, color]) => color[2]),
    A: tissues.map((_, index) => (index === 0 ? 0 : 255)),
    I: tissues.map((_, index) => index),
    labels: tissues.map(([name]) => name)
  }
  return { render, discrete: true, colormapLabel }
}

/** The defaults are only used if they are for the same layer */
const mergeRender = (given: Render | undefined, defaults: Render) =>
  given?.layer === defaults.layer && !given.atlas === !defaults.atlas
    ? ({ ...defaults, ...given } as Render)
    : (given ?? defaults)

/** How a scan is shown at first: the given options prevail */
export function getImageOptions(
  scan: Scan,
  options: ImageOptions
): ImageOptions {
  const defaults = getDefaultOptions(scan)
  return {
    ...defaults,
    ...options,
    render: mergeRender(options.render, defaults.render)
  }
}
