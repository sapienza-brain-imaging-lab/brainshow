import type {
  BasinFilters,
  BrainImage,
  BrainRegion,
  LayerKind,
  RenderOptions
} from '#/images'
import type { BrainMesh } from '#/meshes'
import {
  type CatalogImage,
  getImageId,
  type ImageSource,
  isAtlas
} from './catalog'

/**
 * An image that is shown, in one of the layers. Its options are those of the
 * image, which is a clone: the same file can also be in another layer, or have
 * other options in a view.
 */
export type ShownImage = {
  /** That of the file: see `getImageId()` */
  id: string
  name: string
  collection: string
  image: BrainImage
  /** Those on which the image is defined, if any */
  meshes: BrainMesh[]
  source?: ImageSource
  visible: boolean
  /**
   * If it was made here, how to change it: it has no file, and it is not in the
   * catalog. Links and other windows do not have it.
   */
  region?: BrainRegion
  /** Given by the user: only for the regions that were made here */
  hasOwnName?: boolean
  /** For the selection of basins */
  basinFilters?: BasinFilters
}

/** Atlases can only be regions; maps can be both overlays and regions */
export function showImage(
  { image, ...entry }: CatalogImage,
  layer: LayerKind,
  render?: RenderOptions,
  frame?: number
): ShownImage {
  const atlas = layer === 'region' && isAtlas(image)
  return {
    ...entry,
    id: getImageId(image),
    image: image.clone({ ...render, layer, atlas } as RenderOptions, frame),
    visible: true
  }
}

/** The same image, whose options can then change on their own */
export const cloneShownImage = (shown: ShownImage): ShownImage => ({
  ...shown,
  image: shown.image.clone()
})
