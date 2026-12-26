import { BrainViewMode } from './types'

export type ShownHemisphere = 'left' | 'right' | 'both'
export type SliceOrientation = 'sagittal' | 'coronal' | 'axial'

export type SurfaceShape = { kind: 'surface'; hemisphere: ShownHemisphere }
export type SliceShape = { kind: 'slice'; orientation: SliceOrientation }
/** What a view with only a surface, or only a slice, can be */
export type ViewShape = SurfaceShape | SliceShape

const sliceModes: Record<SliceOrientation, BrainViewMode> = {
  axial: BrainViewMode.Transverse,
  coronal: BrainViewMode.Coronal,
  sagittal: BrainViewMode.Sagittal
}

const surfaceModes: Record<ShownHemisphere, BrainViewMode> = {
  left: BrainViewMode.LeftMesh,
  right: BrainViewMode.RightMesh,
  both: BrainViewMode.Mesh
}

export const getViewMode = (shape: ViewShape) =>
  shape.kind === 'surface'
    ? surfaceModes[shape.hemisphere]
    : sliceModes[shape.orientation]
