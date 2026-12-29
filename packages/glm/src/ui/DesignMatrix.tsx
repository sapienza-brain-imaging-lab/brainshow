import { getCategoryColor, getStep, getTicks } from '@brainshow/view/ui'
import { useMemo, useState } from 'react'
import { getDesignEvents } from '../client/events'
import type { GlmContents } from '../types'
import { ColumnPlot, formatTime } from './ColumnPlot'
import {
  formatCell,
  formatNumber,
  getCorrelation,
  getCosine,
  getDesignColumns,
  getRuns
} from './design'
import { Matrix } from './Matrix'

type DesignProps = {
  glm: GlmContents
  /** One of those of the model: the first row has the names of the columns */
  design: string[][]
  height: number
}

const useDesignColumns = ({ design, glm: { rows } }: DesignProps) =>
  useMemo(() => getDesignColumns(design, rows), [design, rows])

/**
 * The design matrix in gray levels, as in SPM: zero is gray, and the largest absolute
 * value of each column is white or black. For subjects, a click on a column shows
 * it over time.
 */
export const DesignMatrix = (props: DesignProps) => {
  const { glm, height } = props
  const columns = useDesignColumns(props)
  const { info, rows: subjects } = glm
  const numRows = columns[0]?.values.length ?? 0
  const repetitionTime = Number(info?.RepetitionTime) || undefined
  const runs = useMemo(() => getRuns(info?.Runs), [info])
  const events = useMemo(
    () => (glm.events ? getDesignEvents(glm.events) : []),
    [glm.events]
  )
  const [selected, setSelected] = useState<number[]>([])
  const [shownRows, setShownRows] = useState<readonly [number, number]>()
  if (numRows === 0) return null

  const conditions = [
    ...new Set(events.map(({ condition }) => condition))
  ].sort()
  const others = selected.filter(
    (column) => !conditions.includes(columns[column]!.name)
  )
  /** Those of the conditions are the same as in their other plots */
  const getColor = (column: number) => {
    const { name } = columns[column]!
    return getCategoryColor(
      conditions.includes(name)
        ? conditions.indexOf(name)
        : conditions.length + others.indexOf(column)
    )
  }
  const getRowTicks = (start: number, end: number) => {
    if (repetitionTime)
      return getTicks(start * repetitionTime, end * repetitionTime, 12).map(
        ({ value, label }) => ({
          // In the middle of its row
          row: value / repetitionTime + 0.5,
          label: `${label} s`
        })
      )
    const step = Math.max(1, Math.ceil(getStep(end - start, 35)))
    return Array.from({ length: numRows }, (_, row) => row)
      .filter((row) => row % step === 0 && row + 0.5 >= start && row < end)
      .map((row) => ({
        row: row + 0.5,
        label: (step === 1 && subjects?.[row + 1]?.[0]) || `${row + 1}`
      }))
  }
  const getRowDetails = (row: number) => {
    if (!repetitionTime)
      return subjects
        ? [(subjects[row + 1] ?? []).join(', ')]
        : [`Row ${row + 1}`]
    const time = row * repetitionTime
    const run = runs.findIndex(({ start, end }) => row >= start && row < end)
    const current = events
      .filter(({ onset, duration }) => time >= onset && time < onset + duration)
      .map(({ condition }) => condition)
    return [
      `${formatTime(time)}, volume ${row + 1}`,
      ...(runs.length > 1 && run >= 0
        ? [
            `Run ${run + 1}: ${formatTime(time - runs[run]!.start * repetitionTime)}`
          ]
        : []),
      ...(current.length > 0
        ? [`Event: ${[...new Set(current)].join(', ')}`]
        : [])
    ]
  }
  return (
    <>
      <Matrix
        label={`Design matrix with ${numRows} rows and ${columns.length} columns`}
        height={height}
        columns={columns.map((column, i) => ({
          ...column,
          color: selected.includes(i) ? getColor(i) : undefined
        }))}
        numRows={numRows}
        getShade={(row, column) => {
          const { values, max } = columns[column]!
          return 0.5 + values[row]! / (max || 1) / 2
        }}
        getNumber={(row, column) => {
          const { values, max } = columns[column]!
          return formatCell(values[row]!, max)
        }}
        numberWidth={46}
        getTicks={getRowTicks}
        ticksWidth={repetitionTime ? 54 : 70}
        separators={runs.slice(1).map(({ start }) => start)}
        getDetails={(row, column) => {
          const { name, values } = columns[column]!
          return [
            `${name}: ${formatNumber(values[row]!)}`,
            ...getRowDetails(row)
          ]
        }}
        onColumn={
          repetitionTime
            ? (column) =>
                setSelected((selected) =>
                  selected.includes(column)
                    ? selected.filter((other) => other !== column)
                    : [...selected, column]
                )
            : undefined
        }
        onRows={(start, end) => setShownRows([start, end])}
      />
      {repetitionTime && selected.length > 0 && (
        <ColumnPlot
          columns={selected.map((column) => ({
            ...columns[column]!,
            color: getColor(column)
          }))}
          events={events}
          getEventColor={(condition) =>
            getCategoryColor(conditions.indexOf(condition))
          }
          repetitionTime={repetitionTime}
          rows={shownRows ?? [0, numRows]}
        />
      )}
    </>
  )
}

/**
 * The absolute value of the cosine of the angle between each pair of columns, as in
 * SPM: white if they are orthogonal, black if they are collinear
 */
export const DesignOrthogonality = (props: DesignProps) => {
  const { height } = props
  const columns = useDesignColumns(props)
  const cosines = useMemo(
    () =>
      columns.map(({ values }) =>
        columns.map((other) => getCosine(values, other.values))
      ),
    [columns]
  )
  if (columns.length === 0) return null
  return (
    <Matrix
      label={`Orthogonality of ${columns.length} columns`}
      height={height}
      columns={columns}
      numRows={columns.length}
      getShade={(row, column) => 1 - Math.abs(cosines[row]![column]!)}
      getNumber={(row, column) => formatCell(cosines[row]![column]!, 1)}
      numberWidth={30}
      getTicks={(start, end) => {
        const step = Math.ceil((end - start) / 35)
        return columns
          .map(({ shortName }, row) => ({ row: row + 0.5, label: shortName }))
          .filter(({ row }, i) => i % step === 0 && row >= start && row <= end)
      }}
      ticksWidth={86}
      getDetails={(row, column) => {
        const pair = [columns[row]!, columns[column]!] as const
        const correlation = getCorrelation(pair[0].values, pair[1].values)
        return [
          pair.map(({ name }) => name).join(' / '),
          `Cosine: ${cosines[row]![column]!.toFixed(3)}`,
          `Correlation: ${correlation.toFixed(3)}`
        ]
      }}
    />
  )
}
