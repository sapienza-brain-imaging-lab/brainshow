import { ActionIcon, Box, Paper, Text, Tooltip } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { IconZoomReset } from '@tabler/icons-react'
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import {
  canZoom,
  getCellSize,
  initialView,
  limitView,
  type MatrixView,
  numberHeight,
  zoomView
} from './zoom'

export type MatrixColumn = {
  name: string
  shortName: string
  block?: string
  /** Of the columns that are selected */
  color?: string
}

type MatrixProps = {
  /** What it is, for screen readers */
  label: string
  columns: MatrixColumn[]
  numRows: number
  height: number
  /** From 0, black, to 1, white */
  getShade: (row: number, column: number) => number
  /** Shown in the cells, if they are large enough */
  getNumber: (row: number, column: number) => string
  /** In pixels */
  numberWidth: number
  /** Next to the rows between two of them */
  getTicks: (start: number, end: number) => { row: number; label: string }[]
  ticksWidth: number
  /** Rows with a line above them */
  separators?: number[]
  getDetails: (row: number, column: number) => string[]
  onColumn?: (column: number) => void
  /** Called when other rows are shown, with the first one and the one after the last */
  onRows?: (start: number, end: number) => void
}

const fontSize = 11
const blockHeight = 20
/** Shorter movements are clicks */
const minDrag = 4

const estimateWidth = (text: string) => text.length * 6.5 + 12

/**
 * A matrix in gray levels, which fills the width of its container. The wheel
 * enlarges its rows, until the numbers can be read; dragging moves it, and a double
 * click shows everything again.
 */
export const Matrix = ({
  label,
  columns,
  numRows,
  height,
  getShade,
  getNumber,
  numberWidth,
  getTicks,
  ticksWidth,
  separators = [],
  getDetails,
  onColumn,
  onRows
}: MatrixProps) => {
  const { ref: containerRef, width: fullWidth } = useElementSize()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const [requested, setView] = useState(initialView)
  const [pointer, setPointer] = useState<{ x: number; y: number }>()
  const drag = useRef<{
    x: number
    y: number
    view: MatrixView
    moved: boolean
  }>(undefined)

  const hasBlocks = columns.some(({ block }) => block)
  const namesHeight = Math.min(
    110,
    Math.max(...columns.map(({ shortName }) => estimateWidth(shortName)))
  )
  const bodyHeight = height - namesHeight - (hasBlocks ? blockHeight : 0)
  const width = Math.max(0, fullWidth - ticksWidth)
  const size = {
    numRows,
    numColumns: columns.length,
    width,
    height: bodyHeight,
    numberWidth
  }
  const view = limitView(size, requested)
  const { rowHeight, columnWidth } = getCellSize(size, view.scale)
  const start = view.top
  const end = Math.min(numRows, view.top + bodyHeight / rowHeight)
  const isWhole = view.scale === 1 && view.left === 0
  const change = (view: MatrixView) => {
    setView(view)
    onRows?.(view.top, Math.min(numRows, view.top + numRows / view.scale))
  }

  // React cannot prevent the page from scrolling
  const onWheel = useRef<(event: WheelEvent) => void>(undefined)
  onWheel.current = (event) => {
    const { left, top } = areaRef.current!.getBoundingClientRect()
    const isSideways = Math.abs(event.deltaX) > Math.abs(event.deltaY)
    // Lines, in some browsers, instead of pixels
    const unit = event.deltaMode === 0 ? 1 : 16
    const next = isSideways
      ? limitView(size, { ...view, left: view.left + event.deltaX * unit })
      : zoomView(size, view, Math.exp(-event.deltaY * unit * 0.004), {
          x: event.clientX - left,
          y: event.clientY - top
        })
    // Otherwise the page scrolls
    if (next.scale === view.scale && next.left === view.left) return
    event.preventDefault()
    change(next)
  }
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    const listener = (event: WheelEvent) => onWheel.current!(event)
    area.addEventListener('wheel', listener, { passive: false })
    return () => area.removeEventListener('wheel', listener)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || width === 0) return
    const ratio = window.devicePixelRatio
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(bodyHeight * ratio)
    const context = canvas.getContext('2d')!
    const firstColumn = Math.floor(view.left / columnWidth)
    const lastColumn = Math.min(
      columns.length,
      Math.ceil((view.left + width) / columnWidth)
    )

    // A pixel for each column, and then its width. Rows that are smaller than a
    // pixel are averaged
    const pixels = new ImageData(lastColumn - firstColumn, canvas.height)
    for (let y = 0; y < canvas.height; y++) {
      const first = Math.min(
        numRows - 1,
        Math.floor(view.top + y / ratio / rowHeight)
      )
      const next = Math.floor(view.top + (y + 1) / ratio / rowHeight)
      const last = Math.min(numRows, Math.max(first + 1, next))
      for (let column = firstColumn; column < lastColumn; column++) {
        let sum = 0
        for (let row = first; row < last; row++) sum += getShade(row, column)
        const gray = (255 * sum) / (last - first)
        const i = 4 * (y * pixels.width + column - firstColumn)
        pixels.data.set([gray, gray, gray, 255], i)
      }
    }
    const small = new OffscreenCanvas(pixels.width, pixels.height)
    small.getContext('2d')!.putImageData(pixels, 0, 0)
    context.imageSmoothingEnabled = false
    context.drawImage(
      small,
      (firstColumn * columnWidth - view.left) * ratio,
      0,
      pixels.width * columnWidth * ratio,
      canvas.height
    )

    context.scale(ratio, ratio)
    const firstRow = Math.floor(view.top)
    const lastRow = Math.min(
      numRows,
      Math.ceil(view.top + bodyHeight / rowHeight)
    )
    const line = (x: number, y: number, w: number, h: number) =>
      context.fillRect(x, y, w, h)
    context.fillStyle = 'rgba(0, 0, 0, 0.25)'
    for (let column = firstColumn + 1; column < lastColumn; column++)
      line(column * columnWidth - view.left, 0, 1, bodyHeight)
    if (rowHeight >= 8)
      for (let row = firstRow; row < lastRow; row++)
        line(0, (row - view.top) * rowHeight, width, 1)
    context.fillStyle = '#4dabf7'
    for (const row of separators)
      line(0, (row - view.top) * rowHeight - 0.5, width, 1.5)

    if (rowHeight < numberHeight || columnWidth < numberWidth) return
    context.font = `${fontSize}px ${getComputedStyle(canvas).fontFamily}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    for (let row = firstRow; row < lastRow; row++)
      for (let column = firstColumn; column < lastColumn; column++) {
        context.fillStyle = getShade(row, column) > 0.45 ? 'black' : 'white'
        context.fillText(
          getNumber(row, column),
          (column + 0.5) * columnWidth - view.left,
          (row + 0.5 - view.top) * rowHeight
        )
      }
  })

  const getCell = (point: { x: number; y: number }) => {
    const row = Math.floor(view.top + point.y / rowHeight)
    const column = Math.floor((view.left + point.x) / columnWidth)
    return row < numRows && column < columns.length
      ? { row, column }
      : undefined
  }
  const pointed = pointer && getCell(pointer)
  const getPoint = (event: PointerEvent) => {
    const { left, top } = areaRef.current!.getBoundingClientRect()
    return { x: event.clientX - left, y: event.clientY - top }
  }

  const blockStarts = columns.flatMap(({ block }, i) =>
    i === 0 || block !== columns[i - 1]!.block ? [i] : []
  )
  const x = (column: number) => column * columnWidth - view.left

  return (
    <Box ref={containerRef} pos="relative" h={height} fz={fontSize}>
      <Box
        pos="absolute"
        left={ticksWidth}
        right={0}
        top={0}
        h={height - bodyHeight}
        style={{ overflow: 'hidden' }}
      >
        {blockStarts.map((first, i) => {
          const { block } = columns[first]!
          const last = blockStarts[i + 1] ?? columns.length
          // Its name is visible until the end of the block
          const from = Math.max(0, x(first))
          const to = Math.min(width, x(last))
          return (
            block &&
            to > from && (
              <Text
                key={first}
                pos="absolute"
                left={from + 1}
                w={to - from - 2}
                h={blockHeight - 3}
                lh={`${blockHeight - 4}px`}
                fz={fontSize}
                fw={600}
                ta="center"
                truncate
                title={block}
                style={{ borderBottom: '2px solid currentColor' }}
              >
                {block}
              </Text>
            )
          )
        })}
        {columns.map(({ name, shortName, color }, column) => {
          const isHorizontal = estimateWidth(shortName) <= columnWidth
          return (
            x(column) < width &&
            x(column + 1) > 0 && (
              <Box
                // biome-ignore lint/suspicious/noArrayIndexKey: names can be repeated
                key={column}
                component={onColumn ? 'button' : 'div'}
                type={onColumn && 'button'}
                aria-pressed={onColumn && !!color}
                aria-label={name}
                title={name}
                onClick={onColumn && (() => onColumn(column))}
                pos="absolute"
                left={x(column)}
                w={columnWidth}
                bottom={0}
                h={namesHeight}
                p={0}
                bd={0}
                c="inherit"
                fz="inherit"
                bg={
                  pointed?.column === column
                    ? 'var(--mantine-color-default-hover)'
                    : 'transparent'
                }
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  cursor: onColumn && 'pointer',
                  fontFamily: 'inherit',
                  boxShadow: color && `inset 0 -4px ${color}`
                }}
              >
                <span
                  style={{
                    writingMode: isHorizontal ? undefined : 'vertical-rl',
                    // From bottom to top
                    transform: isHorizontal ? undefined : 'rotate(180deg)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxHeight: namesHeight,
                    padding: isHorizontal ? '0 0 6px' : '6px 0 0'
                  }}
                >
                  {shortName}
                </span>
              </Box>
            )
          )
        })}
      </Box>
      <Box
        pos="absolute"
        left={0}
        top={height - bodyHeight}
        w={ticksWidth}
        h={bodyHeight}
      >
        {getTicks(start, end).map(({ row, label }) => (
          <Text
            key={row}
            pos="absolute"
            right={6}
            top={(row - view.top) * rowHeight}
            maw={ticksWidth - 6}
            truncate
            fz={fontSize}
            lh={1}
            fw={pointed?.row === Math.floor(row) ? 700 : undefined}
            style={{ transform: 'translateY(-50%)' }}
          >
            {label}
          </Text>
        ))}
      </Box>
      <Box
        ref={areaRef}
        pos="absolute"
        left={ticksWidth}
        top={height - bodyHeight}
        w={width}
        h={bodyHeight}
        style={{
          overflow: 'hidden',
          userSelect: 'none',
          cursor: onColumn && isWhole ? 'pointer' : 'grab'
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { ...getPoint(event), view, moved: false }
        }}
        onPointerMove={(event) => {
          const point = getPoint(event)
          setPointer(point)
          const from = drag.current
          if (!from) return
          const dx = point.x - from.x
          const dy = point.y - from.y
          from.moved ||= Math.hypot(dx, dy) >= minDrag
          if (from.moved)
            change(
              limitView(size, {
                ...from.view,
                left: from.view.left - dx,
                top: from.view.top - dy / rowHeight
              })
            )
        }}
        onPointerUp={(event) => {
          const cell = getCell(getPoint(event))
          if (drag.current?.moved === false && cell) onColumn?.(cell.column)
          drag.current = undefined
        }}
        onPointerCancel={() => {
          drag.current = undefined
        }}
        onPointerLeave={() => setPointer(undefined)}
        onDoubleClick={() => change(initialView)}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={label}
          style={{ display: 'block', width, height: bodyHeight }}
        />
        {pointed && (
          <>
            <div
              style={{
                position: 'absolute',
                pointerEvents: 'none',
                left: x(pointed.column),
                width: columnWidth,
                top: 0,
                bottom: 0,
                boxShadow: 'inset 0 0 0 1px #4dabf7'
              }}
            />
            <div
              style={{
                position: 'absolute',
                pointerEvents: 'none',
                left: 0,
                right: 0,
                top: (pointed.row - view.top) * rowHeight,
                height: Math.max(1, rowHeight),
                boxShadow: 'inset 0 0 0 1px #4dabf7'
              }}
            />
          </>
        )}
      </Box>
      {pointed && pointer && (
        <Paper
          withBorder
          shadow="md"
          px={8}
          py={4}
          pos="absolute"
          style={{
            zIndex: 1,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            top: Math.min(height - 90, height - bodyHeight + pointer.y + 14),
            ...(pointer.x < width / 2
              ? { left: ticksWidth + pointer.x + 14 }
              : { right: width - pointer.x + 14 })
          }}
        >
          {getDetails(pointed.row, pointed.column).map((line, i) => (
            <Text key={line} size="xs" fw={i === 0 ? 600 : undefined}>
              {line}
            </Text>
          ))}
        </Paper>
      )}
      {!isWhole && canZoom(size) && (
        <Tooltip label="Show everything">
          <ActionIcon
            pos="absolute"
            left={0}
            top={0}
            variant="subtle"
            color="gray"
            onClick={() => change(initialView)}
            aria-label="Show everything"
          >
            <IconZoomReset size={18} />
          </ActionIcon>
        </Tooltip>
      )}
    </Box>
  )
}
