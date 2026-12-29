import { getTicks } from '@brainshow/view/ui'
import { Group, Text } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { useId } from 'react'
import type { DesignEvent } from '../client/events'
import type { DesignColumn } from './design'

type ColumnPlotProps = {
  columns: (DesignColumn & { color: string })[]
  events: DesignEvent[]
  getEventColor: (condition: string) => string
  /** In seconds */
  repetitionTime: number
  /** The first volume that is shown, and the one after the last */
  rows: readonly [number, number]
}

const height = 150
const eventsHeight = 10
const left = 54

/** Some columns of a design over time, above the events */
export const ColumnPlot = ({
  columns,
  events,
  getEventColor,
  repetitionTime,
  rows: [start, end]
}: ColumnPlotProps) => {
  const { ref, width } = useElementSize()
  const clipId = useId()
  const isSingle = columns.length === 1
  // Different units cannot have the same axis
  const getValue = ({ values, max }: DesignColumn, row: number) =>
    isSingle ? values[row]! : values[row]! / (max || 1)
  const first = Math.max(0, Math.floor(start) - 1)
  const lines = columns.map((column) => ({
    ...column,
    points: column.values
      .slice(first, Math.ceil(end) + 1)
      .map((_, i) => [first + i, getValue(column, first + i)] as const)
  }))
  // The same for all the rows, so that small values never look large
  const all = columns.flatMap((column) =>
    column.values.map((_, row) => getValue(column, row))
  )
  const min = all.reduce((a, b) => Math.min(a, b), 0)
  const max = all.reduce((a, b) => Math.max(a, b), 0)
  const top = 8
  const bottom = height - eventsHeight - 24
  const right = Math.max(left + 1, width - 8)
  const x = (row: number) =>
    left + ((row - start) / (end - start || 1)) * (right - left)
  const y = (value: number) =>
    bottom - ((value - min) / (max - min || 1)) * (bottom - top)
  const text = { fontSize: 11, fill: 'currentColor' }
  return (
    <div>
      <Group gap="md" pl={left} mt="xs">
        {columns.map(({ name, color }) => (
          <Group key={name} gap={6} wrap="nowrap">
            <span style={{ width: 14, height: 3, background: color }} />
            <Text size="xs">{name}</Text>
          </Group>
        ))}
        {!isSingle && (
          <Text size="xs" c="dimmed">
            Each one is divided by its largest value
          </Text>
        )}
      </Group>
      <div ref={ref} style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Over time: ${columns.map(({ name }) => name).join(', ')}`}
            style={{ display: 'block' }}
          >
            {getTicks(min, max, 4).map(({ value, label }) => (
              <g key={value}>
                <line
                  x1={left}
                  x2={right}
                  y1={y(value)}
                  y2={y(value)}
                  stroke="currentColor"
                  strokeOpacity={Math.abs(value) < 1e-9 ? 0.5 : 0.12}
                />
                <text
                  x={left - 6}
                  y={y(value)}
                  dy="0.35em"
                  textAnchor="end"
                  {...text}
                >
                  {label}
                </text>
              </g>
            ))}
            <clipPath id={clipId}>
              <rect x={left} width={right - left} height={height} />
            </clipPath>
            <g clipPath={`url(#${clipId})`}>
              {lines.map(({ name, color, points }) => (
                <polyline
                  key={name}
                  // Values are in the middle of their row
                  points={points
                    .map(
                      ([row, value]) =>
                        `${x(row + 0.5).toFixed(1)},${y(value).toFixed(1)}`
                    )
                    .join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={1.5}
                  strokeLinejoin="round"
                />
              ))}
              {events.map(({ condition, onset, duration }) => (
                <rect
                  key={`${condition} ${onset}`}
                  x={x(onset / repetitionTime)}
                  width={Math.max(
                    1,
                    x((onset + duration) / repetitionTime) -
                      x(onset / repetitionTime)
                  )}
                  y={bottom + 4}
                  height={eventsHeight}
                  fill={getEventColor(condition)}
                >
                  <title>{condition}</title>
                </rect>
              ))}
            </g>
            {getTicks(
              start * repetitionTime,
              end * repetitionTime,
              (right - left) / 70
            ).map(({ value, label }) => (
              <text
                key={value}
                x={x(value / repetitionTime)}
                y={height - 1}
                textAnchor="middle"
                {...text}
              >
                {label} s
              </text>
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}

export const formatTime = (seconds: number) => `${Number(seconds.toFixed(1))} s`
