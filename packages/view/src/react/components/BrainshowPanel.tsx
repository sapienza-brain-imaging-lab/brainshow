import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  type BrainDataProps,
  type BrainHoverProps,
  type BrainLocationProps,
  type BrainSelectionProps,
  type BrainshowPanelController,
  type BrainshowRenderProps,
  type BrainViewProps,
  brainshowPanelController
} from '#/view'
import { useLoadData } from '../hooks'
import { BrainshowCanvas, type BrainshowCanvasProps } from './BrainshowCanvas'

export type BrainshowViewProps = BrainViewProps &
  Omit<BrainshowCanvasProps, 'visible'>
export type BrainshowPanelProps = BrainDataProps &
  BrainshowViewProps &
  BrainLocationProps &
  BrainHoverProps &
  BrainSelectionProps

export type BrainshowPanelContext = BrainshowRenderProps & {
  panel: BrainshowPanelController
}

const brainshowContext = createContext<BrainshowPanelContext | undefined>(
  undefined
)

const PanelRenderer = ({ context }: { context: BrainshowPanelContext }) => {
  context.panel.render(context)
  return null
}

export const BrainshowPanel = ({
  images,
  meshes,
  fiducials,
  location,
  setLocation,
  hoverLocation,
  setHoverLocation,
  onSelect,
  view,
  layout,
  meshThicknessOn2D,
  meshColor,
  vividMeshes,
  children,
  ...canvasProps
}: PropsWithChildren<BrainshowPanelProps>) => {
  const { panel, canvasRef } = useAttachPanelToCanvas()

  const renderData = useLoadData(
    {
      images,
      meshes,
      fiducials
    },
    {
      view,
      meshThicknessOn2D
    }
  )

  const contextProps = useMemo(
    () => ({
      panel,
      ...renderData,
      location,
      setLocation,
      hoverLocation,
      setHoverLocation,
      onSelect,
      view,
      layout,
      meshThicknessOn2D,
      meshColor,
      vividMeshes
    }),
    [
      panel,
      renderData,
      location,
      setLocation,
      hoverLocation,
      setHoverLocation,
      onSelect,
      view,
      layout,
      meshThicknessOn2D,
      meshColor,
      vividMeshes
    ]
  )

  const visible =
    !!panel && (renderData.volumes.length > 0 || renderData.meshes.length > 0)

  return (
    <BrainshowCanvas ref={canvasRef} {...canvasProps} visible={visible}>
      {!!panel && (
        <PanelRenderer context={contextProps as BrainshowPanelContext} />
      )}
      {/* After it, so that they find what is shown now */}
      {!!panel && children && (
        <brainshowContext.Provider
          value={contextProps as BrainshowPanelContext}
        >
          {children}
        </brainshowContext.Provider>
      )}
    </BrainshowCanvas>
  )
}

function useAttachPanelToCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [panel, setPanel] = useState<BrainshowPanelController>()

  useEffect(() => {
    const canvas = canvasRef.current!
    const panel = brainshowPanelController()
    let isMounted = true
    // In strict mode, React runs this effect twice. Waiting avoids that two
    // panels use the same canvas: the first one would erase the other's scene
    Promise.resolve()
      .then(() => (isMounted ? panel.attach(canvas) : undefined))
      .then(() => {
        if (isMounted) setPanel(panel)
      })
    return () => {
      isMounted = false
      panel.cleanup()
    }
  }, [])

  return { panel, canvasRef }
}

export function useBrainshowPanel() {
  const panel = useContext(brainshowContext)
  if (!panel)
    throw new Error(
      "The 'useBrainshowPanel' hook must be called inside a child of a 'BrainshowPanel' component"
    )
  return panel
}
