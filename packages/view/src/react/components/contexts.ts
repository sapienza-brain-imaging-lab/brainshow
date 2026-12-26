import { createStoreContext } from '@brainshow/data/react'
import {
  defaultCamera,
  defaultSliceRolls,
  defaultSliceZoom,
  defaultSurfaceZoom
} from '#/view'

/**
 * From where surfaces are seen: of the left hemisphere, as the right one is seen
 * from the opposite side. Flat surfaces only follow the rotation around the line
 * of sight.
 */
export const CameraContext = createStoreContext(defaultCamera)
/** Of the left hemisphere, as the camera */
export const SurfaceZoomContext = createStoreContext(defaultSurfaceZoom)
export const SliceRollsContext = createStoreContext(defaultSliceRolls)
export const SliceZoomContext = createStoreContext(defaultSliceZoom)

/** The ID of the region that the next selections change, if any */
export const ActiveRegionContext = createStoreContext<string | undefined>(
  undefined
)

/**
 * The IDs of the atlases that name the places of images on surfaces, and of the
 * others: null if none does, and missing until somebody chooses
 */
export type NamingAtlasChoice = {
  surface?: string | null
  volume?: string | null
}

export const NamingAtlasContext = createStoreContext<NamingAtlasChoice>({})
