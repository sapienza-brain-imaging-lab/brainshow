import { useState } from 'react'
import type { Response } from '#/signal'
import {
  backgroundColor,
  createScale,
  fontSize,
  getTextWidth,
  textStyle
} from './drawing'
import {
  getValueTicks,
  PlotArea,
  type PlotProps,
  PlotTooltip,
  ValueAxis
} from './Plot'

type BarPlotProps = PlotProps & {
  responses: Response[]
  /** Those of the conditions below the bars, when there is no legend */
  showNames: boolean
}

const maxBarWidth = 90
/** Of the names that are longer than the space of their bar */
const angle = 30
const slope = Math.sin((angle * Math.PI) / 180)

/** Between two groups, in bars */
const groupGap = 0.6

const getKey = ({ group, condition }: Response) =>
  group === undefined ? condition : `${group}, ${condition}`

/**
 * The mean response to each condition, with its standard error. Those of each group
 * of subjects are together, above its name.
 */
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
        const groups = [...new Set(responses.map(({ group }) => group))]
        const hasGroups = groups.some((group) => group !== undefined)
        const slot =
          (right - left) /
          Math.max(1, responses.length + (groups.length - 1) * groupGap)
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
        const groupsHeight = hasGroups ? fontSize + 8 : 0
        const top = 10
        const bottom = Math.max(
          top + 1,
          height - 10 - namesHeight - groupsHeight
        )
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
        const bars = groups
          .flatMap((group, groupIndex) =>
            responses
              .filter((response) => response.group === group)
              .map((response) => ({ ...response, groupIndex }))
          )
          .map((response, i) => ({
            ...response,
            key: getKey(response),
            center: left + (i + 0.5 + response.groupIndex * groupGap) * slot
          }))
        const current = bars.find(({ key }) => key === pointed)
        return (
          <>
            <svg
              ref={svgRef}
              width={width}
              height={height}
              style={{ display: 'block' }}
              role="img"
              aria-label={bars
                .map(
                  ({ key, mean, error }) =>
                    `${key}: ${mean.toFixed(2)} ± ${error.toFixed(2)}`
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
              {bars.map(({ key, condition, mean, error, center }) => (
                <g key={key} stroke="currentColor">
                  <rect
                    x={center - barWidth / 2}
                    width={barWidth}
                    y={Math.min(scale(0), scale(mean))}
                    height={Math.abs(scale(mean) - scale(0))}
                    fill={getConditionColor(condition)}
                    strokeWidth={key === pointed ? 2 : 1}
                  />
                  {/* It can also be seen on the light colors */}
                  {[
                    { stroke: backgroundColor, strokeWidth: 5 },
                    { strokeWidth: 1.5 }
                  ].map((line) => (
                    <path
                      key={line.strokeWidth}
                      {...line}
                      fill="none"
                      strokeLinecap="square"
                      d={`M${center} ${scale(mean - error)}V${scale(mean + error)}${[
                        mean - error,
                        mean + error
                      ]
                        .map((end) => `M${center - 5} ${scale(end)}h10`)
                        .join('')}`}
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
              {hasGroups &&
                groups.map((group) => {
                  const centers = bars
                    .filter((bar) => bar.group === group)
                    .map(({ center }) => center)
                  return (
                    <text
                      key={group}
                      x={(centers[0]! + centers.at(-1)!) / 2}
                      y={height - 8}
                      textAnchor="middle"
                      fill="currentColor"
                      {...textStyle}
                      fontWeight="bold"
                    >
                      {group}
                    </text>
                  )
                })}
              <line
                x1={left}
                x2={right}
                y1={scale(0)}
                y2={scale(0)}
                stroke="currentColor"
              />
              <g data-screen-only>
                {bars.map(({ key, center }) => (
                  <rect
                    key={key}
                    x={center - slot / 2}
                    width={slot}
                    y={0}
                    height={height}
                    fill="transparent"
                    onPointerEnter={() => setPointed(key)}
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
                  current.key,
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
