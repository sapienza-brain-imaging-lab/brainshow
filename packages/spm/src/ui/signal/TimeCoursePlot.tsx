import { getTicks } from '@brainshow/view/ui'
import { type PointerEvent, useId, useState } from 'react'
import type { Trial } from '#/signal'
import { createScale, fontSize, textStyle } from './drawing'
import {
  getValueTicks,
  PlotArea,
  type PlotProps,
  PlotTooltip,
  ValueAxis
} from './Plot'

type TimeCoursePlotProps = PlotProps & {
  /** One for each volume */
  values: number[]
  /** In seconds */
  repetitionTime: number
  trials: Trial[]
}

type Interval = readonly [number, number]

/** Of the trials, behind the signal */
export const trialOpacity = 0.55

/** Shorter movements are clicks */
const minDrag = 5

/**
 * The signal over time, above the trials of each condition. Dragging enlarges an
 * interval, and a double click shows everything again.
 */
export const TimeCoursePlot = ({
  values,
  repetitionTime,
  trials,
  getConditionColor,
  svgRef
}: TimeCoursePlotProps) => {
  const clipId = useId()
  const [zoom, setZoom] = useState<Interval>()
  const [pointed, setPointed] = useState<number>()
  /** In pixels, while dragging */
  const [drag, setDrag] = useState<Interval>()
  return (
    <PlotArea>
      {(size) => {
        const { width, height } = size
        const left = 52
        const right = Math.max(left + 1, width - 16)
        const top = 10
        const bottom = Math.max(top + 1, height - 2 * fontSize - 14)
        const end = (values.length - 1) * repetitionTime
        const interval = zoom ?? ([0, end] as const)
        const x = createScale(interval, [left, right])
        const toTime = createScale([left, right], [...interval])
        const min = Math.min(...values)
        const max = Math.max(...values)
        const margin = (max - min || 1) * 0.05
        const range = [min - margin, max + margin] as const
        const y = createScale(range, [bottom, top])
        const getX = (event: PointerEvent<SVGSVGElement>) => {
          const { left: start } = event.currentTarget.getBoundingClientRect()
          return Math.min(right, Math.max(left, event.clientX - start))
        }
        const time = pointed === undefined ? 0 : pointed * repetitionTime
        const current = trials.filter(
          ({ onset, duration }) => time >= onset && time < onset + duration
        )
        return (
          <>
            <svg
              ref={svgRef}
              width={width}
              height={height}
              style={{
                display: 'block',
                cursor: 'crosshair',
                touchAction: 'none',
                userSelect: 'none'
              }}
              role="img"
              aria-label={`Signal of ${values.length} volumes`}
              onPointerDown={(event) => {
                if (event.button !== 0) return
                event.currentTarget.setPointerCapture(event.pointerId)
                setDrag([getX(event), getX(event)])
              }}
              onPointerMove={(event) => {
                const position = getX(event)
                const volume = Math.round(toTime(position) / repetitionTime)
                setPointed(Math.min(values.length - 1, Math.max(0, volume)))
                if (drag) setDrag([drag[0], position])
              }}
              onPointerUp={() => {
                if (drag && Math.abs(drag[1] - drag[0]) >= minDrag) {
                  const [a, b] = drag.map(toTime).sort((a, b) => a - b)
                  // At least two volumes
                  if (b! - a! > 2 * repetitionTime) setZoom([a!, b!])
                }
                setDrag(undefined)
              }}
              onPointerCancel={() => setDrag(undefined)}
              onPointerLeave={() => setPointed(undefined)}
              onDoubleClick={() => setZoom(undefined)}
            >
              <clipPath id={clipId}>
                <rect
                  x={left}
                  y={top}
                  width={right - left}
                  height={bottom - top}
                />
              </clipPath>
              <g clipPath={`url(#${clipId})`}>
                {trials.map(({ condition, onset, duration }) => (
                  <rect
                    key={`${condition} ${onset}`}
                    x={x(onset)}
                    // Those without a duration are lines
                    width={Math.max(1, x(onset + duration) - x(onset))}
                    y={top}
                    height={bottom - top}
                    fill={getConditionColor(condition)}
                    fillOpacity={trialOpacity}
                  />
                ))}
              </g>
              <ValueAxis
                ticks={getValueTicks(range, bottom - top)}
                scale={y}
                left={left}
                right={right}
              />
              <polyline
                clipPath={`url(#${clipId})`}
                points={values
                  .map(
                    (value, i) =>
                      `${x(i * repetitionTime).toFixed(1)},${y(value).toFixed(1)}`
                  )
                  .join(' ')}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
              />
              <line
                x1={left}
                x2={right}
                y1={bottom}
                y2={bottom}
                stroke="currentColor"
              />
              {getTicks(...interval, (right - left) / 80).map(
                ({ value, label }) => (
                  <text
                    key={value}
                    x={x(value)}
                    y={bottom + fontSize + 4}
                    textAnchor="middle"
                    fill="currentColor"
                    {...textStyle}
                  >
                    {label}
                  </text>
                )
              )}
              <text
                x={(left + right) / 2}
                y={bottom + 2 * fontSize + 8}
                textAnchor="middle"
                fill="currentColor"
                {...textStyle}
              >
                Time (s)
              </text>
              <g data-screen-only>
                {drag && (
                  <rect
                    x={Math.min(...drag)}
                    width={Math.abs(drag[1] - drag[0])}
                    y={top}
                    height={bottom - top}
                    fill="currentColor"
                    fillOpacity={0.25}
                  />
                )}
                {pointed !== undefined && (
                  <>
                    <line
                      x1={x(time)}
                      x2={x(time)}
                      y1={top}
                      y2={bottom}
                      stroke="currentColor"
                      strokeOpacity={0.6}
                    />
                    <circle
                      cx={x(time)}
                      cy={y(values[pointed]!)}
                      r={4}
                      fill="currentColor"
                    />
                  </>
                )}
              </g>
            </svg>
            {pointed !== undefined && !drag && (
              <PlotTooltip
                {...size}
                x={x(time)}
                y={y(values[pointed]!)}
                lines={[
                  `${values[pointed]!.toFixed(3)}%`,
                  `${time.toFixed(1)} s, volume ${pointed + 1}`,
                  ...new Set(current.map(({ condition }) => condition))
                ]}
              />
            )}
          </>
        )
      }}
    </PlotArea>
  )
}
