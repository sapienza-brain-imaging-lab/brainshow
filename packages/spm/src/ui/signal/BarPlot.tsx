import { useState } from 'react'
import type { Response } from '#/signal'
import { createScale, fontSize, getTextWidth, textStyle } from './drawing'
import {
  getValueTicks,
  PlotArea,
  type PlotProps,
  PlotTooltip,
  ValueAxis
} from './Plot'

type BarPlotProps = PlotProps & {
  responses: Response[]
  /** Below the bars, when there is no legend */
  showNames: boolean
}

const maxBarWidth = 90
/** Of the names that are longer than the space of their bar */
const angle = 30
const slope = Math.sin((angle * Math.PI) / 180)

/** The mean response to each condition, with its standard error */
export const BarPlot = ({
  responses,
  showNames,
  getConditionColor,
  svgRef
}: BarPlotProps) => {
  const [pointed, setPointed] = useState<string>()
  return (
    <PlotArea>
      {(size) => {
        const { width, height } = size
        const left = 52
        const right = width - 16
        const slot = (right - left) / Math.max(1, responses.length)
        const longest = Math.max(
          0,
          ...responses.map(({ condition }) => getTextWidth(condition))
        )
        const isSloping = longest > slot - 8
        const namesHeight = !showNames
          ? 0
          : isSloping
            ? Math.min(longest * slope + fontSize, height * 0.4)
            : fontSize + 4
        const top = 10
        const bottom = Math.max(top + 1, height - 10 - namesHeight)
        // Zero is where bars start
        const min = Math.min(0, ...responses.map((r) => r.mean - r.error))
        const max = Math.max(0, ...responses.map((r) => r.mean + r.error))
        const margin = (max - min || 1) * 0.05
        const range = [
          min < 0 ? min - margin : 0,
          max > 0 || min === 0 ? max + margin : 0
        ] as const
        const scale = createScale(range, [bottom, top])
        const barWidth = Math.min(slot * 0.8, maxBarWidth)
        const bars = responses.map((response, i) => ({
          ...response,
          center: left + (i + 0.5) * slot
        }))
        const current = bars.find(({ condition }) => condition === pointed)
        return (
          <>
            <svg
              ref={svgRef}
              width={width}
              height={height}
              style={{ display: 'block' }}
              role="img"
              aria-label={responses
                .map(
                  ({ condition, mean, error }) =>
                    `${condition}: ${mean.toFixed(2)} ± ${error.toFixed(2)}`
                )
                .join(', ')}
              onPointerLeave={() => setPointed(undefined)}
            >
              <ValueAxis
                ticks={getValueTicks(range, bottom - top)}
                scale={scale}
                left={left}
                right={right}
              />
              {bars.map(({ condition, mean, error, center }) => (
                <g key={condition} stroke="currentColor">
                  <rect
                    x={center - barWidth / 2}
                    width={barWidth}
                    y={Math.min(scale(0), scale(mean))}
                    height={Math.abs(scale(mean) - scale(0))}
                    fill={getConditionColor(condition)}
                    fillOpacity={condition === pointed ? 0.85 : 0.6}
                    stroke="none"
                  />
                  <line
                    x1={center}
                    x2={center}
                    y1={scale(mean - error)}
                    y2={scale(mean + error)}
                  />
                  {[mean - error, mean + error].map((end) => (
                    <line
                      key={end}
                      x1={center - 5}
                      x2={center + 5}
                      y1={scale(end)}
                      y2={scale(end)}
                    />
                  ))}
                  {showNames && (
                    <text
                      fill="currentColor"
                      stroke="none"
                      {...textStyle}
                      textAnchor={isSloping ? 'end' : 'middle'}
                      transform={
                        isSloping
                          ? `translate(${center + 4}, ${bottom + fontSize}) rotate(-${angle})`
                          : `translate(${center}, ${bottom + fontSize + 4})`
                      }
                    >
                      {condition}
                    </text>
                  )}
                </g>
              ))}
              <line
                x1={left}
                x2={right}
                y1={scale(0)}
                y2={scale(0)}
                stroke="currentColor"
              />
              <g data-screen-only>
                {bars.map(({ condition, center }) => (
                  <rect
                    key={condition}
                    x={center - slot / 2}
                    width={slot}
                    y={0}
                    height={height}
                    fill="transparent"
                    onPointerEnter={() => setPointed(condition)}
                  />
                ))}
              </g>
            </svg>
            {current && (
              <PlotTooltip
                {...size}
                x={current.center}
                y={scale(current.mean)}
                lines={[
                  current.condition,
                  `Mean: ${current.mean.toFixed(3)}%`,
                  `Standard error: ${current.error.toFixed(3)}%`
                ]}
              />
            )}
          </>
        )
      }}
    </PlotArea>
  )
}
