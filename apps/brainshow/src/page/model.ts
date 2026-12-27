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
 * The model of the adjusted data. The design of subjects has been adjusted too, for
 * the regressors that are not of interest.
 */
export function createSignalModel({
  design = [],
  adjusted = design,
  info,
  events
}: GlmResult): SignalModel {
  const [conditions = [], ...rows] = adjusted
  return {
    conditions,
    design: rows.map((row) => row.map(Number)),
    ...(info && {
      degreesOfFreedom: Number(info.DegreesOfFreedom),
      repetitionTime: Number(info.RepetitionTime)
    }),
    trials: events && getTrials(events)
  }
}
