import { SurfaceTypeContext, useShared } from '@brainshow/data/react'
import { type PropsWithChildren, type Ref, useImperativeHandle } from 'react'
import {
  type BrainSelectionProps,
  type BrainshowPanelController,
  BrainViewMode,
  isFlat,
  mirrorCamera,
  mirrorZoom
} from '#/view'
import {
  hasSurfaces,
  type UseSharedPositionOptions,
  useSharedPosition,
  useShownData
} from '../hooks/shared'
import { same, useViewSetting } from '../hooks/useViewSetting'
import {
  BrainshowPanel,
  type BrainshowViewProps,
  useBrainshowPanel
} from './BrainshowPanel'
import {
  CameraContext,
  SliceRollsContext,
  SliceZoomContext,
  SurfaceZoomContext
} from './contexts'
import { ValueTooltip } from './ValueTooltip'

export type BrainshowProps = BrainshowViewProps &
  BrainSelectionProps &
  UseSharedPositionOptions & {
    /** To do something with what is drawn, such as `getPicture()` */
    panelRef?: Ref<BrainshowPanelController>
  }

/**
 * Shows what the nearest contexts tell, from the point of view that they tell,
 * and changes them when the user moves something. When the mouse is still, a
 * tooltip has the values that are there. It must be in a CatalogProvider.
 */
export const Brainshow = ({
  view = BrainViewMode.Orthogonal,
  hover,
  panelRef,
  children,
  ...props
}: PropsWithChildren<BrainshowProps>) => {
  const data = useShownData(view)
  const { setLocation, ...position } = useSharedPosition({ hover })
  return (
    <BrainshowPanel
      {...data}
      {...position}
      setLocation={(location) => location && setLocation?.(location)}
      view={view}
      {...props}
    >
      <PanelRef panelRef={panelRef} />
      <ValueTooltip />
      {hasSurfaces(view) ? (
        <SurfaceSettings isRight={view === BrainViewMode.RightMesh} />
      ) : (
        <SliceSettings />
      )}
      {children}
    </BrainshowPanel>
  )
}

const PanelRef = ({ panelRef }: Pick<BrainshowProps, 'panelRef'>) => {
  const { panel } = useBrainshowPanel()
  useImperativeHandle(panelRef, () => panel, [panel])
  return null
}

const SurfaceSettings = ({ isRight }: { isRight: boolean }) => {
  const { panel } = useBrainshowPanel()
  const [camera, setCamera] = useShared(CameraContext)
  const [zoom, setZoom] = useShared(SurfaceZoomContext)
  const [surfaceType] = useShared(SurfaceTypeContext)
  const flat = isFlat(surfaceType)
  useViewSetting(
    panel.camera,
    flat ? ([0, 90, camera[2] ?? 0] as const) : camera,
    ([azimuth, elevation, roll]) =>
      setCamera(
        flat ? [camera[0], camera[1], roll] : [azimuth, elevation, roll]
      ),
    isRight ? mirrorCamera : same
  )
  useViewSetting(panel.zoom.meshes, zoom, setZoom, isRight ? mirrorZoom : same)
  return null
}

const SliceSettings = () => {
  const { panel } = useBrainshowPanel()
  useViewSetting(panel.sliceRolls, ...useShared(SliceRollsContext))
  useViewSetting(panel.zoom.slices, ...useShared(SliceZoomContext))
  return null
}
