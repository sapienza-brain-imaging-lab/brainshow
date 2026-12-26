import type {
  AtlasOptions,
  BrainImage,
  BrainLocation,
  BrainMesh,
  BrainMeshData,
  BrainSurfaceMap,
  Color,
  Hemisphere
} from '@brainshow/data'
import {
  useImagesData,
  useLoadedImages,
  useMeshesData
} from '@brainshow/data/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useBrainValue } from './useBrainValue'

/** The first of a series of values that are all the same */
function useStable<T>(value: T, isSame: (a: T, b: T) => boolean) {
  const [stable, setStable] = useState(value)
  if (stable === value || isSame(stable, value)) return stable
  setStable(value)
  return value
}

const isSameArray = <T>(a: T[], b: T[]) =>
  a.length === b.length && a.every((item, i) => item === b[i])

const isSameContent = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b)

type AtlasChanges = Partial<Omit<AtlasOptions, 'layer' | 'atlas'>>

function changeAtlas(image: BrainImage, changes: AtlasChanges) {
  image
    .getData()
    ?.setRenderOptions((options) =>
      options.atlas ? { ...options, ...changes } : options
    )
}

/**
 * Shows atlases with some options, as long as the component is mounted: then,
 * those options go back to what they were, as images stay in memory
 */
export function useAtlasOptions(atlases: BrainImage[], changes: AtlasChanges) {
  // The array changes whenever the options do: only its content matters
  const images = useStable(useLoadedImages(atlases), isSameArray)
  const options = useStable(changes, isSameContent)
  const keys = Object.keys(changes).join()

  useEffect(() => {
    const before = images.map((image) => image.getData()?.render)
    return () => {
      images.forEach((image, i) => {
        const old = before[i]
        if (!old?.atlas) return
        const restored = keys
          .split(',')
          .map((key) => [key, old[key as keyof AtlasOptions]])
        changeAtlas(image, Object.fromEntries(restored))
      })
    }
  }, [images, keys])
  useEffect(() => {
    for (const image of images) changeAtlas(image, options)
  }, [images, options])
}

const yellow: Color = { r: 255, g: 255, b: 0, a: 255 }

export type UseHighlightedRegionProps = {
  /** Where the region is highlighted: its value must be the same in all */
  atlases: BrainImage[]
  /** Where the region at the current position is found */
  image?: BrainImage
  color?: Color
  /** Follows the pointer, rather than clicks */
  useHover?: boolean
}

/** Finds the region at the current position, and highlights it */
export function useHighlightedRegion({
  atlases,
  image = atlases[0],
  color = yellow,
  useHover
}: UseHighlightedRegionProps) {
  const [loaded] = useLoadedImages(image ? [image] : [])
  const region = useBrainValue({ image: loaded, useHover })
  const label = region?.value
  useAtlasOptions(atlases, {
    // Zero is the background
    highlight: label ? { label, color } : undefined
  })
  return region
}

export type UseRegionDirectionProps = {
  /** The value of the region */
  label?: number
  atlases: BrainImage[]
  /** Better if without folds, whose walls face all directions */
  meshes: BrainMesh[]
  /** The one that is shown; both, if missing */
  hemisphere?: Hemisphere
}

/**
 * The direction faced by a region that is pointed in the slices, to be given
 * to a SurfaceCamera. When pointing at the surface instead, this must not move:
 * `slicesProps` are for the element that contains the slices.
 */
export function useRegionDirection({
  label,
  atlases,
  meshes,
  hemisphere
}: UseRegionDirectionProps) {
  const isOnSlices = useRef(false)
  const left = useRegionSurface('L', atlases, meshes)
  const right = useRegionSurface('R', atlases, meshes)
  // Evaluated when the region changes, or when its data arrive
  const direction = useMemo(() => {
    if (!label || !isOnSlices.current) return
    return (
      (hemisphere !== 'R' && getDirection(label, left, !hemisphere && -1)) ||
      (hemisphere !== 'L' && getDirection(label, right, !hemisphere && 1)) ||
      undefined
    )
  }, [label, hemisphere, left, right])

  const slicesProps = {
    onPointerEnter: () => {
      isOnSlices.current = true
    },
    onPointerLeave: () => {
      isOnSlices.current = false
    }
  }
  return { direction, slicesProps }
}

type RegionSurface = {
  /** It is replaced whenever its values change, while their array is reused */
  map?: BrainSurfaceMap
  mesh?: BrainMeshData
}

function useRegionSurface(
  hemisphere: Hemisphere,
  atlases: BrainImage[],
  meshes: BrainMesh[]
): RegionSurface {
  const mesh = useMeshesData(meshes).find(
    (mesh) => mesh.hemisphere === hemisphere
  )
  const map = useImagesData(atlases)
    .map(({ surface }) => surface[hemisphere])
    .find((map) => map !== undefined)
  return useMemo(() => ({ map, mesh }), [map, mesh])
}

/**
 * When the other hemisphere is also shown, it hides the medial face: its
 * regions can only be seen, at least in part, from above, below, the front or
 * the back.
 */
function getDirection(
  label: number,
  { map, mesh }: RegionSurface,
  lateralSide: -1 | 1 | false
): BrainLocation | undefined {
  if (!map || !mesh) return
  const { values } = map.data
  const direction = mesh.getFacingDirection(
    (vertex) => values[vertex] === label
  )
  if (!direction || !lateralSide) return direction
  const [x, y, z] = direction
  return [lateralSide * Math.max(0.3, lateralSide * x), y, z]
}
