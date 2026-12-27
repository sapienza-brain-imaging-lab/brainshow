export { defaultSpmThreshold, isStatistic } from './defaults'
export { spmHook } from './hook'
export {
  getResponses,
  type Response,
  type SignalModel,
  type Trial
} from './signal'
export { type SummaryMethod, summarize } from './summary'
export {
  type ClusterRow,
  createStatsTable,
  type PeakRow,
  type RowNumbers,
  type StatsTable
} from './table'
export type { Spm } from './thresholder'
export {
  type ClusterStat,
  type Contrast,
  getThresholdTypes,
  isContrast,
  type PeakStat,
  type SpmThreshold,
  type ThresholdType
} from './types'
