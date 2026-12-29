import {
  type GlmResult,
  getDesignEvents,
  getDesignGroups
} from '@brainshow/bids/client'
import type { SignalModel } from '@brainshow/spm'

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
    ...(subjects && getDesignGroups(values, subjects)),
    design: values,
    ...(info && {
      degreesOfFreedom: Number(info.DegreesOfFreedom),
      repetitionTime: Number(info.RepetitionTime)
    }),
    trials: events && getDesignEvents(events)
  }
}
