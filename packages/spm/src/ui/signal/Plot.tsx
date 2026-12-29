import { getTicks } from '@brainshow/view/ui'
import { Paper, Text } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import type { ReactNode, Ref } from 'react'
import { fontSize, getTextWidth, textStyle } from './drawing'

/** What all the plots need */
export type PlotProps = {
  svgRef: Ref<SVGSVGElement>
  /** The color of a condition, always the same */
  getConditionColor: (condition: string) => string
}

export type Size = { width: number; height: number }

type PlotAreaProps = {
  children: (size: Size) => ReactNode
}

/** Gives its size to the plot that fills it */
export const PlotArea = ({ children }: PlotAreaProps) => {
  const { ref, width, height } = useElementSize()
  return (
    <div
      ref={ref}
      style={{
        flex: 1,
        minHeight: 0,
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      {width > 0 && height > 0 && children({ width, height })}
    </div>
  )
}

export const getValueTicks = (
  [min, max]: readonly [number, number],
  height: number
) => getTicks(min, max, height / 40)

type ValueAxisProps = {
  ticks: ReturnType<typeof getTicks>
  scale: (value: number) => number
  left: number
  right: number
}

/** The values, with light lines across the plot */
export const ValueAxis = ({ ticks, scale, left, right }: ValueAxisProps) => (
  <g>
    {ticks.map(({ value, label }) => (
      <g key={value}>
        <line
          x1={left}
          x2={right}
          y1={scale(value)}
          y2={scale(value)}
          stroke="currentColor"
          strokeOpacity={0.12}
        />
        <text
          x={left - 6}
          y={scale(value)}
          dy="0.35em"
          textAnchor="end"
          fill="currentColor"
          {...textStyle}
        >
          {label}
        </text>
      </g>
    ))}
  </g>
)

type LegendProps = {
  conditions: string[]
  getConditionColor: (condition: string) => string
  /** As in the plot */
  opacity: number
  svgRef: Ref<SVGSVGElement>
}

const legendHeight = fontSize + 10

/** The colors of the conditions, in as many rows as they need */
export const Legend = ({
  conditions,
  getConditionColor,
  opacity,
  svgRef
}: LegendProps) => {
  const { ref, width } = useElementSize()
  let x = 0
  let row = 0
  let used = 0
  const items = conditions.map((condition) => {
    const itemWidth = getTextWidth(condition) + 34
    if (x > 0 && x + itemWidth > width) {
      x = 0
      row++
    }
    const item = { condition, x, y: row * legendHeight }
    x += itemWidth
    used = Math.max(used, x)
    return item
  })
  return (
    <div ref={ref} style={{ flex: 'none', textAlign: 'center' }}>
      <svg
        ref={svgRef}
        width={used}
        height={(row + 1) * legendHeight}
        style={{ display: 'block', margin: '0 auto' }}
        role="img"
        aria-label={`Conditions: ${conditions.join(', ')}`}
      >
        {items.map(({ condition, x, y }) => (
          <g key={condition} transform={`translate(${x}, ${y})`}>
            <rect
              x={4}
              y={5}
              width={12}
              height={12}
              fill={getConditionColor(condition)}
              fillOpacity={opacity}
            />
            <text x={21} y={15} fill="currentColor" {...textStyle}>
              {condition}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

type PlotTooltipProps = Size & { x: number; y: number; lines: string[] }

/** Next to a point of a plot, on the side where there is room */
export const PlotTooltip = ({ x, y, width, lines }: PlotTooltipProps) => (
  <Paper
    withBorder
    shadow="md"
    px={8}
    py={4}
    style={{
      position: 'absolute',
      top: Math.max(0, y - 20),
      ...(x < width / 2 ? { left: x + 12 } : { right: width - x + 12 }),
      pointerEvents: 'none',
      whiteSpace: 'nowrap'
    }}
  >
    {lines.map((line, i) => (
      <Text key={line} size="xs" fw={i === 0 ? 500 : undefined}>
        {line}
      </Text>
    ))}
  </Paper>
)
