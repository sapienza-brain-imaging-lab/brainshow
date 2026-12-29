import type { GlmResult } from '@brainshow/bids/client'
import type { SignalModel, Trial } from '@brainshow/spm'

/** The rows of a table as records: the first one has the names of the columns */
const toRecords = ([names = [], ...rows]: string[][]) =>
  rows.map((row) =>
    Object.fromEntries(names.map((name, i) => [name, row[i] ?? '']))
  )

const getTrials = (events: string[][]): Trial[] =>
  toRecords(events).map(({ onset, duration, trial_type }) => ({
    condition: trial_type ?? '',
    onset: Number(onset),
    duration: Number(duration) || 0
  }))

/**
 * The group and the condition of each column of a design, which are those of all its
 * rows: nothing if there is only one group, or if a column has many of them
 */
function getGroups(design: number[][], rows: string[][]) {
  const records = toRecords(rows)
  const columns = design[0]?.map((_, i) => {
    const used = records.filter((_, row) => design[row]?.[i])
    const [first] = used
    return used.every(
      ({ group, condition }) =>
        group === first!.group && condition === first!.condition
    )
      ? first
      : undefined
  })
  const known = columns?.filter((column) => column?.group && column.condition)
  if (!known || known.length < columns!.length) return
  const groups = known.map((column) => column!.group!)
  if (new Set(groups).size < 2) return
  return { groups, conditions: known.map((column) => column!.condition!) }
}

/**
 * The model of the adjusted data. The design of subjects has been adjusted too, for
 * the regressors that are not of interest.
 */
export function createSignalModel({
  design = [],
  adjusted = design,
  info,
  events,
  rows: subjects
}: GlmResult): SignalModel {
  const [conditions = [], ...rows] = adjusted
  const values = rows.map((row) => row.map(Number))
  return {
    conditions,
    ...(subjects && getGroups(values, subjects)),
    design: values,
    ...(info && {
      degreesOfFreedom: Number(info.DegreesOfFreedom),
      repetitionTime: Number(info.RepetitionTime)
    }),
    trials: events && getTrials(events)
  }
}
