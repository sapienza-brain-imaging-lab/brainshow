// Everything that other packages can use: the rest is internal

export {
  type BrainshowClient,
  type BrainshowClientOptions,
  createBrainshowClient,
} from "./client"
export { cifti2Plugin, giftiPlugin, niftiPlugin } from "./plugins"

// Images: only the client creates them
export {
  type AtlasOptions,
  type BackgroundOptions,
  type Basin,
  type BasinFilters,
  type BrainImage,
  type BrainImageData,
  type BrainMap,
  type BrainRegion,
  type BrainSurfaceMap,
  type BrainValue,
  type BrainVolumeMap,
  type MapCluster,
  type Color,
  type ColorMap,
  type ColorOptions,
  type GeometryOptions,
  getBasin,
  getClusters,
  getCluster,
  getDefaultRenderOptions,
  findCluster,
  getElement,
  getPlace,
  getRegionElements,
  getRenderState,
  getSurfaceMap,
  getVolumeMaps,
  ImageDataType,
  type ImageOptions,
  isAdditive,
  type Label,
  type LayerKind,
  type LUT,
  type MapOptions,
  type MapElements,
  type MapSource,
  type OutlineMode,
  type OverlayOptions,
  type PartialRenderOptions,
  type Place,
  type RegionElements,
  type RegionValues,
  type RegionMapOptions,
  type RenderOptions,
  type ShownMap,
  type SurfaceData,
  type Threshold,
  VolumeData,
} from "./images"

// Meshes
export {
  type BrainMesh,
  BrainMeshData,
  type BrainPosition,
  completePosition,
  findSurface,
  getPointPosition,
  getSurfaceTypes,
  getVertexPosition,
  isFiducial,
  type MeshOptions,
  type VertexDistanceOptions,
  type VertexInfo,
  type VertexLocation,
} from "./meshes"

// To write plugins and load hooks
export type { BrainshowPlugin, FileLoaders } from "./client"
export type { ExportedFile } from "./export"
export type {
  BrainMapData,
  ImageFileContents,
  ImageLoadHook,
  LoadedImage,
  MapThresholder,
  Thresholder,
} from "./images"

// What can be shown together
export {
  areLinked,
  canShowInSlices,
  canShowOnSurface,
  type Coordinates,
} from "./core"

// What an app can show, and what it shows
export {
  type Catalog,
  type CatalogImage,
  cloneShownImage,
  findCatalogImage,
  findImageByName,
  getImageId,
  getImageMenu,
  type ImageKind,
  type ImageMenu,
  type ImageSource,
  isAtlas,
  isOnSurface,
  locate,
  type ShownImage,
  showImage,
} from "./catalog"
export { createStore, type Store } from "./core"

export type {
  AnyNumberArray,
  BrainFileData,
  BrainLocation,
  Hemisphere,
  LoadBrainFileOptions,
  LoadingProgress,
  NumberArray,
  VoxelArray,
} from "./core"
