import type { Metadata, Result } from '@brainshow/bids/client'

/** Tables are given by rows: the first one has the names of the columns */
export type GlmContents = {
  /** *_design.tsv */
  design: string[][]
  /** *_design.json: only subjects have it, as the next three */
  info?: Metadata
  /** *_desc-adjusted_design.tsv */
  adjusted?: string[][]
  /** *_desc-filtered_design.tsv, with the same columns as the design: optional */
  filtered?: string[][]
  /** *_events.tsv: of all the runs, one after the other */
  events?: string[][]
  /** *_desc-subjects_design.tsv: subject, group and condition of each row of the design */
  rows?: string[][]
}

/**
 * A statistical model. Besides those of its contents, its files include "data": the
 * signal of a subject, or the maps of the subjects of a group.
 */
export type GlmResult = Result & {
  resultType: 'glm'
  /** Only returned by get() */
  contents?: GlmContents
}
