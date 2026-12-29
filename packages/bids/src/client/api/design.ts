/** An event of *_events.tsv, in seconds from the first volume */
export type DesignEvent = { condition: string; onset: number; duration: number }

/** The rows of a table as records: the first one has the names of the columns */
const toRecords = ([names = [], ...rows]: string[][]) =>
  rows.map((row) =>
    Object.fromEntries(names.map((name, i) => [name, row[i] ?? '']))
  )

/** From the events of a GlmResult */
export const getDesignEvents = (events: string[][]): DesignEvent[] =>
  toRecords(events).map(({ onset, duration, trial_type }) => ({
    condition: trial_type ?? '',
    onset: Number(onset),
    duration: Number(duration) || 0
  }))

/**
 * The group and the condition of each column of the design of some groups, which are
 * those of all its rows: nothing if there is only one group, or if a column has many
 * of them. The rows are those of a GlmResult.
 */
export function getDesignGroups(design: number[][], rows: string[][]) {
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
