import type { BrainLocation, Hemisphere } from '@brainshow/data'
import { useEffect, useRef } from 'react'
import { useBrainshowPanel } from './BrainshowPanel'

const lateral: Record<Hemisphere, BrainLocation> = {
  L: [-1, 0, 0],
  R: [1, 0, 0]
}

/** In milliseconds */
const duration = 450
/** Regions that are only crossed by the pointer are not followed */
const delay = 120

export type ZoomResetProps = {
  /** Whenever it changes, the view goes back to the start */
  resets: number
}

/** Inside a BrainshowPanel: back to the original size, at each reset */
export const ZoomReset = ({ resets }: ZoomResetProps) => {
  const { panel } = useBrainshowPanel()
  const done = useRef(resets)
  useEffect(() => {
    if (resets === done.current) return
    done.current = resets
    panel.resetZoom()
  }, [panel, resets])
  return null
}

export type SurfaceCameraProps = {
  /** The one that is shown; both, if missing */
  hemisphere?: Hemisphere
  /** What the region to be shown faces: see useRegionDirection() */
  direction?: BrainLocation
  /** Whenever it changes, the view goes back to the start */
  resets?: number
}

/**
 * Inside a BrainshowPanel: looks at the lateral side of the surface, then turns it
 * so that a region can be seen. Users can also rotate it.
 */
export const SurfaceCamera = ({
  hemisphere,
  direction,
  resets = 0
}: SurfaceCameraProps) => {
  const { panel } = useBrainshowPanel()
  const isFirst = useRef(true)
  const done = useRef(resets)
  useEffect(() => {
    if (resets === done.current) return
    done.current = resets
    panel.resetZoom()
    panel.lookFrom(lateral[hemisphere ?? 'L'], duration)
  }, [panel, resets, hemisphere])
  useEffect(() => {
    if (hemisphere) panel.lookFrom(lateral[hemisphere])
    else if (isFirst.current) panel.lookFrom(lateral.L)
    isFirst.current = false
  }, [panel, hemisphere])
  // The content matters: the array also changes when the images are updated
  const [x, y, z] = direction ?? []
  useEffect(() => {
    if (x === undefined || y === undefined || z === undefined) return
    const timer = setTimeout(
      () => panel.turnTowards([x, y, z], duration),
      delay
    )
    return () => clearTimeout(timer)
  }, [panel, x, y, z])
  return null
}
