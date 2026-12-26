import { PanelController } from "./PanelController"
import type { BrainshowPanelController } from "./types"

export { type Angles, getAngles, getCloserView } from "./angles"
export type { MeshPanZoom } from "./CameraController"
export type { SliceRolls } from "./LayeredNiivue"
export * from "./shapes"
export type { PanZoom } from "./SliceController"
export { getSolidColor, getSolidColormap } from "./solidColors"
export * from "./types"
export {
  defaultCamera,
  defaultSliceRolls,
  defaultSliceZoom,
  defaultSurfaceZoom,
  findViewpoint,
  getCamera,
  isFlat,
  mirrorCamera,
  mirrorZoom,
  type Viewpoint,
  viewpoints,
} from "./viewpoints"

export function brainshowPanelController(): BrainshowPanelController {
  return new PanelController()
}
