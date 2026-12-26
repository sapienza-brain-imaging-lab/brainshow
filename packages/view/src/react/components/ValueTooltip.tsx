import type { BrainImageData } from '@brainshow/data'
import {
  OverlaysContext,
  RegionsContext,
  useLoadedImages,
  useShared
} from '@brainshow/data/react'
import {
  type CSSProperties,
  Fragment,
  useEffect,
  useMemo,
  useState
} from 'react'
import { createPortal } from 'react-dom'
import type { RestingPointer } from '#/view'
import { useBrainshowPanel } from './BrainshowPanel'

/**
 * Inside a Brainshow: what the overlays and the regions have under the mouse, when
 * it is still. Those that are hidden are dimmed.
 */
export const ValueTooltip = () => {
  const { panel } = useBrainshowPanel()
  const [pointer, setPointer] = useState<RestingPointer>()
  useEffect(() => {
    panel.rest.callback = setPointer
    return () => {
      panel.rest.callback = undefined
    }
  }, [panel])
  return pointer ? <Values pointer={pointer} /> : null
}

const Values = ({ pointer }: { pointer: RestingPointer }) => {
  const { panel, meshes = [], fiducials = [] } = useBrainshowPanel()
  const [overlays] = useShared(OverlaysContext)
  const [regions] = useShared(RegionsContext)
  const items = useMemo(() => [...overlays, ...regions], [overlays, regions])
  const images = useMemo(() => items.map(({ image }) => image), [items])
  // The panel only loads what it shows
  useLoadedImages(images, [...meshes, ...fiducials])
  const rows = items.flatMap(({ image, name, visible }, id) => {
    const data = image.getData()
    const text =
      data && describeValue(data, panel.getValues(image, pointer.xyz))
    return text === undefined ? [] : [{ id, name, visible, text }]
  })
  if (rows.length === 0) return null
  return createPortal(
    <div role="tooltip" style={{ ...style, ...getPlacement(pointer) }}>
      {rows.map(({ id, name, visible, text }) => (
        <Fragment key={id}>
          <span
            style={{ overflowWrap: 'anywhere', opacity: visible ? 1 : 0.6 }}
          >
            {name}
          </span>
          <strong style={{ opacity: visible ? 1 : 0.6 }}>{text}</strong>
        </Fragment>
      ))}
    </div>,
    document.body
  )
}

/**
 * The first value that is not missing or, in an atlas, that has a label: in
 * slices, an image can have a map for each hemisphere, besides its volume
 */
export function describeValue(
  { render, colormapLabel }: Pick<BrainImageData, 'render' | 'colormapLabel'>,
  values: number[]
) {
  if (render.atlas)
    return colormapLabel.labels.find(({ index }) => values.includes(index))
      ?.name
  const value = values.find((value) => !Number.isNaN(value))
  if (value === undefined) return
  return `${Math.abs(value) < 1000 ? Number(value.toPrecision(4)) : Math.round(value)}`
}

const style: CSSProperties = {
  position: 'fixed',
  zIndex: 1000,
  pointerEvents: 'none',
  display: 'grid',
  gridTemplateColumns: 'auto auto',
  columnGap: 12,
  maxWidth: 'min(420px, 50vw)',
  padding: '6px 10px',
  borderRadius: 4,
  background: 'rgb(30, 30, 30)',
  color: 'white',
  font: '12px/1.5 system-ui, Arial, Helvetica, sans-serif'
}

/** From the mouse, but not under it, towards the center of the window */
const getPlacement = ({ clientX, clientY }: RestingPointer): CSSProperties => ({
  ...(clientX < window.innerWidth / 2
    ? { left: clientX + 14 }
    : { right: window.innerWidth - clientX + 14 }),
  ...(clientY < window.innerHeight / 2
    ? { top: clientY + 14 }
    : { bottom: window.innerHeight - clientY + 14 })
})
