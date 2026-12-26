import type { Color } from './lut'
import type { Threshold } from './thresholds'

/**
 * The three layers of a view, from the bottom:
 * - background: an anatomical volume, or the first layer on the surfaces
 * - overlay: maps, whose colors add up
 * - region: maps and atlases, which cover the others
 */
export type LayerKind = 'background' | 'overlay' | 'region'

/**
 * Borders of the regions of atlases, or of what is shown of a map: none, in the
 * color of the region, or black
 */
export type OutlineMode = 'none' | 'color' | 'black'

/** Where an image is shown */
export interface GeometryOptions {
  /**
   * Whether a volume is also shown on the surfaces, and a surface map also in the
   * slices, when a fiducial surface tells how; otherwise, an image is only shown
   * where it is defined
   */
  readonly bothGeometries: boolean
}

/** The color map, over a range of values */
export interface ColorOptions {
  readonly colormap: string
  /** Values at the two ends of the color map; if missing, those of the file */
  readonly range?: readonly [number, number]
}

/** How a map is shown on top of other images */
export interface MapOptions extends ColorOptions, GeometryOptions {
  readonly opacity: number
  /** The opacity grows from transparent at the minimum to opaque at the maximum */
  readonly alphaGradient: boolean
  /** Lower values are hidden, as well as the smaller clusters */
  readonly threshold: Threshold
}

/** Opaque, below all the other images */
export interface BackgroundOptions extends ColorOptions {
  readonly layer: 'background'
  readonly atlas: false
  /** Below 1, the image is darker, so that the other layers stand out */
  readonly brightness: number
}

/** Its colors are added to those below */
export interface OverlayOptions extends MapOptions {
  readonly layer: 'overlay'
  readonly atlas: false
}

/** A map, which covers the layers below */
export interface RegionMapOptions extends MapOptions {
  readonly layer: 'region'
  readonly atlas: false
  readonly outline: OutlineMode
}

/** Which labels of an atlas are shown, and how */
export interface LabelOptions {
  /** The labels that are shown, by index */
  readonly visibleLabels: 'all' | readonly number[]
  /** Below 1, the regions are darker, so that the highlighted one stands out */
  readonly brightness: number
  /** A region with a color of its own, shown even if it is not visible */
  readonly highlight?: { readonly label: number; readonly color: Color }
}

/** Each region has the color of its label, which covers the layers below */
export interface AtlasOptions extends LabelOptions, GeometryOptions {
  readonly layer: 'region'
  readonly atlas: true
  readonly opacity: number
  readonly outline: OutlineMode
}

export type RegionOptions = RegionMapOptions | AtlasOptions

/**
 * How an image is shown, with only the options of its layer. `atlas` tells
 * whether its values are labels: only regions can be atlases.
 */
export type RenderOptions = BackgroundOptions | OverlayOptions | RegionOptions

type RequireOnly<T, K extends keyof T> = Pick<T, K> & Partial<Omit<T, K>>

/**
 * A layer and, if needed, some of its options: the others are the default ones.
 * Regions must also tell whether they are atlases.
 */
export type PartialRenderOptions =
  | RequireOnly<BackgroundOptions, 'layer'>
  | RequireOnly<OverlayOptions, 'layer'>
  | RequireOnly<RegionMapOptions, 'layer' | 'atlas'>
  | RequireOnly<AtlasOptions, 'layer' | 'atlas'>

/** The options of an image cannot be used: loading it again would not help */
export class RenderOptionsError extends Error {
  override name = 'RenderOptionsError'
}

/** Whether the colors of a layer are added to those below, or cover them */
export const isAdditive = (layer: LayerKind) => layer === 'overlay'

/** All the labels, with their own colors */
export const allLabels: LabelOptions = {
  visibleLabels: 'all',
  brightness: 1
}

/** Atlases can only be regions, and only they have the options of atlases */
export function checkRenderOptions(
  { layer, atlas }: Pick<RenderOptions, 'layer' | 'atlas'>,
  isAtlas: boolean
) {
  if (isAtlas && layer !== 'region')
    throw new RenderOptionsError(
      `Atlases can only be shown in the region layer, not in the ${layer} one`
    )
  if (isAtlas && !atlas)
    throw new RenderOptionsError(
      'This image has labels: it can only be shown as an atlas'
    )
  if (!isAtlas && atlas)
    throw new RenderOptionsError(
      'This image has no labels: it cannot be shown as an atlas'
    )
}

/** The default options of each layer; atlases are regions with labels */
export function getDefaultRenderOptions(layer: 'background'): BackgroundOptions
export function getDefaultRenderOptions(layer: 'overlay'): OverlayOptions
export function getDefaultRenderOptions(
  layer: 'region',
  atlas?: false
): RegionMapOptions
export function getDefaultRenderOptions(
  layer: 'region',
  atlas: true
): AtlasOptions
export function getDefaultRenderOptions(
  layer: LayerKind,
  atlas?: boolean
): RenderOptions
export function getDefaultRenderOptions(
  layer: LayerKind,
  atlas = false
): RenderOptions {
  const map = {
    colormap: 'gray',
    opacity: 1,
    alphaGradient: false,
    threshold: {},
    bothGeometries: true
  }
  switch (layer) {
    case 'background':
      return { layer, atlas: false, colormap: 'gray', brightness: 1 }
    case 'overlay':
      return { ...map, layer, atlas: false, colormap: 'hot' }
    case 'region':
      return atlas
        ? {
            layer,
            atlas,
            // On opaque regions, borders of the same color cannot be seen
            opacity: 0.7,
            outline: 'color',
            bothGeometries: true,
            ...allLabels
          }
        : { ...map, layer, atlas, colormap: 'viridis', outline: 'none' }
  }
}

/**
 * Adds the default options of the layer to those that are given. The options
 * that the layer does not have are ignored.
 */
export function completeRenderOptions(
  options: PartialRenderOptions,
  isAtlas: boolean
): RenderOptions {
  const defaults = getDefaultRenderOptions(options.layer, isAtlas)
  const names = [...Object.keys(defaults), isAtlas ? 'highlight' : 'range']
  const given = Object.entries(options).filter(
    ([name, value]) => names.includes(name) && value !== undefined
  )
  const complete = { ...defaults, ...Object.fromEntries(given) }
  checkRenderOptions(complete, isAtlas)
  return complete as RenderOptions
}

/** In another layer, the options that are not given are its default ones */
export const changeRenderOptions = (
  current: RenderOptions,
  changes: PartialRenderOptions
) =>
  completeRenderOptions(
    changes.layer === current.layer
      ? ({ ...current, ...changes } as PartialRenderOptions)
      : changes,
    current.atlas
  )

/**
 * All the settings of an image, whatever its layer: the options of a layer
 * leave the others to values that change nothing
 */
export interface RenderState extends GeometryOptions {
  readonly colormap: string
  readonly opacity: number
  readonly alphaGradient: boolean
  readonly range?: readonly [number, number]
  readonly threshold: Threshold
  readonly outline: OutlineMode
  /** Of the whole image: that of atlases is among their labels */
  readonly brightness: number
  readonly labels: LabelOptions
}

export const defaultRenderState: RenderState = {
  colormap: 'gray',
  opacity: 1,
  alphaGradient: false,
  threshold: {},
  outline: 'none',
  brightness: 1,
  bothGeometries: false,
  labels: allLabels
}

/** The settings given by the options of a layer */
export function getRenderState(options: RenderOptions): RenderState {
  if (options.layer === 'background') {
    const { colormap, range, brightness } = options
    return { ...defaultRenderState, colormap, range, brightness }
  }
  if (options.atlas) {
    const { opacity, outline, bothGeometries } = options
    const { visibleLabels, brightness, highlight } = options
    const labels = { visibleLabels, brightness, highlight }
    return { ...defaultRenderState, opacity, outline, bothGeometries, labels }
  }
  const { colormap, range, opacity, alphaGradient, threshold } = options
  const { bothGeometries } = options
  // The colors of overlays add up: a border would not be seen
  const outline = options.layer === 'region' ? options.outline : 'none'
  return {
    ...defaultRenderState,
    colormap,
    range,
    opacity,
    alphaGradient,
    threshold,
    outline,
    bothGeometries
  }
}
