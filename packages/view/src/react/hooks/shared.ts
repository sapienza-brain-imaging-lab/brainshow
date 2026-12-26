import { type BrainImage, type BrainMesh, findSurface } from '@brainshow/data'
import {
  HoverContext,
  OverlaysContext,
  PositionContext,
  RegionsContext,
  SurfaceContext,
  SurfaceTypeContext,
  useCatalog,
  useShared,
  VolumeContext
} from '@brainshow/data/react'
import { useMemo } from 'react'
import {
  type BrainDataProps,
  type BrainHoverProps,
  type BrainLocationProps,
  BrainViewMode
} from '#/view'

export type UseSharedPositionOptions = {
  /** Also tells where the pointer is, to the nearest HoverContext */
  hover?: boolean
}

/**
 * For a BrainshowPanel that shows the point of the nearest PositionContext, and
 * changes it
 */
export function useSharedPosition({
  hover = false
}: UseSharedPositionOptions = {}): BrainLocationProps & BrainHoverProps {
  const [location, setLocation] = useShared(PositionContext)
  const [hoverLocation, setHoverLocation] = useShared(HoverContext)
  return {
    location,
    setLocation,
    hoverLocation: hover ? hoverLocation : undefined,
    setHoverLocation: hover ? setHoverLocation : undefined
  }
}

/** Whether a view has surfaces, and hence maps on them, rather than a volume */
export const hasSurfaces = (view: BrainViewMode) => view > BrainViewMode.Render

const noMeshes: BrainMesh[] = []

/** What the contexts and the catalog tell to show in a view */
export function useShownData(view: BrainViewMode): Required<BrainDataProps> {
  const isSurface = hasSurfaces(view)
  const { meshes, fiducials } = useCatalog()
  const [background] = useShared(isSurface ? SurfaceContext : VolumeContext)
  const [overlays] = useShared(OverlaysContext)
  const [regions] = useShared(RegionsContext)
  const [surfaceType] = useShared(SurfaceTypeContext)
  // The last ones are on top
  const images = useMemo(
    (): BrainImage[] =>
      [
        ...(background ? [background] : []),
        ...[...overlays].reverse(),
        ...[...regions].reverse()
      ]
        .filter(({ visible }) => visible)
        .map(({ image }) => image),
    [background, overlays, regions]
  )
  const shownMeshes = useMemo(
    () =>
      isSurface
        ? (['L', 'R'] as const)
            .map((hemisphere) => findSurface(meshes, surfaceType, hemisphere))
            .filter((mesh) => mesh !== undefined)
        : noMeshes,
    [isSurface, meshes, surfaceType]
  )
  return { images, meshes: shownMeshes, fiducials }
}
