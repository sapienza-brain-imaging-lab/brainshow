import type {
  BrainImage,
  BrainLocation,
  BrainMesh,
  BrainMeshData,
  BrainPosition,
  Hemisphere
} from '@brainshow/data'
import type { MULTIPLANAR_TYPE } from '@niivue/niivue'

import type { Angles } from './angles'
import type { MeshPanZoom } from './CameraController'
import type { SliceRolls } from './LayeredNiivue'
import type { PanZoom } from './SliceController'

export { MULTIPLANAR_TYPE as BrainViewLayout } from '@niivue/niivue'

export enum BrainViewMode {
  Transverse = 0,
  Coronal = 1,
  Sagittal = 2,
  Orthogonal = 3,
  OrthognonalAndRender = 4,
  Render = 5,
  Mesh = 6,
  LeftMesh = 7,
  RightMesh = 8
}

/** How the surfaces look, whatever is shown on them */
export type MeshAppearance = {
  /**
   * Red, green and blue, up to 255, where no image is shown: white, if missing.
   * Inflated meshes have their own colors.
   */
  meshColor?: readonly [number, number, number]
  /** Shadows darken the brightest colors less, such as pure yellow */
  vividMeshes?: boolean
}

export type BrainViewProps = MeshAppearance & {
  view?: BrainViewMode
  layout?: MULTIPLANAR_TYPE
  meshThicknessOn2D?: number
}

export type BrainLocationProps = {
  location?: BrainPosition
  setLocation?: (position?: BrainPosition) => void
}

export type BrainHoverProps = {
  hoverLocation?: BrainPosition
  setHoverLocation?: (position?: BrainPosition) => void
}

export type SelectionOptions = {
  /** With Shift: to add it to what is selected, or to remove it */
  extend: boolean
  /** With Alt: only a part of it */
  part: boolean
}

export type BrainSelectionProps = {
  /**
   * Called when the user wants to select what is at a position: with Ctrl or, on
   * a Mac, Cmd
   */
  onSelect?: (position: BrainPosition, options: SelectionOptions) => void
}

/**
 * The images of a view are divided by their layers: the first background (a
 * volume, or a map on the surfaces), the overlays, whose colors add up, and the
 * regions, that cover the overlays. In each layer, the last ones are on top.
 *
 * Slices only show what can be placed in the space of their first volume, and
 * surfaces only what can be placed on their topology.
 */
export type BrainDataProps = {
  images?: BrainImage[]
  meshes?: BrainMesh[]
  /**
   * Fiducial surfaces, better if midthickness, which are not shown: they tell
   * where the vertices are in each space, and hence how to show volumes on the
   * surfaces and surface maps in the slices, and which points correspond
   */
  fiducials?: BrainMesh[]
}

export type BrainshowRenderProps = BrainDataProps & {
  /** Among the images, those that slices and renderings show */
  volumes?: BrainImage[]
} & BrainViewProps &
  BrainLocationProps &
  BrainHoverProps &
  BrainSelectionProps

/** Where the mouse is, while it does not move */
export type RestingPointer = {
  /** In the scene */
  xyz: BrainLocation
  /** In the window, as those of its events */
  clientX: number
  clientY: number
}

/** Something that both the app and the user can change */
export interface ViewSetting<T> {
  get(): T
  set(value: T): void
  /** Called when it changes, except by `set` */
  callback?: (value: T) => void
}

export interface BrainshowPanelController {
  readonly id: string
  attach(canvas: HTMLCanvasElement): Promise<void>
  cleanup(): void
  render(props: BrainshowRenderProps): void
  setView(props: BrainViewProps): void
  commit(): void
  /**
   * Rotates meshes and renderings, to look at them from a direction. With a
   * duration, in milliseconds, the rotation is animated.
   */
  lookFrom(direction: BrainLocation, duration?: number): void
  /**
   * Rotates meshes and renderings only as much as needed to see well what faces
   * a direction, if it is not already so
   */
  turnTowards(direction: BrainLocation, duration?: number): void
  /**
   * Back to the original size and position of slices and renderings; slices are
   * also straightened. In narrow views, meshes only fit with a lower scale than 1.
   */
  resetZoom(meshScale?: number): void
  /** From where meshes and renderings are seen */
  camera: ViewSetting<Angles>
  /** How much the slices are turned in their planes */
  sliceRolls: ViewSetting<SliceRolls>
  zoom: {
    /** The position and the size of meshes and renderings */
    meshes: ViewSetting<MeshPanZoom>
    /** The position and the size of the slices */
    slices: ViewSetting<PanZoom>
  }
  /**
   * What is shown now, without the crosshair, as a PNG image with the resolution
   * of the screen
   */
  getPicture(): Promise<Blob>
  /** Where a position is in the scene, if it can be shown there */
  toScene(position: BrainPosition): BrainLocation | undefined
  /** What a point of the scene is */
  fromScene(xyz: BrainLocation): BrainPosition | undefined
  location: {
    get(): BrainPosition | undefined
    set(location: BrainPosition | undefined): boolean
    callback?: (position?: BrainPosition) => void
  }
  hover: {
    callback?: (position?: BrainPosition) => void
  }
  /** Called when the mouse stops on something and, without a point, when it leaves */
  rest: {
    callback?: (pointer?: RestingPointer) => void
  }
  /**
   * What an image has at a point of the scene, whether it is shown or not, in each
   * of the maps that it can have there: NaN where a threshold hides it
   */
  getValues(image: BrainImage, xyz: BrainLocation): number[]
  selection: {
    callback?: BrainSelectionProps['onSelect']
  }
  volumes: {
    set(images: BrainImage[], fiducials: BrainMeshData[]): boolean
  }
  meshes: {
    set(
      hemisphere: Hemisphere,
      meshes: BrainMesh[],
      images: BrainImage[],
      fiducials: BrainMeshData[]
    ): boolean
  }
}
