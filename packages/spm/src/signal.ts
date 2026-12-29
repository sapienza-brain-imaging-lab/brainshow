import { estimate } from './estimate'

/** In seconds, from the first frame of the data */
export type Trial = { condition: string; onset: number; duration: number }

/** A linear model, and what is known of the data that it explains */
export type SignalModel = {
  /** That of each column of the design */
  conditions: string[]
  /** That of each column, if the model has more than one group of subjects */
  groups?: string[]
  /** By rows: one for each frame of the data */
  design: number[][]
  /** Those left by the design, if missing: filters can reduce them */
  degreesOfFreedom?: number
  /** In seconds, if the data are a time series */
  repetitionTime?: number
  /** Only of time series */
  trials?: Trial[]
}

/** The parameter of a condition, and its standard error */
export type Response = {
  condition: string
  group?: string
  mean: number
  error: number
}

/**
 * The response to each condition, from the values of a voxel, or a vertex, in all
 * the frames, or from those of a region, after `summarize()`: nothing if it cannot
 * be estimated
 */
export const getResponses = (
  { conditions, groups, design, degreesOfFreedom }: SignalModel,
  values: number[]
): Response[] | undefined =>
  estimate(values, design, degreesOfFreedom)?.map((response, i) => ({
    condition: conditions[i]!,
    ...(groups && { group: groups[i]! }),
    ...response
  }))
