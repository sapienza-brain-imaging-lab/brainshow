import type { BrainLocation } from '@brainshow/data'
import { type Angles, getAngles } from './angles'
import type { MeshPanZoom } from './CameraController'
import type { SliceRolls } from './LayeredNiivue'
import type { PanZoom } from './SliceController'

export type Viewpoint =
  'lateral' | 'medial' | 'dorsal' | 'ventral' | 'anterior' | 'posterior'

/** Slightly tilted from above and below, so that the front is always up */
const directions: Record<Viewpoint, BrainLocation> = {
  lateral: [-1, 0, 0],
  medial: [1, 0, 0],
  dorsal: [0, -0.001, 1],
  ventral: [0, 0.001, -1],
  anterior: [0, 1, 0],
  posterior: [0, -1, 0]
}

export const viewpoints = Object.keys(directions) as Viewpoint[]

/** Of the left hemisphere, or of both */
export const getCamera = (viewpoint: Viewpoint) =>
  getAngles(directions[viewpoint])

/** Flat surfaces are always seen from above */
export const isFlat = (surfaceType: string) => surfaceType === 'flat'

/** Of the left hemisphere */
export const defaultCamera = getCamera('lateral')
/** So that the whole surface can be seen, also in a narrow view */
export const defaultSurfaceZoom: MeshPanZoom = [0, 0, 0.85]
export const defaultSliceRolls: SliceRolls = [0, 0, 0]
export const defaultSliceZoom: PanZoom = [0, 0, 0, 1]

/** What is seen in a hemisphere, for the other one */
export const mirrorCamera = ([
  azimuth,
  elevation,
  roll = 0
]: Angles): Angles => [
  (360 - azimuth) % 360,
  elevation,
  // Not -0, which would be different as text
  0 - roll
]

export const mirrorZoom = ([x, y, zoom]: MeshPanZoom): MeshPanZoom => [
  0 - x,
  y,
  zoom
]

/** In degrees: nobody could see the difference */
const tolerance = 0.5

/** The viewpoint from which the surface is seen now, unless it was rotated */
export const findViewpoint = ([azimuth, elevation, roll = 0]: Angles) =>
  viewpoints.find((viewpoint) => {
    const [a, e] = getCamera(viewpoint)
    const turn = Math.abs(azimuth - a) % 360
    return (
      Math.min(turn, 360 - turn) < tolerance &&
      Math.abs(roll) < tolerance &&
      Math.abs(elevation - e) < tolerance
    )
  })
